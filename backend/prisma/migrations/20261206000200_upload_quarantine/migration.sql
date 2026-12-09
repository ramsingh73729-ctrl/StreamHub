ALTER TYPE "VideoStatus" ADD VALUE IF NOT EXISTS 'UPLOADED_QUARANTINED';

CREATE TYPE "UploadStatus" AS ENUM (
  'UPLOADING',
  'UPLOADED_QUARANTINED',
  'FAILED',
  'CANCELLED'
);

CREATE TABLE "UploadSession" (
  "id" UUID NOT NULL,
  "videoId" UUID NOT NULL,
  "ownerId" UUID NOT NULL,
  "channelId" UUID NOT NULL,
  "originalFilename" TEXT NOT NULL,
  "expectedSize" BIGINT NOT NULL,
  "declaredContentType" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "multipartUploadId" TEXT NOT NULL,
  "partSize" INTEGER NOT NULL,
  "expectedPartCount" INTEGER NOT NULL,
  "status" "UploadStatus" NOT NULL DEFAULT 'UPLOADING',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "completedAt" TIMESTAMP(3),
  "cancelledAt" TIMESTAMP(3),
  "failureCode" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UploadSession_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "UploadSession_expectedSize_check" CHECK ("expectedSize" > 0),
  CONSTRAINT "UploadSession_partSize_check" CHECK ("partSize" >= 5242880),
  CONSTRAINT "UploadSession_expectedPartCount_check" CHECK ("expectedPartCount" > 0 AND "expectedPartCount" <= 10000),
  CONSTRAINT "UploadSession_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Video"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "UploadSession_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "UploadSession_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "Channel"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "UploadSession_videoId_key" ON "UploadSession"("videoId");
CREATE UNIQUE INDEX "UploadSession_storageKey_key" ON "UploadSession"("storageKey");
CREATE UNIQUE INDEX "UploadSession_multipartUploadId_key" ON "UploadSession"("multipartUploadId");
CREATE INDEX "UploadSession_ownerId_status_createdAt_idx" ON "UploadSession"("ownerId", "status", "createdAt" DESC);
CREATE INDEX "UploadSession_channelId_status_idx" ON "UploadSession"("channelId", "status");
CREATE INDEX "UploadSession_status_expiresAt_idx" ON "UploadSession"("status", "expiresAt");
