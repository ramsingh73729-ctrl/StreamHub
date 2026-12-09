import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseConfig} from '../src/config';
const valid={NODE_ENV:'test',DATABASE_URL:'postgresql://u:p@localhost/db',REDIS_URL:'redis://localhost:6379',APP_ORIGIN:'http://localhost:3001',ACCESS_TOKEN_SECRET:'x'.repeat(32),SMTP_HOST:'localhost',SMTP_PORT:'1025',SMTP_FROM:'test@example.com',S3_ENDPOINT:'http://localhost:9000',S3_PUBLIC_ENDPOINT:'http://localhost:9000',S3_BUCKET:'streamhub-quarantine',S3_ACCESS_KEY_ID:'streamhub-local',S3_SECRET_ACCESS_KEY:'s'.repeat(32)};
test('accepts a complete local configuration',()=>{const c=parseConfig(valid);assert.equal(c.PORT,3000);assert.equal(c.APP_ORIGIN,'http://localhost:3001')});
test('rejects missing secrets and non-origin CORS values',()=>{assert.throws(()=>parseConfig({...valid,ACCESS_TOKEN_SECRET:'short'}));assert.throws(()=>parseConfig({...valid,APP_ORIGIN:'http://localhost:3001/path'}));assert.throws(()=>parseConfig({...valid,NODE_ENV:'production'}));});
