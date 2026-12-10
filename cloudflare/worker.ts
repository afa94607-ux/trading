/**
 * Cloudflare Workers edge entry point for the Trading Page (`trading`).
 * Serves built SPA static assets from dist/ with SPA fallback and proxies
 * API & WebSocket market routes to the authoritative production backend origin.
 */

export interface WorkerEnv {
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  API_ORIGIN?: string;
  APP_MODE?: string;
}

function normalizeOrigin(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

function withSecurityHeaders(res: Response): Response {
  const headers = new Headers(res.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.hostname === 'www.aurextrading.app') {
      return Response.redirect(`https://aurextrading.app${url.pathname}${url.search}`, 301);
    }
    const apiOrigin = normalizeOrigin(env.API_ORIGIN);

    // Edge health probe (always responds cleanly even before API_ORIGIN is configured)
    if (url.pathname === '/api/health' && !apiOrigin) {
      return new Response(
        JSON.stringify({
          ok: true,
          worker: 'trading',
          runtime: 'cloudflare-worker',
          mode: env.APP_MODE || 'paper_trading',
          apiOriginConfigured: false,
          timestamp: new Date().toISOString(),
        }),
        {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    // Forward API and WebSocket calls to the configured authoritative backend origin
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws/')) {
      if (!apiOrigin) {
        return new Response(
          JSON.stringify({
            error:
              'API_ORIGIN is not configured for the trading Worker. Set API_ORIGIN in Cloudflare Worker environment variables to your authoritative backend URL.',
          }),
          {
            status: 503,
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-store',
            },
          }
        );
      }

      const upstreamUrl = `${apiOrigin}${url.pathname}${url.search}`;
      const upstreamHeaders = new Headers(request.headers);
      upstreamHeaders.set('X-Forwarded-Host', url.host);
      upstreamHeaders.set('X-Forwarded-Proto', url.protocol.replace(':', ''));

      const proxiedReq = new Request(upstreamUrl, {
        method: request.method,
        headers: upstreamHeaders,
        body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
        redirect: 'manual',
      });
      return fetch(proxiedReq);
    }

    // Serve static frontend assets with SPA index.html fallback
    const assetResponse = await env.ASSETS.fetch(request);
    if (assetResponse.status === 404 && !url.pathname.includes('.')) {
      const spaRequest = new Request(new URL('/index.html', url.origin).toString(), request);
      const spaResponse = await env.ASSETS.fetch(spaRequest);
      return withSecurityHeaders(spaResponse);
    }
    return withSecurityHeaders(assetResponse);
  },
};
