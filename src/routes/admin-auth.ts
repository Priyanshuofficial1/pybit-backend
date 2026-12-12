import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';

const passwordChangeSchema = z.object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(12).max(200) });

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

  app.put('/password', { preHandler: app.authenticate, config: { rateLimit: { max: 5, timeWindow: '1 hour' } } }, async (request, reply) => {
    const parsed = passwordChangeSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'New password must be at least 12 characters.' });
    const admin = await prisma.adminUser.findUnique({ where: { id: request.user.sub } });
    if (!admin) return reply.code(401).send({ error: 'Admin account not found.' });
    const valid = await bcrypt.compare(parsed.data.currentPassword, admin.passwordHash);
    if (!valid) return reply.code(400).send({ error: 'Current password is incorrect.' });
    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
    await prisma.adminUser.update({ where: { id: admin.id }, data: { passwordHash } });
    return { success: true };
  });
}
