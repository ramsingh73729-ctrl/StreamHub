import { createHash } from 'node:crypto';
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListPartsCommand,
  S3Client,
  UploadPartCommand,
  type CompletedPart,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { parseConfig } from '../config';

export type StoredPart = { partNumber: number; etag: string; size: number; checksumSha256?: string };


export type ExpectedFingerprint = { partNumber: number; sha256: string };

export async function verifyStoredPartHashes(
  byteStream: AsyncIterable<Uint8Array>, expectedSize: number, partSize: number, fingerprints: ExpectedFingerprint[],
): Promise<boolean> {
  if (!Number.isSafeInteger(expectedSize) || expectedSize < 1 || !Number.isSafeInteger(partSize) || partSize < 1) return false;
  const count = Math.ceil(expectedSize / partSize);
  const map = new Map(fingerprints.map(part => [part.partNumber, part.sha256]));
  if (fingerprints.length !== count || map.size !== count) return false;
  for (let i = 1; i <= count; i++) if (!/^[a-f0-9]{64}$/.test(map.get(i) ?? '')) return false;
  let total = 0, part = 1, partRead = 0;
  let hash = createHash('sha256');
  for await (const chunk of byteStream) {
    let offset = 0;
    while (offset < chunk.length) {
      if (total >= expectedSize) return false;
      const partLength = Math.min(partSize, expectedSize - (part - 1) * partSize);
      const next = Math.min(partLength - partRead, chunk.length - offset);
      hash.update(chunk.subarray(offset, offset + next));
      offset += next;
      total += next;
      partRead += next;
      if (partRead === partLength) {
        if (hash.digest('hex') !== map.get(part)) return false;
        part++;
        partRead = 0;
        hash = createHash('sha256');
      }
    }
  }
  return total === expectedSize && part === count + 1;
}

@Injectable()
export class UploadStorage implements OnModuleDestroy {
  private readonly config = parseConfig(process.env);
  private readonly internal = this.client(this.config.S3_ENDPOINT);
  private readonly signing = this.client(this.config.S3_PUBLIC_ENDPOINT);

  private client(endpoint: string): S3Client {
    return new S3Client({
      endpoint,
      region: this.config.S3_REGION,
      forcePathStyle: this.config.S3_FORCE_PATH_STYLE,
      credentials: {
        accessKeyId: this.config.S3_ACCESS_KEY_ID,
        secretAccessKey: this.config.S3_SECRET_ACCESS_KEY,
      },
    });
  }

  async createMultipart(key: string, contentType: string, videoId: string): Promise<string> {
    const result = await this.internal.send(new CreateMultipartUploadCommand({
      Bucket: this.config.S3_BUCKET,
      Key: key,
      ContentType: contentType,
      ChecksumAlgorithm: 'SHA256',
      Metadata: { 'streamhub-video-id': videoId, quarantine: 'true' },
    }));
    if (!result.UploadId) throw new Error('Object storage did not return a multipart upload identifier');
    return result.UploadId;
  }

  async signPart(key: string, uploadId: string, partNumber: number, checksumSha256: string, expiresIn: number): Promise<string> {
    return getSignedUrl(this.signing, new UploadPartCommand({
      Bucket: this.config.S3_BUCKET,
      Key: key,
      UploadId: uploadId,
      PartNumber: partNumber,
      ChecksumSHA256: checksumSha256,
    }), { expiresIn });
  }

  async listParts(key: string, uploadId: string): Promise<StoredPart[]> {
    const parts: StoredPart[] = [];
    let marker: string | undefined;
    do {
      const result = await this.internal.send(new ListPartsCommand({
        Bucket: this.config.S3_BUCKET,
        Key: key,
        UploadId: uploadId,
        PartNumberMarker: marker,
      }));
      for (const part of result.Parts ?? []) {
        if (part.PartNumber && part.ETag && part.Size !== undefined) {
          parts.push({ partNumber: part.PartNumber, etag: part.ETag, size: part.Size, checksumSha256: part.ChecksumSHA256 });
        }
      }
      marker = result.IsTruncated ? result.NextPartNumberMarker : undefined;
    } while (marker !== undefined);
    return parts.sort((a, b) => a.partNumber - b.partNumber);
  }

  async complete(key: string, uploadId: string, parts: StoredPart[]): Promise<void> {
    const completedParts: CompletedPart[] = parts.map(part => ({
      PartNumber: part.partNumber,
      ETag: part.etag,
    }));
    await this.internal.send(new CompleteMultipartUploadCommand({
      Bucket: this.config.S3_BUCKET,
      Key: key,
      UploadId: uploadId,
      MultipartUpload: { Parts: completedParts },
    }));
  }

  async abort(key: string, uploadId: string): Promise<void> {
    try {
      await this.internal.send(new AbortMultipartUploadCommand({
        Bucket: this.config.S3_BUCKET,
        Key: key,
        UploadId: uploadId,
      }));
    } catch (error) {
      if (error && typeof error === 'object' && 'name' in error && error.name === 'NoSuchUpload') return;
      throw error;
    }
  }

  async verifyCompletedObject(key: string, expectedSize: number, partSize: number, fingerprints: ExpectedFingerprint[]): Promise<boolean> {
    const result = await this.internal.send(new GetObjectCommand({ Bucket: this.config.S3_BUCKET, Key: key }), {
      abortSignal: AbortSignal.timeout(30000),
    });
    if (!result.Body) return false;
    const stream = result.Body as unknown as AsyncIterable<Uint8Array> & { destroy?: () => void };
    try {
      return result.ContentLength === expectedSize && await verifyStoredPartHashes(stream, expectedSize, partSize, fingerprints);
    } finally {
      stream.destroy?.();
    }
  }

  async head(key: string): Promise<{ size: number; contentType?: string; serverSideEncryption?: string }> {
    const result = await this.internal.send(new HeadObjectCommand({
      Bucket: this.config.S3_BUCKET,
      Key: key,
    }));
    if (result.ContentLength === undefined) throw new Error('Stored object has no content length');
    return { size: result.ContentLength, contentType: result.ContentType, serverSideEncryption: result.ServerSideEncryption };
  }

  async onModuleDestroy(): Promise<void> {
    this.internal.destroy();
    this.signing.destroy();
  }
}
