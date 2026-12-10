import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(200)
});

export async function adminAuthRoutes(app: FastifyInstance) {
  app.post('/login', {
    config: { rateLimit: { max: 5, timeWindow: '1 minute' } }
  }, async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid email or password' });

    const email = parsed.data.email.toLowerCase();
    const admin = await prisma.adminUser.findUnique({ where: { email } });
    const valid = admin ? await bcrypt.compare(parsed.data.password, admin.passwordHash) : false;
    if (!admin || !valid) return reply.code(401).send({ error: 'Invalid email or password' });

    const token = app.jwt.sign({ sub: admin.id, email: admin.email, role: 'admin' });
    return { token, tokenType: 'Bearer', expiresIn: 900, admin: { id: admin.id, email: admin.email } };
  });

  app.get('/me', { preHandler: app.authenticate }, async (request) => ({
    admin: { id: request.user.sub, email: request.user.email }
  }));
}
