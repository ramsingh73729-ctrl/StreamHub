import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createOpaqueToken,hashOpaqueToken,opaqueTokenMatches,hashPassword,verifyPassword,AccessTokens} from '../src/auth/crypto';
import { JwtService } from '@nestjs/jwt';

test('opaque tokens have 256 random bits and store only digest',()=>{
 const token=createOpaqueToken(),other=createOpaqueToken(),digest=hashOpaqueToken(token);
 assert.equal(Buffer.from(token,'base64url').length,32);assert.notEqual(token,other);assert.notEqual(digest,token);assert.equal(opaqueTokenMatches(token,digest),true);assert.equal(opaqueTokenMatches(other,digest),false);assert.equal(opaqueTokenMatches(token,'bad'),false);
});
test('Argon2id password hashing verifies the correct password only',async()=>{
 const hash=await hashPassword('correct horse battery staple');assert.ok(hash.startsWith('$argon2id$'));assert.equal(await verifyPassword(hash,'correct horse battery staple'),true);assert.equal(await verifyPassword(hash,'incorrect password'),false);assert.equal(await verifyPassword('bad','anything'),false);await assert.rejects(hashPassword('short'));
});
test('access JWT checks signature, audience and expiry',async()=>{
 const secret='a'.repeat(40),tokens=new AccessTokens(secret),payload={sub:'user',sid:'session',role:'USER' as const};const signed=await tokens.sign(payload);assert.deepEqual(await tokens.verify(signed),payload);
 await assert.rejects(new AccessTokens('b'.repeat(40)).verify(signed));const expired=await new JwtService().signAsync(payload,{secret,algorithm:'HS256',issuer:'streamhub-api',audience:'streamhub',expiresIn:-1});await assert.rejects(tokens.verify(expired));
 const wrongAudience=await new JwtService().signAsync(payload,{secret,algorithm:'HS256',issuer:'streamhub-api',audience:'other',expiresIn:'15m'});await assert.rejects(tokens.verify(wrongAudience));
});
