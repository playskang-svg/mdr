// 광주 무드리 라이온스클럽 kmudeuri.jeakyung.com
// /api/* → API, /files/* → R2, 나머지 → 정적 파일(SPA 대체: index.html)
import { handleApi } from './api/index.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.hostname === 'www.kmudeuri.jeakyung.com') {
      url.hostname = 'kmudeuri.jeakyung.com';
      return Response.redirect(url.toString(), 301);
    }
    if (url.pathname.startsWith('/api/')) return handleApi(request, env, ctx);
    if (url.pathname.startsWith('/files/')) return serveFile(request, env, ctx, decodeURIComponent(url.pathname.slice(7)));

    const res = await env.ASSETS.fetch(request);
    if (res.status !== 404) return res;
    // SPA 경로
    const accept = request.headers.get('Accept') || '';
    if (request.method === 'GET' && accept.includes('text/html')) {
      const idx = await env.ASSETS.fetch(new Request(new URL('/index.html', url), request));
      return new Response(idx.body, { status: 200, headers: idx.headers });
    }
    return res;
  },
};

async function serveFile(request, env, ctx, key) {
  if (!key || key.includes('..')) return new Response('Not found', { status: 404 });
  const cache = caches.default;
  const hit = await cache.match(request);
  if (hit) return hit;
  const range = request.headers.get('Range');
  const obj = await env.FILES.get(key, range ? { range: request.headers } : undefined);
  if (!obj) return new Response('Not found', { status: 404 });
  const h = new Headers();
  obj.writeHttpMetadata(h);
  h.set('ETag', obj.httpEtag);
  h.set('Cache-Control', 'public, max-age=31536000, immutable');
  h.set('Accept-Ranges', 'bytes');
  if (range && obj.range) {
    const { offset = 0, length = obj.size - offset } = obj.range;
    h.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${obj.size}`);
    h.set('Content-Length', String(length));
    return new Response(obj.body, { status: 206, headers: h });
  }
  const res = new Response(obj.body, { headers: h });
  if (request.method === 'GET') ctx.waitUntil(cache.put(request, res.clone()));
  return res;
}
