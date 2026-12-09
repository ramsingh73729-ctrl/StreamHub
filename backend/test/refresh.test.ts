import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {PrismaClient} from '@prisma/client';
import {createOpaqueToken,hashOpaqueToken} from '../src/auth/crypto';
import {rotateRefresh} from '../src/auth/refresh';
function fixture(token:string,expiresAt:Date){
 const session={id:'session',userId:'user',familyId:'family',refreshTokenHash:hashOpaqueToken(token),revokedAt:null as Date|null,expiresAt};
 const consumed=new Map<string,{tokenHash:string;userId:string;familyId:string;expiresAt:Date}>();
 const tx={session:{findUnique:async({where}:{where:{refreshTokenHash:string}})=>session.refreshTokenHash===where.refreshTokenHash?{...session}:null,updateMany:async({where,data}:{where:{id?:string;refreshTokenHash?:string;familyId?:string;userId?:string;revokedAt?:null;expiresAt?:{gt:Date}};data:{refreshTokenHash?:string;revokedAt?:Date}})=>{if(where.id && (session.id!==where.id||session.refreshTokenHash!==where.refreshTokenHash||session.revokedAt!==null||session.expiresAt<=where.expiresAt!.gt))return {count:0};if(where.familyId && (session.familyId!==where.familyId||session.userId!==where.userId||session.revokedAt!==null))return {count:0};Object.assign(session,data);return {count:1}}},consumedRefreshToken:{create:async({data}:{data:{tokenHash:string;userId:string;familyId:string;expiresAt:Date}})=>{consumed.set(data.tokenHash,data)},findUnique:async({where}:{where:{tokenHash:string}})=>consumed.get(where.tokenHash)||null}};
 return {session,prisma:{$transaction:async(cb:(t:typeof tx)=>unknown)=>cb(tx)} as unknown as PrismaClient};
}
test('rotation replaces hash and replay revokes the family',async()=>{const old=createOpaqueToken(),f=fixture(old,new Date(Date.now()+60000));const result=await rotateRefresh(f.prisma,old);assert.equal(result.status,'rotated');if(result.status!=='rotated')return;assert.notEqual(result.token,old);assert.equal(f.session.refreshTokenHash,hashOpaqueToken(result.token));assert.equal((await rotateRefresh(f.prisma,old)).status,'replay');assert.ok(f.session.revokedAt);assert.equal((await rotateRefresh(f.prisma,result.token)).status,'invalid')});
test('expired, revoked and malformed tokens cannot rotate',async()=>{const t=createOpaqueToken(),f=fixture(t,new Date(Date.now()-1000));assert.equal((await rotateRefresh(f.prisma,t)).status,'invalid');assert.equal((await rotateRefresh(f.prisma,'bad')).status,'invalid')});
