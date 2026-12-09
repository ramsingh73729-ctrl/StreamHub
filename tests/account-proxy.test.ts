import test from 'node:test';
import assert from 'node:assert/strict';
import { proxyAccount } from '../worker/account-proxy';

test('forwards approved account requests only to the explicitly configured StreamHub API', async () => {
  const request = new Request('https://preview.example/api/v1/auth/login', {method:'POST',headers:{origin:'https://preview.example','content-type':'application/json',cookie:'unrelated=private; streamhub_refresh=old'},body:'{"email":"test@example.invalid"}'});
  const response = await proxyAccount(request, async (input, init) => {
    assert.equal(input, 'http://localhost:3001/api/v1/auth/login');
    assert.equal(new Headers(init?.headers).get('origin'), 'https://preview.example');
    assert.equal(new Headers(init?.headers).get('cookie'), 'streamhub_refresh=old');
    assert.equal(init?.redirect, 'manual');
    return new Response('{"data":{}}',{headers:{'set-cookie':'streamhub_refresh=new; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth'}});
  }, 'http://localhost:3001');
  assert.equal(response?.status,200);
  assert.match(response?.headers.get('set-cookie') || '', /HttpOnly/);
  assert.equal(response?.headers.get('cache-control'),'no-store');
});

test('fails closed for account requests when StreamHub API origin is missing', async () => {
  let sent = false;
  const response = await proxyAccount(new Request('https://preview.example/api/v1/auth/login', {
    method: 'POST', headers: { origin: 'https://preview.example', 'content-type': 'application/json' }, body: '{}',
  }), async () => { sent = true; return Response.json({}); });
  assert.equal(response?.status, 503);
  assert.equal((await response?.json() as { error: { code: string } }).error.code, 'STREAMHUB_API_NOT_CONFIGURED');
  assert.equal(sent, false);
});

test('refuses AURORA and local port 3000 as StreamHub API targets', async () => {
  let sent = false;
  const send = async () => { sent = true; return Response.json({}); };
  const request = new Request('https://preview.example/api/v1/auth/me');
  for (const blocked of ['http://localhost:3000', 'http://127.0.0.1:3000', 'https://aurora-production-d702fdd0.up.railway.app']) {
    const response = await proxyAccount(request, send, blocked);
    assert.equal(response?.status, 503, blocked);
  }
  assert.equal(sent, false);
});

test('blocks unrelated auth paths, cross-origin writes and oversized bodies', async () => {
  const denied = async () => { throw new Error('backend must not be called'); };
  assert.equal((await proxyAccount(new Request('https://preview.example/api/v1/auth/google'), denied, 'http://localhost:3001'))?.status,404);
  assert.equal((await proxyAccount(new Request('https://preview.example/api/v1/auth/login',{method:'POST',headers:{origin:'https://attacker.example'},body:'{}'}), denied, 'http://localhost:3001'))?.status,403);
  assert.equal((await proxyAccount(new Request('https://preview.example/api/v1/auth/login',{method:'POST',headers:{origin:'https://preview.example'},body:'a'.repeat(17000)}), denied, 'http://localhost:3001'))?.status,413);
  assert.equal(await proxyAccount(new Request('https://aurora.example/'),denied),null);
});

test('proxy reframes a decoded response and keeps the refresh cookie', async () => {
  const url = 'https://frontend.example.test';
  const body = {data:{message:'If eligible, a verification email will be sent.'}};
  const upstream = new Response(JSON.stringify(body), {
    status:202,
    headers:{
      'content-type':'application/json','content-encoding':'gzip','content-length':'54',
      'transfer-encoding':'chunked','set-cookie':'streamhub_refresh=fixture; HttpOnly; Secure',
    }
  });
  const req = new Request(url + '/api/v1/auth/register', {method:'POST',headers:{origin:url},body:'{}'});
  const result = await proxyAccount(req, async () => upstream, 'https://api.example.test');
  assert.ok(result);
  assert.equal(result.status, 202);
  for (const header of ['content-encoding','content-length','transfer-encoding']) assert.equal(result.headers.get(header),null);
  assert.match(result.headers.get('set-cookie')??'', /streamhub_refresh=fixture/);
  assert.deepEqual(await result.json(), body);
});
