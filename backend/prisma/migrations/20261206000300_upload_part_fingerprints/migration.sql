CREATE TABLE "UploadPartFingerprint" (
  "id" UUID NOT NULL,
  "uploadSessionId" UUID NOT NULL,
  "partNumber" INTEGER NOT NULL,
  "sha256" CHAR(64) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UploadPartFingerprint_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "UploadPartFingerprint_partNumber_check" CHECK ("partNumber" > 0),
  CONSTRAINT "UploadPartFingerprint_uploadSessionId_fkey"
    FOREIGN KEY ("uploadSessionId") REFERENCES "UploadSession"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "UploadPartFingerprint_uploadSessionId_partNumber_key"
  ON "UploadPartFingerprint"("uploadSessionId", "partNumber");
CREATE INDEX "UploadPartFingerprint_uploadSessionId_idx"
  ON "UploadPartFingerprint"("uploadSessionId");
