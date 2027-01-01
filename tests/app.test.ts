import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';

const appPromise = buildApp();

afterAll(async () => {
  const app = await appPromise;
  await app.close();
});

describe('Pibixo API foundation', () => {
  it('returns a healthy service status', async () => {
    const app = await appPromise;
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: 'ok', service: 'pibixo-api' });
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
      payload: { name: 'Test User', email: 'test@example.com', phone: '+919876543210', service: 'other', message: 'This is a test message.', website: 'https://spam.example' }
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

  it('keeps admin resources inaccessible to client-role JWTs', async () => {
    const app = await appPromise;
    const token = app.jwt.sign({ sub: 'client-test-id', email: 'client@example.com', role: 'client' });
    const response = await app.inject({ method: 'GET', url: '/api/v1/admin/overview', headers: { authorization: `Bearer ${token}` } });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ error: 'Forbidden' });
  });

  it('protects client profile updates from unauthenticated requests', async () => {
    const app = await appPromise;
    const response = await app.inject({ method: 'PATCH', url: '/api/v1/client/auth/profile', payload: { name: 'Updated Name' } });
    expect(response.statusCode).toBe(401);
  });

  it('protects client password changes from unauthenticated requests', async () => {
    const app = await appPromise;
    const response = await app.inject({ method: 'PUT', url: '/api/v1/client/auth/password', payload: { currentPassword: 'old-password', newPassword: 'a-long-new-password-123' } });
    expect(response.statusCode).toBe(401);
  });

  it('does not allow admin-role tokens to modify a client profile', async () => {
    const app = await appPromise;
    const token = app.jwt.sign({ sub: 'admin-test-id', email: 'admin@example.com', role: 'admin' });
    const response = await app.inject({ method: 'PATCH', url: '/api/v1/client/auth/profile', headers: { authorization: `Bearer ${token}` }, payload: { name: 'Updated Name' } });
    expect(response.statusCode).toBe(403);
  });

  it('protects client request history from unauthenticated requests', async () => {
    const app = await appPromise;
    const response = await app.inject({ method: 'GET', url: '/api/v1/client/auth/requests' });
    expect(response.statusCode).toBe(401);
  });

  it('protects project activation from unauthenticated requests', async () => {
    const app = await appPromise;
    const response = await app.inject({ method: 'POST', url: '/api/v1/admin/enquiries/test-enquiry/activate', payload: {} });
    expect(response.statusCode).toBe(401);
  });

  it('protects client project requests from unauthenticated requests', async () => {
    const app = await appPromise;
    const response = await app.inject({
      method: 'POST', url: '/api/v1/client/auth/projects/request',
      payload: { projectName: 'New website', service: 'web-development', message: 'I need a new business website.' }
    });
    expect(response.statusCode).toBe(401);
  });

  it('does not allow admin-role tokens to submit client project requests', async () => {
    const app = await appPromise;
    const token = app.jwt.sign({ sub: 'admin-test-id', email: 'admin@example.com', role: 'admin' });
    const response = await app.inject({
      method: 'POST', url: '/api/v1/client/auth/projects/request',
      headers: { authorization: `Bearer ${token}` },
      payload: { projectName: 'New website', service: 'web-development', message: 'I need a new business website.' }
    });
    expect(response.statusCode).toBe(403);
  });

  it('protects client invoice data from unauthenticated requests', async () => {
    const app = await appPromise;
    const response = await app.inject({ method: 'GET', url: '/api/v1/client/invoices' });
    expect(response.statusCode).toBe(401);
  });

  it('protects admin invoice management from unauthenticated requests', async () => {
    const app = await appPromise;
    const response = await app.inject({ method: 'GET', url: '/api/v1/admin/invoices' });
    expect(response.statusCode).toBe(401);
  });

  it('validates client registration input before touching the database', async () => {
    const app = await appPromise;
    const response = await app.inject({ method: 'POST', url: '/api/v1/client/auth/register', payload: { name: 'x', email: 'bad', password: 'short' } });
    expect(response.statusCode).toBe(400);
  });

  it('returns 404 for unknown routes', async () => {
    const app = await appPromise;
    const response = await app.inject({ method: 'GET', url: '/missing' });
    expect(response.statusCode).toBe(404);
  });
});
