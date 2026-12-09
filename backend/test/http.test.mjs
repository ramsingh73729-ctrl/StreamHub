import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import request from 'supertest';
const require=createRequire(import.meta.url);
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'postgresql://u:p@localhost/db',REDIS_URL:'redis://localhost:6379',APP_ORIGIN:'http://localhost:3001',ACCESS_TOKEN_SECRET:'x'.repeat(32),SMTP_HOST:'localhost',SMTP_PORT:'1025',SMTP_FROM:'test@example.com',S3_ENDPOINT:'http://localhost:9000',S3_PUBLIC_ENDPOINT:'http://localhost:9000',S3_BUCKET:'streamhub-quarantine',S3_ACCESS_KEY_ID:'streamhub-local',S3_SECRET_ACCESS_KEY:'s'.repeat(32)});
require('reflect-metadata');
const {Test}=require('@nestjs/testing');
const {VersioningType}=require('@nestjs/common');
const cookieParser=require('cookie-parser');
const {AppModule}=require('../dist/app');
const {Resources}=require('../dist/resources');
const {EmailQueue}=require('../dist/auth/mail');
const {ErrorFilter,Envelope}=require('../dist/main');
function database(){
 const users=[],tokens=[],sessions=[],consumed=[];let i=0;
 const find=(list,where)=>list.find(v=>Object.entries(where).every(([k,x])=>v[k]===x));
 const db={user:{findUnique:async({where})=>find(users,where)||null,create:async({data})=>{const row={id:'u'+(++i),emailVerifiedAt:null,googleSubject:null,deletedAt:null,role:'USER',...data};delete row.tokens;users.push(row);if(data.tokens)tokens.push({id:'t'+(++i),userId:row.id,usedAt:null,...data.tokens.create});return row},update:async({where,data})=>Object.assign(find(users,where),data)},
 verificationToken:{findUnique:async({where})=>find(tokens,where)||null,create:async({data})=>{const row={id:'t'+(++i),usedAt:null,...data};tokens.push(row);return row},updateMany:async({where,data})=>{let n=0;for(const v of tokens){if(where.id&&v.id!==where.id)continue;if(where.userId&&v.userId!==where.userId)continue;if(where.purpose&&v.purpose!==where.purpose)continue;if(where.usedAt===null&&v.usedAt!==null)continue;if(where.expiresAt&&v.expiresAt<=where.expiresAt.gt)continue;Object.assign(v,data);n++}return {count:n}}},
 session:{findUnique:async({where,include})=>{const row=find(sessions,where);return row?(include?{...row,user:find(users,{id:row.userId})}:{...row}):null},create:async({data})=>{const row={id:'s'+(++i),revokedAt:null,...data};sessions.push(row);return row},updateMany:async({where,data})=>{let n=0;for(const v of sessions){if(where.id&&v.id!==where.id)continue;if(where.userId&&v.userId!==where.userId)continue;if(where.familyId&&v.familyId!==where.familyId)continue;if(where.refreshTokenHash&&v.refreshTokenHash!==where.refreshTokenHash)continue;if(where.revokedAt===null&&v.revokedAt!==null)continue;if(where.expiresAt&&v.expiresAt<=where.expiresAt.gt)continue;Object.assign(v,data);n++}return {count:n}}},
 consumedRefreshToken:{findUnique:async({where})=>find(consumed,where)||null,create:async({data})=>{consumed.push({...data});return data}}};db.$transaction=async fn=>fn(db);return db;
}
test('HTTP signup, verify, login, refresh replay, reset and access checks',async()=>{
 const db=database(),sent=[];const resource={prisma:db,redis:{eval:async()=>1}};const mail={send:async(kind,email,token)=>{sent.push({kind,email,token})}};
 const module=await Test.createTestingModule({imports:[AppModule]}).overrideProvider(Resources).useValue(resource).overrideProvider(EmailQueue).useValue(mail).compile();
 const app=module.createNestApplication();app.use(cookieParser());app.setGlobalPrefix('api');app.enableVersioning({type:VersioningType.URI,defaultVersion:'1'});app.useGlobalFilters(new ErrorFilter());app.useGlobalInterceptors(new Envelope());await app.init();
 try{
  const path='/api/v1/auth',origin='http://localhost:3001',body={email:'person@example.com',password:'strong password 123',displayName:'Person'};
  await request(app.getHttpServer()).post(path+'/register').set('Origin','http://evil.example').send(body).expect(403);
  await request(app.getHttpServer()).post(path+'/register').set('Origin',origin).send(body).expect(202);
  assert.equal(sent[0].kind,'verify');const verify={token:sent[0].token};await request(app.getHttpServer()).post(path+'/verify-email').set('Origin',origin).send(verify).expect(200);
  await request(app.getHttpServer()).post(path+'/verify-email').set('Origin',origin).send(verify).expect(400);
  const login=await request(app.getHttpServer()).post(path+'/login').set('Origin',origin).send({email:body.email,password:body.password}).expect(200);
  const oldCookie=login.headers['set-cookie'][0].split(';')[0],access=login.body.data.accessToken;
  await request(app.getHttpServer()).get(path+'/me').set('Authorization','Bearer '+access).expect(200);
  const refresh=await request(app.getHttpServer()).post(path+'/refresh').set('Origin',origin).set('Cookie',oldCookie).send({}).expect(200);const newCookie=refresh.headers['set-cookie'][0].split(';')[0];assert.notEqual(oldCookie,newCookie);
  await request(app.getHttpServer()).post(path+'/refresh').set('Origin',origin).set('Cookie',oldCookie).send({}).expect(401);
  await request(app.getHttpServer()).get(path+'/me').set('Authorization','Bearer '+refresh.body.data.accessToken).expect(401);
  await request(app.getHttpServer()).post(path+'/forgot-password').set('Origin',origin).send({email:body.email}).expect(202);assert.equal(sent.at(-1).kind,'reset');
  const reset={token:sent.at(-1).token,password:'another strong password'};await request(app.getHttpServer()).post(path+'/reset-password').set('Origin',origin).send(reset).expect(200);
  await request(app.getHttpServer()).post(path+'/reset-password').set('Origin',origin).send(reset).expect(400);
  await request(app.getHttpServer()).post(path+'/login').set('Origin',origin).send({email:body.email,password:body.password}).expect(401);
  const login2=await request(app.getHttpServer()).post(path+'/login').set('Origin',origin).send({email:body.email,password:reset.password}).expect(200);
  const login3=await request(app.getHttpServer()).post(path+'/login').set('Origin',origin).send({email:body.email,password:reset.password}).expect(200);
  const cookie2=login2.headers['set-cookie'][0].split(';')[0];
  await request(app.getHttpServer()).post(path+'/logout').set('Origin',origin).set('Cookie',cookie2).send({}).expect(200);
  await request(app.getHttpServer()).get(path+'/me').set('Authorization','Bearer '+login2.body.data.accessToken).expect(401);
  await request(app.getHttpServer()).post(path+'/logout-all').set('Origin',origin).set('Authorization','Bearer '+login3.body.data.accessToken).send({}).expect(200);
  await request(app.getHttpServer()).get(path+'/me').set('Authorization','Bearer '+login3.body.data.accessToken).expect(401);
 }finally{await app.close()}
});
