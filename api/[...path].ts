import { buildApp } from '../dist/app.js';

let appPromise: ReturnType<typeof buildApp> | undefined;

export default async function handler(req: any, res: any) {
  try {
    appPromise ??= buildApp();
    const app = await appPromise;
    const originalUrl = req.url || '/';
    const url = originalUrl === '/api/health' || originalUrl.startsWith('/api/health?')
      ? originalUrl.replace(/^\/api\/health/, '/health')
      : originalUrl;
    const headers = Object.fromEntries(
      Object.entries(req.headers || {}).filter(([key]) =>
        !['content-length', 'transfer-encoding', 'connection'].includes(key.toLowerCase())
      )
    );
    const payload = req.body === undefined
      ? undefined
      : typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    const result: any = await (app as any).inject({
      method: req.method || 'GET',
      url,
      headers: headers as any,
      ...(payload === undefined ? {} : { payload })
    });
    res.statusCode = result.statusCode;
    for (const [key, value] of Object.entries(result.headers)) {
      if (value !== undefined && !['content-length', 'transfer-encoding', 'connection'].includes(key.toLowerCase())) {
        res.setHeader(key, value as string | number | readonly string[]);
      }
    }
    res.end(result.rawPayload);
  } catch (error) {
    console.error('Pybit API function failed', error);
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Internal server error' }));
  }
}
