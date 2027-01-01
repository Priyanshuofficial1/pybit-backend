import { buildApp } from '../dist/app.js';

let appPromise: ReturnType<typeof buildApp> | undefined;
export const config = { api: { bodyParser: false } };

export default async function handler(req: any, res: any) {
  try {
    appPromise ??= buildApp();
    const app = await appPromise;
    await app.ready();
    req.url = (req.url || '/').replace(/^\/api\/health(?=\?|$)/, '/health');
    app.server.emit('request', req, res);
  } catch (error) {
    console.error('Pibixo health function failed', error);
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Internal server error' }));
  }
}
