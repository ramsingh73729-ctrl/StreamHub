import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import * as argon2 from 'argon2';
import { JwtService } from '@nestjs/jwt';

/** Independent cryptographic operations; session revocation requires a database check. */
export function createOpaqueToken(): string { return randomBytes(32).toString('base64url'); }
export function hashOpaqueToken(token: string): string {
  if (typeof token !== 'string' || token.length < 32 || token.length > 256) throw new Error('Invalid token');
  return createHash('sha256').update(token, 'utf8').digest('hex');
}
export function opaqueTokenMatches(token: string, digest: string): boolean {
  if (typeof token !== 'string' || token.length < 32 || token.length > 256 || typeof digest !== 'string' || !/^[0-9a-f]{64}$/.test(digest)) return false;
  return timingSafeEqual(Buffer.from(hashOpaqueToken(token),'hex'),Buffer.from(digest,'hex'));
}
export async function hashPassword(password: string): Promise<string> {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256) throw new Error('Password must be 12–256 characters');
  return argon2.hash(password,{type:argon2.argon2id,memoryCost:19456,timeCost:2,parallelism:1});
}
export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  if (typeof hash !== 'string' || !hash.startsWith('$argon2id$') || typeof password !== 'string' || password.length>256) return false;
  try { return await argon2.verify(hash,password); } catch { return false; }
}
export type AccessClaims = { sub:string; sid:string; role:'USER'|'CREATOR'|'ADMIN' };
export class AccessTokens {
  private readonly jwt: JwtService;
  constructor(private readonly secret: string) {
    if (secret.length < 32) throw new Error('Access secret must contain at least 32 characters');
    this.jwt = new JwtService();
  }
  sign(claims: AccessClaims): Promise<string> {
    return this.jwt.signAsync(claims,{secret:this.secret,algorithm:'HS256',issuer:'streamhub-api',audience:'streamhub',expiresIn:'15m'});
  }
  async verify(token: string): Promise<AccessClaims> {
    const c = await this.jwt.verifyAsync<AccessClaims>(token,{secret:this.secret,algorithms:['HS256'],issuer:'streamhub-api',audience:'streamhub'});
    if (typeof c.sub !== 'string' || typeof c.sid !== 'string' || !['USER','CREATOR','ADMIN'].includes(c.role)) throw new Error('Invalid access claims');
    return {sub:c.sub,sid:c.sid,role:c.role};
  }
}
