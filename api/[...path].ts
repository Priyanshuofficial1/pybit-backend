import { buildApp } from '../dist/app.js';

let appPromise: ReturnType<typeof buildApp> | undefined;
export const config = { api: { bodyParser: false } };

export default async function handler(req: any, res: any) {
  try {
    appPromise ??= buildApp();
    const app = await appPromise;
    await app.ready();
    // Vercel's filesystem function route captures one path segment. The rewrite
    // sends all /api/v1/* traffic here and carries the remaining route in a query.
    const incoming = new URL(req.url || '/', 'http://localhost');
    const forwardedPath = incoming.searchParams.get('__pybit_path');
    if (forwardedPath !== null) {
      incoming.searchParams.delete('__pybit_path');
      const route = forwardedPath.replace(/^\/+/, '');
      const query = incoming.searchParams.toString();
      req.url = `/api/v1/${route}${query ? `?${query}` : ''}`;
    }
    app.server.emit('request', req, res);
  } catch (error) {
    console.error('Pibixo API function failed', error);
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Internal server error' }));
  }
}
