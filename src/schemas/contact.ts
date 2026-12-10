import { z } from 'zod';

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254),
  company: z.string().trim().max(120).optional(),
  service: z.enum([
    'web-development', 'app-development', 'software-development',
    'cybersecurity', 'automation', 'graphic-design', 'other'
  ]),
  message: z.string().trim().min(10).max(5000),
  // Honeypot: real users should leave this empty.
  website: z.string().max(500).optional()
});

export type ContactInput = z.infer<typeof contactSchema>;
