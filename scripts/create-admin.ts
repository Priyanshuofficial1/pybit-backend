import bcrypt from 'bcryptjs';
import { env } from '../src/config/env.js';
import { prisma } from '../src/lib/prisma.js';

if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD in .env before creating the admin account.');
  process.exitCode = 1;
} else {
  try {
    const email = env.ADMIN_EMAIL.toLowerCase();
    const existing = await prisma.adminUser.findUnique({ where: { email } });
    if (existing) {
      console.error('An admin with this email already exists. No changes made.');
      process.exitCode = 1;
    } else {
      const passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, 12);
      await prisma.adminUser.create({ data: { email, passwordHash } });
      console.log(`Admin account created for ${email}. Remove ADMIN_PASSWORD from .env now.`);
    }
  } finally {
    await prisma.$disconnect();
  }
}
