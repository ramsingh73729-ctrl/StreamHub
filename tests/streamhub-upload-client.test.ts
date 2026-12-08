import test from 'node:test';
import assert from 'node:assert/strict';
import { uploadFileResumable } from '../lib/streamhub/upload-api';

const sessionId = '00000000-0000-4000-8000-000000000001';
const videoFile = new File(['video-data'], 'clip.mp4', { type: 'video/mp4' });
const activeSession = (parts: Array<{ partNumber: number; etag: string; size: number }> = [], fingerprints: Array<{ partNumber: number; sha256: string }> = []) => ({
  sessionId, videoId: '00000000-0000-4000-8000-000000000002', status: 'UPLOADING',
  expectedSize: videoFile.size, partSize: videoFile.size, partCount: 1,
  declaredContentType: videoFile.type, expiresAt: new Date(Date.now() + 60_000).toISOString(), parts, fingerprints,
});
async function fingerprint(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

class TestXhr {
  upload: { onprogress: ((event: { loaded: number; lengthComputable: boolean }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  status = 200;
  static instances: TestXhr[] = [];
  static mode: 'success' | 'accepted-then-network-error' | 'wait' = 'success';
  constructor() { TestXhr.instances.push(this); }
  open() {}
  setRequestHeader() {}
  getResponseHeader() { return '"stored-etag"'; }
  send(body: Blob) {
    if (TestXhr.mode === 'wait') return;
    queueMicrotask(() => {
      this.upload.onprogress?.({ loaded: body.size, lengthComputable: true });
      if (TestXhr.mode === 'accepted-then-network-error') this.onerror?.();
      else this.onload?.();
    });
  }
  abort() { this.onabort?.(); }
}

async function withFakes<T>(run: () => Promise<T>, statusCalls: () => ReturnType<typeof activeSession>): Promise<{ result: T; calls: Array<{ url: string; method: string; body?: unknown }> }> {
  const oldFetch = globalThis.fetch;
  const oldXhr = globalThis.XMLHttpRequest;
  let currentSession = activeSession();
  const calls: Array<{ url: string; method: string; body?: unknown }> = [];
  globalThis.XMLHttpRequest = TestXhr as unknown as typeof XMLHttpRequest;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined;
    calls.push({ url, method, body });
    if (url.endsWith('/sessions/' + sessionId) && method === 'GET') {
      currentSession = statusCalls();
      return Response.json({ data: currentSession });
    }
    if (url.endsWith('/sessions/' + sessionId + '/parts')) {
      const sha256 = (body as { sha256: string }).sha256;
      return Response.json({ data: { url: 'https://storage.test/signed', checksumSha256: Buffer.from(sha256, 'hex').toString('base64') } });
    }
    if (url.endsWith('/sessions/' + sessionId + '/complete')) return Response.json({ data: { ...currentSession, status: 'UPLOADED_QUARANTINED' } });
    throw new Error('Unexpected request ' + method + ' ' + url);
  };
  TestXhr.instances = [];
  try {
    return { result: await run(), calls };
  } finally {
    globalThis.fetch = oldFetch;
    globalThis.XMLHttpRequest = oldXhr;
  }
}

test('resumable client reports actual bytes and completes after a part transfer', async () => {
  TestXhr.mode = 'success';
  const progress: number[] = [];
  const { result: outcome } = await withFakes(async () => uploadFileResumable(sessionId, videoFile, bytes => progress.push(bytes)), () => activeSession());
  assert.equal(outcome.status, 'UPLOADED_QUARANTINED');
  assert.ok(progress.includes(videoFile.size));
  assert.equal(TestXhr.instances.length, 1);
});

test('resume reconciles a part accepted by storage when its response was lost', async () => {
  TestXhr.mode = 'accepted-then-network-error';
  const originalHash = await fingerprint(videoFile);
  let reads = 0;
  const { result, calls } = await withFakes(async () => uploadFileResumable(sessionId, videoFile, () => {}), () => {
    reads += 1;
    return reads === 1 ? activeSession() : activeSession(
      [{ partNumber: 1, etag: '"stored-etag"', size: videoFile.size }],
      [{ partNumber: 1, sha256: originalHash }],
    );
  });
  assert.equal(result.status, 'UPLOADED_QUARANTINED');
  assert.equal(calls.filter(call => call.url.endsWith('/parts')).length, 1);
  assert.equal(TestXhr.instances.length, 1);
});

test('resume rejects same-size replacement files before reusing a stored part', async () => {
  const replacement = new File(['other-data'], 'clip.mp4', { type: 'video/mp4' });
  const originalHash = await fingerprint(videoFile);
  assert.equal(replacement.size, videoFile.size);
  const { calls } = await withFakes(async () => {
    await assert.rejects(
      uploadFileResumable(sessionId, replacement, () => {}),
      /different file|original file/i,
    );
  }, () => activeSession(
    [{ partNumber: 1, etag: '"stored-etag"', size: videoFile.size }],
    [{ partNumber: 1, sha256: originalHash }],
  ));
  assert.equal(calls.some(call => call.url.endsWith('/complete')), false);
});
