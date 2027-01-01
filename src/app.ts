import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import jwt from '@fastify/jwt';
import { env } from './config/env.js';
import { healthRoutes } from './routes/health.js';
import { contactRoutes } from './routes/contact.js';
import { adminAuthRoutes } from './routes/admin-auth.js';
import { clientAuthRoutes } from './routes/client-auth.js';
import { adminRoutes } from './routes/admin.js';
import { paymentRoutes } from './routes/payments.js';
import { prisma } from './lib/prisma.js';

export async function buildApp() {
  const app = Fastify({
    logger: { level: env.NODE_ENV === 'production' ? 'info' : 'debug' },
    bodyLimit: 16 * 1024
  });

  await app.register(helmet);
  await app.register(jwt, { secret: env.JWT_SECRET ?? 'pybit-test-only-secret-not-for-production-0000', sign: { expiresIn: '15m' } });
  app.decorate('authenticate', async function (request, reply) {
    try { await request.jwtVerify(); }
    catch { return reply.code(401).send({ error: 'Unauthorized' }); }
    if (request.user.role === 'client') {
      const client = await prisma.client.findUnique({ where: { id: request.user.sub }, select: { archivedAt: true } });
      if (client?.archivedAt) return reply.code(401).send({ error: 'This client account is archived. Contact Pibixo for assistance.' });
    }
  });
  await app.register(cors, {
    origin: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS']
  });
  await app.register(rateLimit, {
    max: 60,
    timeWindow: '1 minute'
  });

  await app.register(healthRoutes);
  await app.register(contactRoutes, { prefix: '/api/v1' });
  await app.register(adminAuthRoutes, { prefix: '/api/v1/admin/auth' });
  await app.register(clientAuthRoutes, { prefix: '/api/v1/client/auth' });
  await app.register(adminRoutes, { prefix: '/api/v1/admin' });
  await app.register(paymentRoutes, { prefix: '/api/v1' });

  app.setNotFoundHandler((_request, reply) => {
    return reply.code(404).send({ error: 'Route not found' });
  });

  return app;
}
