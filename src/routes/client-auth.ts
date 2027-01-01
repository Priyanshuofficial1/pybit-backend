import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { sendVerificationEmail } from '../lib/email.js';
import { env } from '../config/env.js';

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(200),
  company: z.string().trim().max(120).optional()
});
const loginSchema = z.object({ email: z.string().trim().email().max(254), password: z.string().min(1).max(200) });
const tokenSchema = z.object({ token: z.string().min(32).max(200) });
const profileSchema = z.object({ name: z.string().trim().min(2).max(100), company: z.string().trim().max(120).nullable().optional(), phone: z.string().trim().max(30).nullable().optional() });
const passwordChangeSchema = z.object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(12).max(200) });
const projectRequestSchema = z.object({
  projectName: z.string().trim().min(2).max(160),
  service: z.enum(['web-development', 'app-development', 'software-development', 'cybersecurity', 'automation', 'graphic-design', 'other']),
  message: z.string().trim().max(5000).optional().default(''),
  phone: z.string().trim().min(7).max(30),
  budgetRange: z.string().trim().max(60).optional(),
  timeline: z.string().trim().max(80).optional()
});
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const cancellationSchema = z.object({ confirmation: z.literal('DELETE') });

export async function clientAuthRoutes(app: FastifyInstance) {
  const authenticateActiveClient = async (request: Parameters<typeof app.authenticate>[0], reply: Parameters<typeof app.authenticate>[1]) => {
    await app.authenticate(request, reply);
    if (reply.sent) return;
    if (request.user.role !== 'client') return reply.code(403).send({ error: 'Forbidden' });
    const activeClient = await prisma.client.findUnique({ where: { id: request.user.sub }, select: { archivedAt: true } });
    if (!activeClient || activeClient.archivedAt) return reply.code(401).send({ error: 'This client account is archived or unavailable. Contact Pibixo for assistance.' });
  };
  app.post('/projects/request', { preHandler: authenticateActiveClient, config: { rateLimit: { max: 5, timeWindow: '1 hour' } } }, async (request, reply) => {
    if (request.user.role !== 'client') return reply.code(403).send({ error: 'Forbidden' });
    const parsed = projectRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Add a project name, choose a service and check your contact details.' });
    const client = await prisma.client.findUnique({ where: { id: request.user.sub }, select: { id: true, name: true, email: true, company: true, phone: true } });
    if (!client) return reply.code(401).send({ error: 'Client account not found. Please sign in again.' });
    const enquiry = await prisma.enquiry.create({
      data: {
        name: client.name,
        email: client.email,
        company: client.company,
        phone: parsed.data.phone,
        budgetRange: parsed.data.budgetRange || null,
        timeline: parsed.data.timeline || null,
        service: parsed.data.service,
        message: `New project request: ${parsed.data.projectName}${parsed.data.message ? `\n\n${parsed.data.message}` : ''}`,
        clientId: client.id
      },
      select: { id: true, createdAt: true }
    });
    await prisma.client.update({ where: { id: client.id }, data: { phone: parsed.data.phone } });
    return reply.code(201).send({ message: 'Your project request has been sent to Pibixo. Our team will review it and get back to you.', enquiryId: enquiry.id, receivedAt: enquiry.createdAt });
  });
  app.post('/register', { config: { rateLimit: { max: 3, timeWindow: '1 hour' } } }, async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Enter a valid name, email and password (at least 12 characters).' });
    if (!env.RESEND_API_KEY) return reply.code(503).send({ error: 'Client registration is temporarily unavailable while email verification is configured.' });

    const email = parsed.data.email.toLowerCase();
    const existingClient = await prisma.client.findUnique({ where: { email }, include: { auth: true } });
    if (existingClient?.archivedAt) return reply.code(403).send({ error: 'This client record is archived. Please contact Pibixo for assistance.' });
    if (existingClient?.auth) return reply.code(409).send({ error: 'An account already exists for this email. Please sign in or contact support.' });

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const token = randomBytes(32).toString('base64url');
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    const client = existingClient ?? await prisma.client.create({ data: { name: parsed.data.name, email, company: parsed.data.company || null } });

    const auth = await prisma.clientAuth.create({ data: { clientId: client.id, passwordHash, verificationTokenHash: tokenHash, verificationExpiresAt: expiresAt } });
    try {
      await sendVerificationEmail(email, client.name, token);
    } catch (error) {
      request.log.error({ err: error }, 'Client verification email failed');
      await prisma.clientAuth.delete({ where: { id: auth.id } }).catch((cleanupError) => request.log.error({ err: cleanupError }, 'Could not clean up pending client registration'));
      if (!existingClient) await prisma.client.delete({ where: { id: client.id } }).catch((cleanupError) => request.log.error({ err: cleanupError }, 'Could not clean up pending CRM client'));
      return reply.code(503).send({ error: 'We could not send the verification email. Please try again shortly.' });
    }
    return reply.code(202).send({ message: 'Account created. Check your inbox for the verification link.' });
  });

  app.post('/verify', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const parsed = tokenSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid or expired verification link.' });
    const auth = await prisma.clientAuth.findUnique({ where: { verificationTokenHash: hashToken(parsed.data.token) }, include: { client: true } });
    if (!auth || !auth.verificationExpiresAt || auth.verificationExpiresAt < new Date()) return reply.code(400).send({ error: 'Invalid or expired verification link.' });
    await prisma.clientAuth.update({ where: { id: auth.id }, data: { verifiedAt: new Date(), verificationTokenHash: null, verificationExpiresAt: null } });
    return { message: 'Email verified. You can now sign in to your Pibixo account.' };
  });

  app.post('/login', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid email or password.' });
    const email = parsed.data.email.toLowerCase();
    const client = await prisma.client.findUnique({ where: { email }, include: { auth: true } });
    const valid = client?.auth && !client.archivedAt ? await bcrypt.compare(parsed.data.password, client.auth.passwordHash) : false;
    if (!client?.auth || !valid) return reply.code(401).send({ error: 'Invalid email or password.' });
    if (!client.auth.verifiedAt) return reply.code(403).send({ error: 'Please verify your email before signing in.' });
    const token = app.jwt.sign({ sub: client.id, email: client.email, role: 'client' });
    return { token, tokenType: 'Bearer', expiresIn: 900, client: { id: client.id, name: client.name, email: client.email } };
  });

  app.patch('/profile', { preHandler: authenticateActiveClient, config: { rateLimit: { max: 10, timeWindow: '1 hour' } } }, async (request, reply) => {
    if (request.user.role !== 'client') return reply.code(403).send({ error: 'Forbidden' });
    const parsed = profileSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Check your name, company and phone details.' });
    const client = await prisma.client.update({ where: { id: request.user.sub }, data: { name: parsed.data.name, company: parsed.data.company || null, phone: parsed.data.phone || null }, select: { id: true, name: true, email: true, company: true, phone: true, createdAt: true } }).catch(() => null);
    if (!client) return reply.code(404).send({ error: 'Client account not found.' });
    return { message: 'Your profile has been updated.', client };
  });

  app.put('/password', { preHandler: authenticateActiveClient, config: { rateLimit: { max: 5, timeWindow: '1 hour' } } }, async (request, reply) => {
    if (request.user.role !== 'client') return reply.code(403).send({ error: 'Forbidden' });
    const parsed = passwordChangeSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Your new password must be at least 12 characters.' });
    const auth = await prisma.clientAuth.findUnique({ where: { clientId: request.user.sub } });
    if (!auth || !(await bcrypt.compare(parsed.data.currentPassword, auth.passwordHash))) return reply.code(400).send({ error: 'Your current password is incorrect.' });
    await prisma.clientAuth.update({ where: { id: auth.id }, data: { passwordHash: await bcrypt.hash(parsed.data.newPassword, 12) } });
    return { message: 'Your password has been changed successfully.' };
  });

  app.get('/me', { preHandler: authenticateActiveClient }, async (request, reply) => {
    if (request.user.role !== 'client') return reply.code(403).send({ error: 'Forbidden' });
    const client = await prisma.client.findUnique({ where: { id: request.user.sub }, select: { id: true, name: true, email: true, company: true, phone: true, createdAt: true } });
    if (!client) return reply.code(404).send({ error: 'Client account not found.' });
    return { client };
  });

  app.get('/projects', { preHandler: authenticateActiveClient }, async (request, reply) => {
    if (request.user.role !== 'client') return reply.code(403).send({ error: 'Forbidden' });
    const projects = await prisma.project.findMany({
      where: { clientId: request.user.sub },
      select: { id: true, name: true, description: true, status: true, startDate: true, dueDate: true, createdAt: true, updatedAt: true, cancellationRequests: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, reason: true, status: true, adminNote: true, createdAt: true, updatedAt: true, reviewedAt: true } }, updates: { orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, title: true, message: true, createdAt: true } } },
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }]
    });
    return { projects };
  });

  app.post('/projects/:id/cancellation-request', { preHandler: authenticateActiveClient, config: { rateLimit: { max: 3, timeWindow: '1 hour' } } }, async (request, reply) => {
    const params = z.object({ id: z.string().min(1).max(64) }).safeParse(request.params);
    const body = cancellationSchema.safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: 'Type DELETE exactly to confirm this cancellation request.' });
    const project = await prisma.project.findFirst({ where: { id: params.data.id, clientId: request.user.sub }, select: { id: true, status: true } });
    if (!project) return reply.code(404).send({ error: 'Project not found in your account.' });
    if ([ 'COMPLETED', 'CANCELLED' ].includes(project.status)) return reply.code(409).send({ error: 'This project is already completed or cancelled.' });
    const pending = await prisma.projectCancellationRequest.findFirst({ where: { projectId: project.id, status: 'PENDING' }, select: { id: true } });
    if (pending) return reply.code(409).send({ error: 'A cancellation request is already awaiting Pibixo review.' });
    const cancellationRequest = await prisma.projectCancellationRequest.create({ data: { projectId: project.id, clientId: request.user.sub, reason: 'Client confirmed DELETE' } });
    return reply.code(201).send({ message: 'Your cancellation request has been sent to Pibixo for review. Your project remains active until a decision is made.', cancellationRequest });
  });

  app.get('/requests', { preHandler: authenticateActiveClient }, async (request, reply) => {
    if (request.user.role !== 'client') return reply.code(403).send({ error: 'Forbidden' });
    const requests = await prisma.enquiry.findMany({
      where: { clientId: request.user.sub },
      select: { id: true, service: true, message: true, status: true, createdAt: true, updatedAt: true },
      orderBy: [{ createdAt: 'desc' }]
    });
    return { requests: requests.map((item) => {
      const match = item.message.match(/^New project request: ([^\n]+)/);
      return { ...item, projectName: match?.[1] ?? 'Project request', details: item.message.replace(/^New project request: [^\n]+\n\n?/, '') };
    }) };
  });
}
