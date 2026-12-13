import type { FastifyInstance } from 'fastify';
import { EnquiryStatus, ProjectStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { sendProjectActivatedEmail } from '../lib/email.js';

const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});
const idParams = z.object({ id: z.string().min(1).max(64) });
const enquiryUpdate = z.object({ status: z.enum([EnquiryStatus.NEW, EnquiryStatus.CONTACTED, EnquiryStatus.QUALIFIED, EnquiryStatus.CLOSED, EnquiryStatus.SPAM]) });
const clientInput = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254),
  company: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  notes: z.string().trim().max(5000).nullable().optional()
});
const projectInput = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(5000).nullable().optional(),
  status: z.nativeEnum(ProjectStatus).optional(),
  budget: z.coerce.number().finite().min(0).max(9999999999.99).nullable().optional(),
  startDate: z.coerce.date().nullable().optional(),
  dueDate: z.coerce.date().nullable().optional(),
  clientId: z.string().min(1).max(64)
});

function pageMeta(total: number, page: number, limit: number) {
  return { page, limit, total, pages: Math.ceil(total / limit) };
}

export async function adminRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (request, reply) => {
    await app.authenticate(request, reply);
    if (reply.sent) return;
    if (request.user.role !== 'admin') return reply.code(403).send({ error: 'Forbidden' });
  });

  app.get('/overview', async () => {
    const [totalEnquiries, newEnquiries, openEnquiries, totalClients, totalProjects, activeProjects, recentEnquiries] = await Promise.all([
      prisma.enquiry.count(),
      prisma.enquiry.count({ where: { status: EnquiryStatus.NEW } }),
      prisma.enquiry.count({ where: { status: { in: [EnquiryStatus.NEW, EnquiryStatus.CONTACTED, EnquiryStatus.QUALIFIED] } } }),
      prisma.client.count({ where: { archivedAt: null } }),
      prisma.project.count(),
      prisma.project.count({ where: { status: { in: [ProjectStatus.PLANNING, ProjectStatus.IN_PROGRESS, ProjectStatus.REVIEW] } } }),
      prisma.enquiry.findMany({ orderBy: { createdAt: 'desc' }, take: 5, select: { id: true, name: true, email: true, service: true, status: true, createdAt: true } })
    ]);
    return { stats: { totalEnquiries, newEnquiries, openEnquiries, totalClients, totalProjects, activeProjects }, recentEnquiries };
  });

  app.get('/enquiries', async (request, reply) => {
    const query = pagination.extend({ status: z.nativeEnum(EnquiryStatus).optional() }).safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'Invalid query parameters' });
    const { page, limit, status } = query.data;
    const where = status ? { status } : {};
    const [items, total] = await Promise.all([
      prisma.enquiry.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      prisma.enquiry.count({ where })
    ]);
    return { items, pagination: pageMeta(total, page, limit) };
  });

  app.post('/enquiries/:id/activate', async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: 'Invalid enquiry ID' });
    const body = z.object({ projectName: z.string().trim().min(2).max(160).optional(), budget: z.coerce.number().finite().min(0).max(9999999999.99).nullable().optional(), dueDate: z.coerce.date().nullable().optional() }).safeParse(request.body ?? {});
    if (!body.success) return reply.code(400).send({ error: 'Invalid project activation details' });
    const enquiry = await prisma.enquiry.findUnique({ where: { id: params.data.id } });
    if (!enquiry) return reply.code(404).send({ error: 'Enquiry not found' });
    if (enquiry.status !== EnquiryStatus.QUALIFIED) return reply.code(409).send({ error: 'Approve this request first by setting its status to Qualified.' });
    const nameMatch = enquiry.message.match(/^New project request: ([^\n]+)/);
    const projectName = body.data.projectName ?? nameMatch?.[1] ?? `${enquiry.service} project`;
    const details = enquiry.message.replace(/^New project request: [^\n]+\n\n?/, '');
    try {
      const result = await prisma.$transaction(async (tx) => {
        const claim = await tx.enquiry.updateMany({ where: { id: enquiry.id, status: EnquiryStatus.QUALIFIED }, data: { status: EnquiryStatus.CONVERTED } });
        if (claim.count !== 1) throw new Error('ENQUIRY_ALREADY_CONVERTED');
        let client = enquiry.clientId ? await tx.client.findUnique({ where: { id: enquiry.clientId } }) : null;
        if (!client) client = await tx.client.upsert({ where: { email: enquiry.email.toLowerCase() }, update: { name: enquiry.name, company: enquiry.company, phone: enquiry.phone, archivedAt: null }, create: { name: enquiry.name, email: enquiry.email.toLowerCase(), company: enquiry.company, phone: enquiry.phone } });
        else if (client.archivedAt) client = await tx.client.update({ where: { id: client.id }, data: { archivedAt: null } });
        const project = await tx.project.create({
          data: { name: projectName, description: details, status: ProjectStatus.PLANNING, clientId: client.id, ...(body.data.budget !== undefined && body.data.budget !== null ? { budget: new Prisma.Decimal(body.data.budget) } : {}), ...(body.data.dueDate ? { dueDate: body.data.dueDate } : {}) },
          include: { client: { select: { id: true, name: true, email: true } }, cancellationRequests: { orderBy: { createdAt: 'desc' }, take: 1 } }
        });
        await tx.enquiry.update({ where: { id: enquiry.id }, data: { clientId: client.id } });
        return { project, client };
      });
      let emailNotification: 'sent' | 'not_configured' | 'failed' = 'not_configured';
      try { emailNotification = await sendProjectActivatedEmail({ to: result.client.email, name: result.client.name, projectName: result.project.name }) ? 'sent' : 'not_configured'; }
      catch (emailError) { emailNotification = 'failed'; request.log.error({ err: emailError, enquiryId: enquiry.id }, 'Project activated but client notification email failed'); }
      return reply.code(201).send({ message: 'Project activated and linked to the client workspace.', emailNotification, project: result.project, client: { id: result.client.id, name: result.client.name, email: result.client.email } });
    } catch (error) {
      if (error instanceof Error && error.message === 'ENQUIRY_ALREADY_CONVERTED') return reply.code(409).send({ error: 'This request has already been activated.' });
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return reply.code(409).send({ error: 'This request may already have been converted into a project.' });
      throw error;
    }
  });

  app.patch('/enquiries/:id', async (request, reply) => {
    const params = idParams.safeParse(request.params);
    const body = enquiryUpdate.safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: 'Invalid enquiry update' });
    try {
      return await prisma.enquiry.update({ where: { id: params.data.id }, data: body.data });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') return reply.code(404).send({ error: 'Enquiry not found' });
      throw error;
    }
  });

  app.delete('/enquiries/:id', async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: 'Invalid enquiry ID' });
    try {
      const result = await prisma.enquiry.deleteMany({ where: { id: params.data.id } });
      if (result.count === 0) return reply.code(404).send({ error: 'Enquiry not found or already deleted' });
      request.log.info({ enquiryId: params.data.id }, 'Enquiry permanently deleted by admin');
      return reply.code(200).send({ success: true, deletedId: params.data.id });
    } catch (error) {
      request.log.error({ err: error, enquiryId: params.data.id }, 'Failed to delete enquiry');
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') return reply.code(409).send({ error: 'This enquiry is linked to another record and cannot be deleted yet.' });
      throw error;
    }
  });

  app.get('/history', async () => {
    const [projects, closedEnquiries] = await Promise.all([
      prisma.project.findMany({
        where: { status: { in: [ProjectStatus.COMPLETED, ProjectStatus.CANCELLED] } },
        orderBy: { updatedAt: 'desc' },
        include: {
          invoices: { orderBy: { createdAt: 'desc' }, include: { payments: { orderBy: { createdAt: 'desc' } } } },
          client: { select: { id: true, name: true, email: true, company: true, phone: true, enquiries: { where: { status: EnquiryStatus.CLOSED }, orderBy: { createdAt: 'desc' } } } }
        }
      }),
      prisma.enquiry.findMany({ where: { status: EnquiryStatus.CLOSED }, orderBy: { updatedAt: 'desc' }, take: 200 })
    ]);
    return { projects, closedEnquiries };
  });

  app.get('/clients', async (request, reply) => {
    const query = pagination.extend({ archived: z.enum(['true', 'false']).default('false').transform(value => value === 'true') }).safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'Invalid query parameters' });
    const { page, limit, archived } = query.data;
    const where = archived ? { archivedAt: { not: null } } : { archivedAt: null };
    const [items, total] = await Promise.all([
      prisma.client.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit, include: { _count: { select: { projects: true } } } }),
      prisma.client.count({ where })
    ]);
    return { items, pagination: pageMeta(total, page, limit) };
  });

  app.post('/clients', async (request, reply) => {
    const body = clientInput.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid client details', details: body.error.flatten().fieldErrors });
    try {
      const client = await prisma.client.create({ data: { ...body.data, email: body.data.email.toLowerCase() } });
      return reply.code(201).send(client);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return reply.code(409).send({ error: 'A client with this email already exists' });
      throw error;
    }
  });

  app.get('/clients/:id', async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: 'Invalid client ID' });
    const client = await prisma.client.findUnique({ where: { id: params.data.id }, include: { projects: { orderBy: { createdAt: 'desc' } } } });
    if (!client) return reply.code(404).send({ error: 'Client not found' });
    return client;
  });

  app.patch('/clients/:id', async (request, reply) => {
    const params = idParams.safeParse(request.params);
    const body = clientInput.partial().safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: 'Invalid client update' });
    try {
      return await prisma.client.update({ where: { id: params.data.id }, data: { ...body.data, ...(body.data.email ? { email: body.data.email.toLowerCase() } : {}) } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') return reply.code(404).send({ error: 'Client not found' });
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return reply.code(409).send({ error: 'A client with this email already exists' });
      throw error;
    }
  });

  app.delete('/clients/:id', async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: 'Invalid client ID' });
    try {
      await prisma.client.update({ where: { id: params.data.id }, data: { archivedAt: new Date() } });
      return reply.code(204).send();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') return reply.code(404).send({ error: 'Client not found' });
      throw error;
    }
  });

  app.post('/clients/:id/restore', async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: 'Invalid client ID' });
    try {
      return await prisma.client.update({ where: { id: params.data.id }, data: { archivedAt: null } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') return reply.code(404).send({ error: 'Client not found' });
      throw error;
    }
  });

  app.get('/projects', async (request, reply) => {
    const query = pagination.extend({ status: z.nativeEnum(ProjectStatus).optional(), clientId: z.string().optional() }).safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'Invalid query parameters' });
    const { page, limit, status, clientId } = query.data;
    const where: Prisma.ProjectWhereInput = { ...(status ? { status } : {}), ...(clientId ? { clientId } : {}) };
    const [items, total] = await Promise.all([
      prisma.project.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit, include: { client: { select: { id: true, name: true, email: true, company: true } }, cancellationRequests: { orderBy: { createdAt: 'desc' }, take: 1 } } }),
      prisma.project.count({ where })
    ]);
    return { items, pagination: pageMeta(total, page, limit) };
  });

  app.post('/projects', async (request, reply) => {
    const body = projectInput.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid project details', details: body.error.flatten().fieldErrors });
    const { budget, ...data } = body.data;
    try {
      const project = await prisma.project.create({ data: { ...data, ...(budget !== undefined ? { budget: budget === null ? null : new Prisma.Decimal(budget) } : {}) }, include: { client: { select: { id: true, name: true, email: true } }, cancellationRequests: { orderBy: { createdAt: 'desc' }, take: 1 } } });
      return reply.code(201).send(project);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') return reply.code(400).send({ error: 'Client does not exist' });
      throw error;
    }
  });

  app.get('/projects/:id', async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: 'Invalid project ID' });
    const project = await prisma.project.findUnique({ where: { id: params.data.id }, include: { client: true } });
    if (!project) return reply.code(404).send({ error: 'Project not found' });
    return project;
  });

  app.patch('/projects/:id', async (request, reply) => {
    const params = idParams.safeParse(request.params);
    const body = projectInput.partial().safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: 'Invalid project update' });
    const { budget, ...data } = body.data;
    try {
      return await prisma.project.update({ where: { id: params.data.id }, data: { ...data, ...(budget !== undefined ? { budget: budget === null ? null : new Prisma.Decimal(budget) } : {}) }, include: { client: { select: { id: true, name: true, email: true } }, cancellationRequests: { orderBy: { createdAt: 'desc' }, take: 1 } } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') return reply.code(404).send({ error: 'Project not found' });
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') return reply.code(400).send({ error: 'Client does not exist' });
      throw error;
    }
  });

  app.get('/projects/:id/updates', async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: 'Invalid project ID' });
    const project = await prisma.project.findUnique({ where: { id: params.data.id }, select: { id: true } });
    if (!project) return reply.code(404).send({ error: 'Project not found' });
    const updates = await prisma.projectUpdate.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' } });
    return { updates };
  });

  app.post('/projects/:id/updates', async (request, reply) => {
    const params = idParams.safeParse(request.params);
    const body = z.object({ title: z.string().trim().min(3).max(120), message: z.string().trim().min(5).max(4000) }).safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: 'Enter an update title and message.' });
    const project = await prisma.project.findUnique({ where: { id: params.data.id }, select: { id: true } });
    if (!project) return reply.code(404).send({ error: 'Project not found' });
    const update = await prisma.projectUpdate.create({ data: { projectId: project.id, title: body.data.title, message: body.data.message } });
    return reply.code(201).send({ message: 'Project update published to the client dashboard.', update });
  });

  app.patch('/cancellation-requests/:id', async (request, reply) => {
    const params = idParams.safeParse(request.params);
    const body = z.object({ status: z.enum(['APPROVED', 'REJECTED']), adminNote: z.string().trim().max(2000).optional() }).safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: 'Invalid cancellation decision.' });
    const result = await prisma.$transaction(async tx => {
      const item = await tx.projectCancellationRequest.findUnique({ where: { id: params.data.id }, include: { project: { select: { id: true, status: true } } } });
      if (!item) return null;
      if (item.status !== 'PENDING') throw new Error('CANCELLATION_ALREADY_REVIEWED');
      const updated = await tx.projectCancellationRequest.update({ where: { id: item.id }, data: { status: body.data.status, adminNote: body.data.adminNote || null, reviewedAt: new Date() } });
      if (body.data.status === 'APPROVED') await tx.project.update({ where: { id: item.projectId }, data: { status: ProjectStatus.CANCELLED } });
      return updated;
    }).catch(error => { if (error instanceof Error && error.message === 'CANCELLATION_ALREADY_REVIEWED') return 'REVIEWED'; throw error; });
    if (!result) return reply.code(404).send({ error: 'Cancellation request not found.' });
    if (result === 'REVIEWED') return reply.code(409).send({ error: 'This cancellation request has already been reviewed.' });
    return { message: body.data.status === 'APPROVED' ? 'Cancellation approved. Project moved to history.' : 'Cancellation declined. Project remains active.', cancellationRequest: result };
  });

  app.delete('/projects/:id', async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: 'Invalid project ID' });
    try {
      const project = await prisma.project.findUnique({ where: { id: params.data.id }, select: { id: true, invoices: { select: { id: true }, take: 1 } } });
      if (!project) return reply.code(404).send({ error: 'Project not found' });
      if (project.invoices.length) return reply.code(409).send({ error: 'This project has billing records. To preserve invoices and payments, mark it Cancelled from Edit instead of permanently deleting it.' });
      await prisma.project.delete({ where: { id: params.data.id } });
      request.log.info({ projectId: params.data.id }, 'Project permanently deleted by admin');
      return reply.code(200).send({ success: true, deletedId: params.data.id });
    } catch (error) {
      request.log.error({ err: error, projectId: params.data.id }, 'Failed to delete project');
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') return reply.code(404).send({ error: 'Project not found' });
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') return reply.code(409).send({ error: 'This project is linked to billing records and cannot be permanently deleted.' });
      throw error;
    }
  });
}
