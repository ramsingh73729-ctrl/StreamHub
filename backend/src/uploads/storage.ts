import { Injectable, OnModuleDestroy } from '@nestjs/common';
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  HeadObjectCommand,
  ListPartsCommand,
  S3Client,
  UploadPartCommand,
  type CompletedPart,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { parseConfig } from '../config';

export type StoredPart = { partNumber: number; etag: string; size: number; checksumSha256?: string };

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
