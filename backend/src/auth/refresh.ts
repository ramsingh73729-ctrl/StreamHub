import { PrismaClient } from '@prisma/client';
import { createOpaqueToken, hashOpaqueToken } from './crypto';

export type RotationResult =
  | {status:'rotated'; token:string; userId:string; sessionId:string}
  | {status:'invalid'}
  | {status:'replay'};

/**
 * Rotate a refresh secret using one transaction. A consumed secret remains
 * recorded until its expiry, allowing reuse to revoke the whole token family.
 */
export async function rotateRefresh(prisma: PrismaClient, rawToken: string, now = new Date()): Promise<RotationResult> {
  let oldHash: string;
  try { oldHash=hashOpaqueToken(rawToken); } catch { return {status:'invalid'}; }
  const nextToken=createOpaqueToken(), nextHash=hashOpaqueToken(nextToken);
  return prisma.$transaction(async tx=>{
    const session=await tx.session.findUnique({where:{refreshTokenHash:oldHash}});
    if(session && !session.revokedAt && session.expiresAt>now) {
      const updated=await tx.session.updateMany({where:{id:session.id,refreshTokenHash:oldHash,revokedAt:null,expiresAt:{gt:now}},data:{refreshTokenHash:nextHash}});
      if(updated.count===1) {
        await tx.consumedRefreshToken.create({data:{userId:session.userId,familyId:session.familyId,tokenHash:oldHash,expiresAt:session.expiresAt}});
        return {status:'rotated' as const,token:nextToken,userId:session.userId,sessionId:session.id};
      }
    }
    const used=await tx.consumedRefreshToken.findUnique({where:{tokenHash:oldHash}});
    if(used && used.expiresAt>now) {
      await tx.session.updateMany({where:{familyId:used.familyId,userId:used.userId,revokedAt:null},data:{revokedAt:now}});
      return {status:'replay' as const};
    }
    return {status:'invalid' as const};
  });
}
