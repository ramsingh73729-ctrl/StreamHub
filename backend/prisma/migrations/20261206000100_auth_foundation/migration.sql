ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'CREATOR';
CREATE TABLE "ConsumedRefreshToken" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "familyId" UUID NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConsumedRefreshToken_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ConsumedRefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ConsumedRefreshToken_tokenHash_key" ON "ConsumedRefreshToken"("tokenHash");
CREATE INDEX "ConsumedRefreshToken_familyId_idx" ON "ConsumedRefreshToken"("familyId");
CREATE INDEX "ConsumedRefreshToken_expiresAt_idx" ON "ConsumedRefreshToken"("expiresAt");
