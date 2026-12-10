import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { env } from './config/env.js';
import { healthRoutes } from './routes/health.js';
import { contactRoutes } from './routes/contact.js';

export async function buildApp() {
  const app = Fastify({
    logger: { level: env.NODE_ENV === 'production' ? 'info' : 'debug' },
    bodyLimit: 16 * 1024
  });

  await app.register(helmet);
  await app.register(cors, {
    origin: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
    methods: ['GET', 'POST', 'OPTIONS']
  });
  await app.register(rateLimit, {
    max: 60,
    timeWindow: '1 minute'
  });

  await app.register(healthRoutes);
  await app.register(contactRoutes, { prefix: '/api/v1' });

  app.setNotFoundHandler((_request, reply) => {
    return reply.code(404).send({ error: 'Route not found' });
  });

  return app;
}
