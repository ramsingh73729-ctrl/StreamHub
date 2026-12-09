import {
  BadRequestException, ConflictException, Controller, ForbiddenException,
  Get, HttpException, HttpCode, NotFoundException, Patch, Post, Delete, Req,
  ServiceUnavailableException, UseGuards, Body, Param,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import type { Request } from 'express';
import { z } from 'zod';
import { Resources } from '../resources';
import { parseConfig } from '../config';
import { AuthGuard, AuthenticatedRequest } from '../auth/guards';
import { UploadStorage, type StoredPart } from './storage';

const createBody = z.object({
  channelId: z.string().uuid(),
  filename: z.string().trim().min(1).max(240),
  size: z.number().int().positive(),
  contentType: z.string().min(1).max(100),
  title: z.string().trim().min(1).max(100),
  description: z.string().max(5000).default(''),
}).strict();
const partBody = z.object({
  partNumber: z.number().int().min(1).max(10_000),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
const completeBody = z.object({
  parts: z.array(z.object({
    partNumber: z.number().int().min(1).max(10_000),
    etag: z.string().min(3).max(200).regex(/^"?[\x21-\x7e]+"?$/),
  }).strict()).min(1).max(10_000),
}).strict();
const editDraftBody = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  description: z.string().max(5000).optional(),
}).strict().refine(value => Object.keys(value).length > 0);
const newChannelBody = z.object({
  name: z.string().trim().min(1).max(80),
  handle: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9_-]{2,29}$/),
}).strict();
const mimeByExtension: Record<string, string> = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime' };

export function validateUploadCreate(input: unknown, maxBytes: number) {
  const parsed = createBody.safeParse(input);
  if (!parsed.success) throw new BadRequestException('Invalid upload details');
  const extension = extname(parsed.data.filename).toLowerCase();
  if (mimeByExtension[extension] !== parsed.data.contentType) throw new BadRequestException('File extension and declared media type must match');
  if (parsed.data.size > maxBytes) throw new BadRequestException('File exceeds the ' + maxBytes + '-byte upload limit');
  return parsed.data;
}

export function validatePartRequest(input: unknown): { partNumber: number; sha256: string } {
  const parsed = partBody.safeParse(input);
  if (!parsed.success) throw new BadRequestException('Part number and SHA-256 checksum are required');
  return parsed.data;
}

export function validateCompletion(expectedSize: bigint, partSize: number, expectedPartCount: number,
  storageParts: StoredPart[], requested: Array<{ partNumber: number; etag: string }>,
  fingerprints: Array<{ partNumber: number; sha256: string }> = [], verifyObjectAfterCompletion = false): StoredPart[] {
  const expectedBytes = Number(expectedSize);
  if (!Number.isSafeInteger(expectedBytes)) throw new BadRequestException('Upload size is outside the supported range');
  if (storageParts.length !== expectedPartCount || requested.length !== expectedPartCount) throw new BadRequestException('Every upload part must be present exactly once');
  const supplied = new Map(requested.map(part => [part.partNumber, part.etag]));
  if (supplied.size !== expectedPartCount) throw new BadRequestException('Duplicate upload part number');
  const expectedChecksums = new Map(fingerprints.map(part => [part.partNumber, Buffer.from(part.sha256, 'hex').toString('base64')]));
  if (expectedChecksums.size !== expectedPartCount) throw new BadRequestException('Upload part fingerprints are incomplete');
  for (let index = 0; index < expectedPartCount; index++) {
    const actual = storageParts[index];
    const number = index + 1;
    const expectedPartBytes = number === expectedPartCount ? expectedBytes - partSize * (expectedPartCount - 1) : partSize;
    if (!actual || actual.partNumber !== number || supplied.get(number) !== actual.etag || actual.size !== expectedPartBytes
      || (actual.checksumSha256 !== expectedChecksums.get(number)
        && !(verifyObjectAfterCompletion && actual.checksumSha256 === undefined))) {
      throw new BadRequestException('Uploaded parts do not match the expected size or storage checksums');
    }
  }
  return storageParts;
}

@ApiTags('uploads')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('uploads')
export class UploadsController {
  constructor(private readonly resources: Resources, private readonly storage: UploadStorage) {}

  private async guard(req: Request, write = true) {
    const config = parseConfig(process.env);
    if (write && req.headers.origin !== config.APP_ORIGIN) throw new ForbiddenException('Invalid origin');
    const user = (req as AuthenticatedRequest).streamhubUser;
    if (!user) throw new ForbiddenException('Signed-in account required');
    const key = 'streamhub:upload:rate:' + user.id;
    const count = await this.resources.redis.eval("local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]); end; return n", 1, key, 60);
    if (Number(count) > 30) throw new HttpException('Too many upload requests', 429);
    return { user, config };
  }

  @Get('channels')
  @ApiOperation({ summary: 'List channels owned by the signed-in account for draft uploads' })
  async channels(@Req() req: AuthenticatedRequest) {
    const { user } = await this.guard(req, false);
    return this.resources.prisma.channel.findMany({
      where: { ownerId: user.id },
      select: { id: true, name: true, handle: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  @Post('channels')
  @HttpCode(201)
  @ApiBody({ schema: { example: { name: 'My Channel', handle: 'my-channel' } } })
  @ApiOperation({ summary: 'Create a channel owned by the signed-in account for uploads' })
  async createChannel(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const { user } = await this.guard(req);
    const parsed = newChannelBody.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Channel name or handle is invalid');
    try {
      return await this.resources.prisma.channel.create({ data: { ownerId: user.id, name: parsed.data.name, handle: parsed.data.handle },
        select: { id: true, name: true, handle: true } });
    } catch {
      throw new ConflictException('Channel handle is already in use or could not be saved');
    }
  }

  @Post('sessions')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a private multipart upload and database draft' })
  @ApiBody({ schema: { example: { channelId: '00000000-0000-4000-8000-000000000000', filename: 'clip.mp4', size: 7340032, contentType: 'video/mp4', title: 'My video', description: '' } } })
  @ApiResponse({ status: 201, schema: { example: { data: { sessionId: 'uuid', videoId: 'uuid', status: 'UPLOADING', partSize: 8388608, partCount: 1, expiresAt: '2026-12-07T00:00:00.000Z' } } } })
  async create(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const { user, config } = await this.guard(req);
    const input = validateUploadCreate(body, config.UPLOAD_MAX_BYTES);
    const channel = await this.resources.prisma.channel.findFirst({ where: { id: input.channelId, ownerId: user.id }, select: { id: true } });
    if (!channel) throw new ForbiddenException('You do not own this channel');
    const videoId = randomUUID();
    const sessionId = randomUUID();
    const objectKey = 'quarantine/' + user.id + '/' + videoId + '/' + randomUUID() + extname(input.filename).toLowerCase();
    const partSize = config.UPLOAD_PART_SIZE;
    const partCount = Math.ceil(input.size / partSize);
    const expiresAt = new Date(Date.now() + config.UPLOAD_SESSION_TTL_HOURS * 3_600_000);
    let multipartUploadId: string;
    try { multipartUploadId = await this.storage.createMultipart(objectKey, input.contentType, videoId); }
    catch { throw new ServiceUnavailableException('Private object storage could not start the upload'); }
    try {
      await this.resources.prisma.$transaction(async tx => {
        await tx.video.create({ data: { id: videoId, channelId: channel.id, title: input.title, description: input.description, status: 'UPLOADING', visibility: 'PRIVATE', originalKey: objectKey } });
        await tx.uploadSession.create({ data: {
          id: sessionId, videoId, ownerId: user.id, channelId: channel.id,
          originalFilename: input.filename, expectedSize: BigInt(input.size),
          declaredContentType: input.contentType, storageKey: objectKey, multipartUploadId,
          partSize, expectedPartCount: partCount, status: 'UPLOADING', expiresAt,
        } });
      });
    } catch {
      try { await this.storage.abort(objectKey, multipartUploadId); } catch { /* lifecycle policy removes orphaned multipart uploads */ }
      throw new ServiceUnavailableException('Could not save the upload draft');
    }
    return { sessionId, videoId, status: 'UPLOADING', partSize, partCount, expiresAt: expiresAt.toISOString() };
  }

  @Get('sessions/:sessionId')
  @ApiParam({ name: 'sessionId', format: 'uuid' })
  @ApiOperation({ summary: 'Read upload status and reconcile uploaded parts for resume' })
  async status(@Req() req: AuthenticatedRequest, @Param('sessionId') sessionId: string) {
    const { user } = await this.guard(req, false);
    const session = await this.ownedSession(sessionId, user.id);
    if (session.status === 'UPLOADING' && session.expiresAt <= new Date()) {
      try { await this.storage.abort(session.storageKey, session.multipartUploadId); } catch { /* bucket lifecycle is the fallback */ }
      await this.failExpired(session.id, session.videoId);
      return { sessionId, videoId: session.videoId, status: 'FAILED', parts: [] };
    }
    let parts: StoredPart[] = [];
    if (session.status === 'UPLOADING') {
      try { parts = await this.storage.listParts(session.storageKey, session.multipartUploadId); }
      catch { throw new ServiceUnavailableException('Could not read upload parts from private storage'); }
    }
    const fingerprints = await this.resources.prisma.uploadPartFingerprint.findMany({
      where: { uploadSessionId: session.id }, select: { partNumber: true, sha256: true }, orderBy: { partNumber: 'asc' },
    });
    return { sessionId: session.id, videoId: session.videoId, status: session.status,
      expectedSize: Number(session.expectedSize), partSize: session.partSize, partCount: session.expectedPartCount,
      expiresAt: session.expiresAt.toISOString(), parts, fingerprints };
  }

  @Post('sessions/:sessionId/parts')
  @HttpCode(200)
  @ApiParam({ name: 'sessionId', format: 'uuid' })
  @ApiBody({ schema: { example: { partNumber: 1, sha256: 'a'.repeat(64) } } })
  @ApiOperation({ summary: 'Bind a part to its SHA-256 checksum and issue a short-lived signed URL' })
  async signPart(@Req() req: AuthenticatedRequest, @Param('sessionId') sessionId: string, @Body() body: unknown) {
    const { user, config } = await this.guard(req);
    const parsed = validatePartRequest(body);
    const session = await this.ownedSession(sessionId, user.id);
    if (session.status !== 'UPLOADING' || session.expiresAt <= new Date()) throw new ConflictException('Upload session is no longer active');
    if (parsed.partNumber > session.expectedPartCount) throw new BadRequestException('Part number exceeds this upload');
    const fingerprint = await this.resources.prisma.uploadPartFingerprint.upsert({
      where: { uploadSessionId_partNumber: { uploadSessionId: session.id, partNumber: parsed.partNumber } },
      create: { uploadSessionId: session.id, partNumber: parsed.partNumber, sha256: parsed.sha256 },
      update: {},
      select: { sha256: true },
    });
    if (fingerprint.sha256 !== parsed.sha256) throw new ConflictException('Selected file part does not match the part originally chosen for this upload');
    const expiresIn = Math.min(config.UPLOAD_URL_TTL_SECONDS, Math.floor((session.expiresAt.getTime() - Date.now()) / 1000));
    if (expiresIn < 1) throw new ConflictException('Upload session expired');
    try {
      const checksumSha256 = Buffer.from(parsed.sha256, 'hex').toString('base64');
      const url = await this.storage.signPart(session.storageKey, session.multipartUploadId, parsed.partNumber, checksumSha256, expiresIn);
      return { partNumber: parsed.partNumber, url, expiresIn, checksumSha256 };
    } catch { throw new ServiceUnavailableException('Could not create a temporary part URL'); }
  }

  @Post('sessions/:sessionId/complete')
  @HttpCode(200)
  @ApiParam({ name: 'sessionId', format: 'uuid' })
  @ApiBody({ schema: { example: { parts: [{ partNumber: 1, etag: '"abc123"' }] } } })
  @ApiOperation({ summary: 'Reconcile multipart parts and mark the source uploaded in private quarantine' })
  async complete(@Req() req: AuthenticatedRequest, @Param('sessionId') sessionId: string, @Body() body: unknown) {
    const { user, config } = await this.guard(req);
    const parsed = completeBody.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Invalid completed parts');
    const session = await this.ownedSession(sessionId, user.id);
    if (session.status === 'UPLOADED_QUARANTINED') {
      const stored = await this.headOrUnavailable(session.storageKey);
      if (stored.size !== Number(session.expectedSize)) throw new ConflictException('Completed object size does not match the draft');
      return { sessionId: session.id, videoId: session.videoId, status: session.status, size: stored.size };
    }
    if (session.status !== 'UPLOADING') throw new ConflictException('Upload session is no longer active');
    if (session.expiresAt <= new Date()) throw new ConflictException('Upload session expired');
    let storageAlreadyCompleted = false;
    let actual: StoredPart[] = [];
    try { actual = await this.storage.listParts(session.storageKey, session.multipartUploadId); }
    catch {
      const stored = await this.headOrNull(session.storageKey);
      if (stored?.size === Number(session.expectedSize)) storageAlreadyCompleted = true;
      else throw new ServiceUnavailableException('Could not reconcile upload parts');
    }
    const fingerprints = await this.resources.prisma.uploadPartFingerprint.findMany({
      where: { uploadSessionId: session.id }, select: { partNumber: true, sha256: true },
    });
    let verifyObject = storageAlreadyCompleted;
    if (!storageAlreadyCompleted) {
      const parts = validateCompletion(session.expectedSize, session.partSize, session.expectedPartCount, actual, parsed.data.parts, fingerprints, config.S3_VERIFY_PARTS_FROM_OBJECT);
      verifyObject = config.S3_VERIFY_PARTS_FROM_OBJECT;
      try { await this.storage.complete(session.storageKey, session.multipartUploadId, parts); }
      catch {
        const stored = await this.headOrNull(session.storageKey);
        if (!stored || stored.size !== Number(session.expectedSize)) throw new ServiceUnavailableException('Storage could not complete this upload');
        verifyObject = true;
      }
    }
    const stored = await this.headOrUnavailable(session.storageKey);
    if (stored.size !== Number(session.expectedSize)) {
      await this.resources.prisma.uploadSession.update({ where: { id: session.id }, data: { status: 'FAILED', failureCode: 'SIZE_MISMATCH' } });
      await this.resources.prisma.video.update({ where: { id: session.videoId }, data: { status: 'FAILED' } });
      throw new ConflictException('Completed object size does not match the declared size');
    }
    if (verifyObject) {
      let verified: boolean;
      try {
        verified = await this.storage.verifyCompletedObject(session.storageKey, Number(session.expectedSize), session.partSize, fingerprints);
      } catch {
        throw new ServiceUnavailableException('Could not verify the private uploaded object; retry completion');
      }
      if (!verified) {
        await this.resources.prisma.$transaction(async tx => {
          const changed = await tx.uploadSession.updateMany({ where: { id: session.id, status: 'UPLOADING' }, data: { status: 'FAILED', failureCode: 'CHECKSUM_MISMATCH' } });
          if (changed.count) await tx.video.updateMany({ where: { id: session.videoId, status: 'UPLOADING' }, data: { status: 'FAILED' } });
        });
        throw new ConflictException('Stored upload does not match the declared fingerprints');
      }
    }
    await this.resources.prisma.$transaction(async tx => {
      const changed = await tx.uploadSession.updateMany({ where: { id: session.id, ownerId: user.id, status: 'UPLOADING', expiresAt: { gt: new Date() } },
        data: { status: 'UPLOADED_QUARANTINED', completedAt: new Date() } });
      if (changed.count === 0) {
        const current = await tx.uploadSession.findUnique({ where: { id: session.id } });
        if (current?.status !== 'UPLOADED_QUARANTINED') throw new ConflictException('Upload state changed; refresh the draft');
      }
      await tx.video.updateMany({ where: { id: session.videoId, status: 'UPLOADING' }, data: { status: 'UPLOADED_QUARANTINED' } });
    });
    return { sessionId: session.id, videoId: session.videoId, status: 'UPLOADED_QUARANTINED', size: stored.size };
  }

  @Delete('sessions/:sessionId')
  @HttpCode(200)
  @ApiParam({ name: 'sessionId', format: 'uuid' })
  @ApiOperation({ summary: 'Cancel an active multipart upload' })
  async cancel(@Req() req: AuthenticatedRequest, @Param('sessionId') sessionId: string) {
    const { user } = await this.guard(req);
    const session = await this.ownedSession(sessionId, user.id);
    if (session.status === 'UPLOADED_QUARANTINED') throw new ConflictException('Uploaded quarantine objects cannot be cancelled here');
    if (session.status === 'CANCELLED') {
      try { await this.storage.abort(session.storageKey, session.multipartUploadId); }
      catch { throw new ServiceUnavailableException('Could not confirm multipart cleanup; retry cancellation'); }
      return { sessionId, videoId: session.videoId, status: 'CANCELLED' };
    }
    const changed = await this.resources.prisma.$transaction(async tx => {
      const result = await tx.uploadSession.updateMany({ where: { id: session.id, ownerId: user.id, status: { in: ['UPLOADING', 'FAILED'] } }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
      if (result.count > 0) await tx.video.updateMany({ where: { id: session.videoId, status: { in: ['UPLOADING', 'FAILED'] } }, data: { status: 'DRAFT' } });
      return result.count;
    });
    if (changed === 0) {
      const current = await this.ownedSession(session.id, user.id);
      if (current.status !== 'CANCELLED') throw new ConflictException('Upload state changed; refresh the draft');
    }
    try { await this.storage.abort(session.storageKey, session.multipartUploadId); }
    catch { throw new ServiceUnavailableException('Upload was cancelled but storage cleanup is pending; retry cancellation'); }
    return { sessionId, videoId: session.videoId, status: 'CANCELLED' };
  }

  @Get('drafts')
  @ApiOperation({ summary: 'List database-backed drafts belonging to the signed-in creator' })
  async drafts(@Req() req: AuthenticatedRequest) {
    const { user } = await this.guard(req, false);
    const rows = await this.resources.prisma.video.findMany({
      where: { channel: { ownerId: user.id }, status: { in: ['DRAFT', 'UPLOADING', 'UPLOADED_QUARANTINED', 'FAILED'] }, deletedAt: null },
      include: { uploadSession: true }, orderBy: { updatedAt: 'desc' },
    });
    return rows.map(({ uploadSession, ...video }) => ({
      id: video.id, title: video.title, description: video.description, status: video.status,
      visibility: video.visibility, createdAt: video.createdAt, updatedAt: video.updatedAt,
      upload: uploadSession ? {
        id: uploadSession.id, status: uploadSession.status, expectedSize: Number(uploadSession.expectedSize),
        declaredContentType: uploadSession.declaredContentType, expiresAt: uploadSession.expiresAt,
        completedAt: uploadSession.completedAt, failureCode: uploadSession.failureCode,
      } : null,
    }));
  }

  @Patch('drafts/:videoId')
  @ApiParam({ name: 'videoId', format: 'uuid' })
  @ApiBody({ schema: { example: { title: 'Updated title', description: 'Updated description' } } })
  @ApiOperation({ summary: 'Update metadata for an owned database-backed draft' })
  async editDraft(@Req() req: AuthenticatedRequest, @Param('videoId') videoId: string, @Body() body: unknown) {
    const { user } = await this.guard(req);
    const parsed = editDraftBody.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Invalid draft metadata');
    const draft = await this.resources.prisma.video.findFirst({ where: {
      id: videoId, channel: { ownerId: user.id }, status: { in: ['DRAFT', 'UPLOADING', 'UPLOADED_QUARANTINED', 'FAILED'] }, deletedAt: null,
    }, select: { id: true } });
    if (!draft) throw new NotFoundException('Draft not found');
    const updated = await this.resources.prisma.video.update({ where: { id: draft.id }, data: parsed.data,
      select: { id: true, title: true, description: true, status: true, visibility: true, updatedAt: true } });
    return updated;
  }

  private async ownedSession(id: string, ownerId: string) {
    if (!z.string().uuid().safeParse(id).success) throw new NotFoundException('Upload session not found');
    const session = await this.resources.prisma.uploadSession.findFirst({ where: { id, ownerId } });
    if (!session) throw new NotFoundException('Upload session not found');
    return session;
  }
  private async failExpired(sessionId: string, videoId: string) {
    await this.resources.prisma.$transaction(async tx => {
      await tx.uploadSession.updateMany({ where: { id: sessionId, status: 'UPLOADING' }, data: { status: 'FAILED', failureCode: 'EXPIRED' } });
      await tx.video.updateMany({ where: { id: videoId, status: 'UPLOADING' }, data: { status: 'FAILED' } });
    });
  }
  private async headOrNull(key: string) { try { return await this.storage.head(key); } catch { return null; } }
  private async headOrUnavailable(key: string) {
    try { return await this.storage.head(key); }
    catch { throw new ServiceUnavailableException('Could not verify the quarantined object in storage'); }
  }
}
