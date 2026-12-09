const actions = new Set(['register', 'login', 'refresh', 'logout', 'logout-all', 'verify-email', 'forgot-password', 'reset-password']);
const limit = 16 * 1024;
const unavailable = () => Response.json({ error: { code: 'STREAMHUB_API_NOT_CONFIGURED', message: 'StreamHub API origin is not configured for this preview.' } }, { status: 503, headers: { 'cache-control': 'no-store' } });

function uploadRouteAllowed(method: string, path: string): boolean {
  if (path === '/api/v1/uploads/channels') return method === 'GET' || method === 'POST';
  if (path === '/api/v1/uploads/sessions') return method === 'POST';
  if (path === '/api/v1/uploads/drafts') return method === 'GET';
  return /^\/api\/v1\/uploads\/sessions\/[0-9a-f-]{36}$/.test(path) && ['GET','DELETE'].includes(method)
    || /^\/api\/v1\/uploads\/sessions\/[0-9a-f-]{36}\/(parts|complete)$/.test(path) && method === 'POST'
    || /^\/api\/v1\/uploads\/drafts\/[0-9a-f-]{36}$/.test(path) && method === 'PATCH';
}

/** Forward only the allowlisted StreamHub auth and upload API surface. Never fall back to another service. */
export async function proxyAccount(request: Request, send: typeof fetch = fetch, streamHubApiOrigin?: string): Promise<Response | null> {
  const url = new URL(request.url);
  const isUpload = url.pathname === '/api/v1/uploads' || url.pathname.startsWith('/api/v1/uploads/');
  const isAuth = url.pathname.startsWith('/api/v1/auth/');
  if (!isUpload && !isAuth) return null;
  if (url.search) return new Response('Not found', { status: 404 });
  if (!streamHubApiOrigin) return unavailable();
  if (isUpload && !uploadRouteAllowed(request.method, url.pathname)) return new Response('Not found', { status: 404 });
  const action = url.pathname.slice('/api/v1/auth/'.length);
  const valid = request.method === 'POST' && actions.has(action) || request.method === 'GET' && action === 'me';
  if (isAuth && !valid) return new Response('Not found', { status: 404 });
  if (request.method === 'POST' && request.headers.get('origin') !== url.origin) return new Response('Invalid origin', { status: 403 });
  if (['PATCH','DELETE'].includes(request.method) && request.headers.get('origin') !== url.origin) return new Response('Invalid origin', { status: 403 });
  const announced = request.headers.get('content-length');
  if (announced && (!/^\d+$/.test(announced) || Number(announced) > limit)) return new Response('Request too large', { status: 413 });
  let body: ArrayBuffer | undefined;
  if (request.body) {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) { await reader.cancel(); return new Response('Request too large', { status: 413 }); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    body = bytes.buffer;
  }
  const headers = new Headers();
  for (const key of ['origin', 'content-type', 'accept', 'authorization']) {
    const value = request.headers.get(key);
    if (value) headers.set(key, value);
  }
  const refreshCookie = request.headers.get('cookie')?.split(';').map(x => x.trim()).find(x => x.startsWith('streamhub_refresh='));
  if (refreshCookie) headers.set('cookie', refreshCookie);
  let upstreamOrigin: string;
  try {
    const parsed = new URL(streamHubApiOrigin);
    if (parsed.origin !== streamHubApiOrigin || parsed.username || parsed.password || parsed.search || parsed.hash) throw new Error();
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'api') throw new Error();
    if ((parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') && parsed.port === '3000') throw new Error();
    if (parsed.hostname === 'aurora-production-d702fdd0.up.railway.app') throw new Error();
    upstreamOrigin = parsed.origin;
  } catch {
    return unavailable();
  }
  try {
    const upstream = await send(upstreamOrigin + url.pathname, {
      method: request.method, headers, body, redirect: 'manual',
    });
    const resultHeaders = new Headers(upstream.headers);
    // Fetch may decode the upstream payload. Its transport headers no longer
    // describe the body handed to the frontend runtime; let it frame the reply.
    for (const key of ['content-encoding', 'content-length', 'transfer-encoding', 'connection', 'keep-alive', 'trailer', 'upgrade']) {
      resultHeaders.delete(key);
    }
    resultHeaders.set('cache-control', 'no-store');
    return new Response(upstream.body, { status: upstream.status, headers: resultHeaders });
  } catch {
    return Response.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Account service unavailable' } }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
