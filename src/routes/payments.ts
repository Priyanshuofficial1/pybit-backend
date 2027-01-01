import type { FastifyInstance } from 'fastify';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { InvoicePaymentKind, InvoicePaymentStatus, InvoiceStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { env } from '../config/env.js';

const invoiceInput = z.object({
  projectId: z.string().min(1).max(64),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(3000).optional(),
  totalAmount: z.number().finite().positive().max(9999999999.99),
  currency: z.enum(['INR', 'USD']).default('INR'),
  advanceAmount: z.number().finite().positive().optional(),
  developmentFee: z.number().finite().min(0).max(9999999999.99).optional(),
  domainCost: z.number().finite().min(0).max(9999999999.99).optional(),
  hostingCost: z.number().finite().min(0).max(9999999999.99).optional(),
  thirdPartyCost: z.number().finite().min(0).max(9999999999.99).optional(),
  maintenanceCost: z.number().finite().min(0).max(9999999999.99).optional(),
  dueDate: z.coerce.date().optional()
}).refine(v => v.advanceAmount === undefined || v.advanceAmount < v.totalAmount, { message: 'Advance must be less than the total amount.' }).refine(v => v.developmentFee === undefined || Math.abs(v.totalAmount - (v.developmentFee + (v.domainCost ?? 0) + (v.hostingCost ?? 0) + (v.thirdPartyCost ?? 0) + (v.maintenanceCost ?? 0))) < 0.005, { message: 'Invoice total must equal the itemised cost breakdown.' });
const checkoutInput = z.object({ kind: z.enum(['FULL', 'ADVANCE', 'BALANCE']) });
const verifyInput = z.object({ paymentRecordId: z.string().min(1), razorpayPaymentId: z.string().min(1), razorpaySignature: z.string().regex(/^[a-f0-9]{64}$/i) });
const toPaise = (amount: Prisma.Decimal | number) => Math.round(Number(amount) * 100);
const sameHex = (a: string, b: string) => { const x = Buffer.from(a, 'hex'); const y = Buffer.from(b, 'hex'); return x.length === y.length && timingSafeEqual(x, y); };

async function razorpayRequest(path: string, method: 'GET' | 'POST', body?: unknown) {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) throw new Error('Razorpay is not configured.');
  const auth = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const response = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: { Authorization: `Basic ${auth}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({})) as Record<string, any>;
  if (!response.ok) throw new Error(data.error?.description || 'Payment provider request failed.');
  return data;
}

async function invoiceSummary(invoiceId: string) {
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId }, include: { payments: { where: { status: InvoicePaymentStatus.PAID }, orderBy: { paidAt: 'asc' } } } });
  if (!invoice) return null;
  const paid = invoice.payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
  const outstanding = Math.max(0, Number(invoice.totalAmount) - paid);
  return { invoice, paid, outstanding };
}

export async function paymentRoutes(app: FastifyInstance) {
  // Admin-only invoice management.
  app.get('/admin/invoices', { preHandler: app.authenticate }, async (request, reply) => {
    if (request.user.role !== 'admin') return reply.code(403).send({ error: 'Forbidden' });
    const invoices = await prisma.invoice.findMany({ include: { client: { select: { id: true, name: true, email: true } }, project: { select: { id: true, name: true } }, payments: { orderBy: { createdAt: 'desc' } } }, orderBy: { createdAt: 'desc' } });
    return { invoices };
  });

  app.post('/admin/invoices', { preHandler: app.authenticate }, async (request, reply) => {
    if (request.user.role !== 'admin') return reply.code(403).send({ error: 'Forbidden' });
    const parsed = invoiceInput.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Enter a valid project, invoice title and amount.' });
    const project = await prisma.project.findUnique({ where: { id: parsed.data.projectId }, select: { id: true, clientId: true, budget: true } });
    if (!project) return reply.code(404).send({ error: 'Project not found.' });
    const invoiceNumber = `PYB-${new Date().getFullYear()}-${randomBytes(3).toString('hex').toUpperCase()}`;
    const invoice = await prisma.invoice.create({ data: {
      invoiceNumber, title: parsed.data.title, description: parsed.data.description,
      totalAmount: new Prisma.Decimal(parsed.data.totalAmount),
      currency: parsed.data.currency,
      advanceAmount: parsed.data.advanceAmount === undefined ? null : new Prisma.Decimal(parsed.data.advanceAmount),
      developmentFee: parsed.data.developmentFee === undefined ? null : new Prisma.Decimal(parsed.data.developmentFee),
      domainCost: parsed.data.domainCost === undefined ? null : new Prisma.Decimal(parsed.data.domainCost),
      hostingCost: parsed.data.hostingCost === undefined ? null : new Prisma.Decimal(parsed.data.hostingCost),
      thirdPartyCost: parsed.data.thirdPartyCost === undefined ? null : new Prisma.Decimal(parsed.data.thirdPartyCost),
      maintenanceCost: parsed.data.maintenanceCost === undefined ? null : new Prisma.Decimal(parsed.data.maintenanceCost),
      dueDate: parsed.data.dueDate, clientId: project.clientId, projectId: project.id, status: InvoiceStatus.ISSUED
    }, include: { client: { select: { id: true, name: true, email: true } }, project: { select: { id: true, name: true } } } });
    return reply.code(201).send({ invoice });
  });

  // Client invoices are always scoped to the authenticated client id.
  app.get('/client/invoices', { preHandler: app.authenticate }, async (request, reply) => {
    if (request.user.role !== 'client') return reply.code(403).send({ error: 'Forbidden' });
    const invoices = await prisma.invoice.findMany({ where: { clientId: request.user.sub, status: { not: InvoiceStatus.VOID } }, include: { project: { select: { id: true, name: true } }, payments: { orderBy: { createdAt: 'desc' } } }, orderBy: { createdAt: 'desc' } });
    return { invoices: invoices.map(invoice => {
      const paidPayments = invoice.payments.filter(p => p.status === InvoicePaymentStatus.PAID);
      const amountPaid = paidPayments.reduce((sum, p) => sum + Number(p.amount), 0);
      const balance = Math.max(0, Number(invoice.totalAmount) - amountPaid);
      const canPayAdvance = invoice.status === InvoiceStatus.ISSUED && amountPaid === 0 && invoice.advanceAmount !== null && Number(invoice.advanceAmount) > 0;
      return { ...invoice, amountPaid, balance, canPayAdvance, canPayFull: invoice.status === InvoiceStatus.ISSUED && balance > 0, paymentReady: invoice.currency === 'INR' && Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) };
    }) };
  });

  app.post('/client/invoices/:id/checkout', { preHandler: app.authenticate, config: { rateLimit: { max: 8, timeWindow: '1 minute' } } }, async (request, reply) => {
    if (request.user.role !== 'client') return reply.code(403).send({ error: 'Forbidden' });
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return reply.code(503).send({ error: 'Online payments are not enabled yet. Please contact Pibixo for payment details.' });
    const params = z.object({ id: z.string().min(1).max(64) }).safeParse(request.params);
    const body = checkoutInput.safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: 'Invalid checkout request.' });
    const summary = await invoiceSummary(params.data.id);
    if (!summary || summary.invoice.clientId !== request.user.sub) return reply.code(404).send({ error: 'Invoice not found.' });
    if (summary.invoice.status !== InvoiceStatus.ISSUED || summary.outstanding <= 0) return reply.code(409).send({ error: 'This invoice has no outstanding balance.' });
    if (summary.invoice.currency !== 'INR') return reply.code(400).send({ error: 'Online checkout is currently available only for INR invoices. Contact Pibixo for international payment instructions.' });
    await prisma.invoicePayment.updateMany({ where: { invoiceId: summary.invoice.id, status: InvoicePaymentStatus.CREATED, createdAt: { lt: new Date(Date.now() - 15 * 60 * 1000) } }, data: { status: InvoicePaymentStatus.FAILED } });
    const pending = await prisma.invoicePayment.count({ where: { invoiceId: summary.invoice.id, status: InvoicePaymentStatus.CREATED, createdAt: { gte: new Date(Date.now() - 15 * 60 * 1000) } } });
    if (pending > 0) return reply.code(409).send({ error: 'A payment attempt is already in progress for this invoice. Refresh the page before trying again.' });
    let amount = summary.outstanding;
    let kind: InvoicePaymentKind = InvoicePaymentKind.BALANCE;
    if (body.data.kind === 'FULL') {
      if (summary.paid > 0) return reply.code(409).send({ error: 'A partial payment already exists. Please pay the remaining balance.' });
      amount = Number(summary.invoice.totalAmount); kind = InvoicePaymentKind.FULL;
    } else if (body.data.kind === 'ADVANCE') {
      if (summary.paid > 0 || !summary.invoice.advanceAmount) return reply.code(409).send({ error: 'Advance payment is not available for this invoice.' });
      amount = Number(summary.invoice.advanceAmount); kind = InvoicePaymentKind.ADVANCE;
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > summary.outstanding) return reply.code(400).send({ error: 'Invalid payment amount.' });
    const record = await prisma.invoicePayment.create({ data: { invoiceId: summary.invoice.id, amount: new Prisma.Decimal(amount), kind } });
    try {
      const order = await razorpayRequest('/orders', 'POST', { amount: toPaise(amount), currency: 'INR', receipt: `pibixo_${record.id}`.slice(0, 40), notes: { invoiceNumber: summary.invoice.invoiceNumber, invoicePaymentId: record.id } });
      await prisma.invoicePayment.update({ where: { id: record.id }, data: { razorpayOrderId: order.id } });
      return { keyId: env.RAZORPAY_KEY_ID, orderId: order.id, amount: order.amount, currency: order.currency, paymentRecordId: record.id, invoice: { invoiceNumber: summary.invoice.invoiceNumber, title: summary.invoice.title } };
    } catch (error) {
      await prisma.invoicePayment.update({ where: { id: record.id }, data: { status: InvoicePaymentStatus.FAILED } });
      request.log.error({ err: error }, 'Could not create Razorpay order');
      return reply.code(502).send({ error: 'Could not start checkout. Please try again.' });
    }
  });

  app.post('/client/payments/verify', { preHandler: app.authenticate, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    if (request.user.role !== 'client') return reply.code(403).send({ error: 'Forbidden' });
    if (!env.RAZORPAY_KEY_SECRET) return reply.code(503).send({ error: 'Payments are not configured.' });
    const parsed = verifyInput.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid payment confirmation.' });
    const record = await prisma.invoicePayment.findFirst({ where: { id: parsed.data.paymentRecordId, invoice: { clientId: request.user.sub } }, include: { invoice: true } });
    if (!record?.razorpayOrderId) return reply.code(404).send({ error: 'Payment attempt not found.' });
    const expected = createHmac('sha256', env.RAZORPAY_KEY_SECRET).update(`${record.razorpayOrderId}|${parsed.data.razorpayPaymentId}`).digest('hex');
    if (!sameHex(expected, parsed.data.razorpaySignature)) return reply.code(400).send({ error: 'Payment signature could not be verified.' });
    if (record.status !== InvoicePaymentStatus.PAID) {
      const payment = await razorpayRequest(`/payments/${encodeURIComponent(parsed.data.razorpayPaymentId)}`, 'GET');
      if (payment.order_id !== record.razorpayOrderId || payment.status !== 'captured' || Number(payment.amount) !== toPaise(record.amount) || payment.currency !== 'INR') {
        return reply.code(409).send({ error: 'Payment has not been captured yet. If money was deducted, contact Pibixo before retrying.' });
      }
      await prisma.$transaction(async tx => {
        // Serialize settlement for this invoice so two concurrent callbacks cannot overpay it.
        await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${record.invoiceId} FOR UPDATE`;
        const alreadyPaid = await tx.invoicePayment.aggregate({ where: { invoiceId: record.invoiceId, status: InvoicePaymentStatus.PAID }, _sum: { amount: true } });
        if (Number(alreadyPaid._sum.amount ?? 0) + Number(record.amount) > Number(record.invoice.totalAmount)) {
          throw new Error('Invoice balance was already settled by another payment.');
        }
        await tx.invoicePayment.update({ where: { id: record.id }, data: { status: InvoicePaymentStatus.PAID, razorpayPaymentId: parsed.data.razorpayPaymentId, paidAt: new Date() } });
        const paid = await tx.invoicePayment.aggregate({ where: { invoiceId: record.invoiceId, status: InvoicePaymentStatus.PAID }, _sum: { amount: true } });
        if (Number(paid._sum.amount ?? 0) >= Number(record.invoice.totalAmount)) {
          await tx.invoice.update({ where: { id: record.invoiceId }, data: { status: InvoiceStatus.PAID } });
        }
      });
    }
    return { success: true, message: 'Payment verified successfully.', invoiceNumber: record.invoice.invoiceNumber };
  });
}
