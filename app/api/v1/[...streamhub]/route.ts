import { proxyAccount } from '../../../../worker/account-proxy';

export const dynamic = 'force-dynamic';

async function handle(request: Request): Promise<Response> {
  const origin = process.env.STREAMHUB_API_ORIGIN;
  const publicOrigin = process.env.RENDER_EXTERNAL_URL;
  const original = new URL(request.url);
  let scoped = request;
  if (publicOrigin) {
    let parsed: URL;
    try { parsed = new URL(publicOrigin); }
    catch { return new Response('StreamHub frontend origin is not configured', { status: 503 }); }
    if (parsed.protocol !== 'https:' || parsed.origin !== publicOrigin) {
      return new Response('StreamHub frontend origin is not configured', { status: 503 });
    }
    // Derive the public origin from host configuration, never forwarded headers.
    parsed.pathname = original.pathname;
    parsed.search = original.search;
    scoped = new Request(parsed, request);
  }
  return (await proxyAccount(scoped, fetch, origin)) ?? new Response('Not found', { status: 404 });
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
