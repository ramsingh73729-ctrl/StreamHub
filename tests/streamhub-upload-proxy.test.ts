import test from 'node:test';
import assert from 'node:assert/strict';
import { proxyAccount } from '../worker/account-proxy';

test('uploads stay disabled until an explicit StreamHub API origin is configured', async () => {
  let sent = false;
  const response = await proxyAccount(new Request('https://preview.test/api/v1/uploads/channels'), async () => {
    sent = true;
    return Response.json({ data: [] });
  });
  assert.equal(response?.status, 503);
  assert.equal((await response?.json() as { error: { code: string } }).error.code, 'STREAMHUB_API_NOT_CONFIGURED');
  assert.equal(sent, false);
});

test('upload proxy forwards only the allowlisted API path to explicit StreamHub origin', async () => {
  let forwarded = '';
  const request = new Request('http://localhost:5173/api/v1/uploads/drafts', {
    headers: { Authorization: 'Bearer test-access-token' },
  });
  const response = await proxyAccount(request, async (input, init) => {
    forwarded = String(input);
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer test-access-token');
    return Response.json({ data: [] });
  }, 'http://localhost:3001');
  assert.equal(response?.status, 200);
  assert.equal(forwarded, 'http://localhost:3001/api/v1/uploads/drafts');
});

test('upload proxy rejects unapproved routes and cross-origin mutations', async () => {
  const send = async () => Response.json({ data: {} });
  const wrongRoute = await proxyAccount(new Request('https://preview.test/api/v1/uploads/admin'), send, 'https://api.example.test');
  assert.equal(wrongRoute?.status, 404);
  const wrongOrigin = await proxyAccount(new Request('https://preview.test/api/v1/uploads/channels', {
    method: 'POST', headers: { Origin: 'https://attacker.test', 'Content-Type': 'application/json' }, body: '{}',
  }), send, 'https://api.example.test');
  assert.equal(wrongOrigin?.status, 403);
});
