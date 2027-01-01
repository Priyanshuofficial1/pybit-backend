import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { contactSchema } from '../schemas/contact.js';
import { sendContactNotification } from '../lib/email.js';

export async function contactRoutes(app: FastifyInstance) {
  app.post('/contact', async (request, reply) => {
    const parsed = contactSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Invalid contact form submission',
        details: parsed.error.flatten().fieldErrors
      });
    }

    // Quietly accept honeypot submissions without storing them.
    if (parsed.data.website) return reply.code(202).send({ message: 'Enquiry received' });

    try {
      const enquiry = await prisma.enquiry.create({
        data: {
          name: parsed.data.name,
          email: parsed.data.email.toLowerCase(),
          company: parsed.data.company || null,
          phone: parsed.data.phone,
          budgetRange: parsed.data.budgetRange || null,
          timeline: parsed.data.timeline || null,
          service: parsed.data.service,
          message: parsed.data.message
        },
        select: { id: true, createdAt: true }
      });
      // Persist the enquiry first; email notification failures must not lose it.
      try {
        await sendContactNotification(parsed.data);
      } catch (notificationError) {
        request.log.error({ err: notificationError, enquiryId: enquiry.id }, 'Enquiry saved but email notification failed');
      }
      return reply.code(201).send({
        message: 'Thanks for contacting Pibixo. We have received your enquiry.',
        enquiryId: enquiry.id,
        receivedAt: enquiry.createdAt
      });
    } catch (error) {
      request.log.error({ err: error }, 'Failed to save contact enquiry');
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        return reply.code(503).send({ error: 'Enquiry service is temporarily unavailable' });
      }
      return reply.code(503).send({ error: 'Enquiry service is temporarily unavailable' });
    }
  });
}
