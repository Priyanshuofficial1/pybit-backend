import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';

const appPromise = buildApp();

afterAll(async () => {
  const app = await appPromise;
  await app.close();
});

describe('Pybit API foundation', () => {
  it('returns a healthy service status', async () => {
    const app = await appPromise;
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: 'ok', service: 'pybit-api' });
  });

  it('rejects malformed contact submissions before database access', async () => {
    const app = await appPromise;
    const response = await app.inject({
      method: 'POST', url: '/api/v1/contact',
      payload: { name: 'x', email: 'not-an-email', service: 'unknown', message: 'short' }
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toHaveProperty('error');
  });

  it('silently filters honeypot submissions without database access', async () => {
    const app = await appPromise;
    const response = await app.inject({
      method: 'POST', url: '/api/v1/contact',
      payload: { name: 'Test User', email: 'test@example.com', service: 'other', message: 'This is a test message.', website: 'https://spam.example' }
    });
    expect(response.statusCode).toBe(202);
    expect(response.json()).toMatchObject({ message: 'Enquiry received' });
  });

  it('protects admin resources from unauthenticated requests', async () => {
    const app = await appPromise;
    const response = await app.inject({ method: 'GET', url: '/api/v1/admin/overview' });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ error: 'Unauthorized' });
  });

  it('validates admin login payloads', async () => {
    const app = await appPromise;
    const response = await app.inject({ method: 'POST', url: '/api/v1/admin/auth/login', payload: { email: 'bad', password: '' } });
    expect(response.statusCode).toBe(400);
  });

  it('returns 404 for unknown routes', async () => {
    const app = await appPromise;
    const response = await app.inject({ method: 'GET', url: '/missing' });
    expect(response.statusCode).toBe(404);
  });
});
