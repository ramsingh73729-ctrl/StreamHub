import test from 'node:test';
import assert from 'node:assert/strict';
import { accountRequest, parseSession } from '../lib/account-client';

test('account login sends credentials only in a same-origin POST body', async () => {
  const old = globalThis.fetch;
  try {
    globalThis.fetch = async (input, init) => {
      assert.equal(input, '/api/v1/auth/login');
      assert.equal(init?.credentials, 'same-origin');
      assert.equal(init?.method, 'POST');
      assert.equal(JSON.parse(String(init?.body)).email, 'person@example.invalid');
      return new Response(JSON.stringify({data:{accessToken:'token',user:{id:'1',email:'person@example.invalid',displayName:'Person',role:'USER'}}}),{headers:{'content-type':'application/json'}});
    };
    const result = parseSession(await accountRequest('login', {email:'person@example.invalid',password:'test-password-123'}));
    assert.equal(result.user.id, '1');
  } finally { globalThis.fetch = old; }
});

test('rejects a static fallback page and malformed session', async () => {
  const old = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('<html>unavailable</html>',{headers:{'content-type':'text/html'}});
    await assert.rejects(() => accountRequest('login', {}));
    assert.throws(() => parseSession({accessToken:'x',user:{}}));
  } finally { globalThis.fetch = old; }
});
