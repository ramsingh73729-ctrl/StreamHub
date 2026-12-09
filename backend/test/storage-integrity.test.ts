import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {verifyStoredPartHashes} from '../src/uploads/storage';

const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const expected=[{partNumber:1,sha256:hash('abcd')},{partNumber:2,sha256:hash('efgh')},{partNumber:3,sha256:hash('i')}];
async function* chunks(...values:string[]){for(const v of values)yield Buffer.from(v);}
test('private byte verification checks every part across stream chunk boundaries',async()=>{
 assert.equal(await verifyStoredPartHashes(chunks('ab','cdefg','hi'),9,4,expected),true);
 assert.equal(await verifyStoredPartHashes(chunks('abcd','Efgh','i'),9,4,expected),false);
 assert.equal(await verifyStoredPartHashes(chunks('abcdefgh'),9,4,expected),false);
 assert.equal(await verifyStoredPartHashes(chunks('abcdefghi','j'),9,4,expected),false);
 assert.equal(await verifyStoredPartHashes(chunks('abcdefghi'),9,4,[expected[0],expected[1],expected[1]]),false);
});
