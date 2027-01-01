import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().default('0.0.0.0'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  DATABASE_URL: z.string().optional(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters').optional(),
  ADMIN_EMAIL: z.preprocess((value) => value === '' ? undefined : value, z.string().email().optional()),
  ADMIN_PASSWORD: z.string().min(12).optional(),
  RESEND_API_KEY: z.string().optional(),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RESEND_FROM_EMAIL: z.string().default('Pibixo <onboarding@resend.dev>'),
  APP_URL: z.string().url().default('http://localhost:4174'),
  CONTACT_NOTIFICATION_EMAIL: z.preprocess((value) => value === '' ? undefined : value, z.string().email().optional())
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

if (parsed.success && parsed.data.NODE_ENV !== 'test' && !parsed.data.JWT_SECRET) {
  console.error('JWT_SECRET is required and must contain at least 32 characters.');
  process.exit(1);
}

export const env = parsed.data;
