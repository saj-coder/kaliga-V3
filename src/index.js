export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== 'GET' || !['/', '/api/health'].includes(url.pathname)) {
      return new Response('Not found', { status: 404 });
    }
    const headers = { 'Cache-Control': 'no-store' };
    try {
      const result = await env.DB.prepare('SELECT 1 AS test').first();
      if (result?.test !== 1) throw new Error('Database check failed');
      return Response.json({ project: 'Kaliga V3', version: '0.1.0', backend: 'Cloudflare Workers', database: 'Cloudflare D1', connection: 'CONNECTED', status: 'ONLINE' }, { headers });
    } catch {
      return Response.json({ project: 'Kaliga V3', connection: 'FAILED' }, { status: 503, headers });
    }
  }
};
