import { env } from '../config/env.js';

export async function sendVerificationEmail(to: string, name: string, token: string) {
  if (!env.RESEND_API_KEY) throw new Error('Email delivery is not configured');
  const verifyUrl = `${env.APP_URL.replace(/\/$/, '')}/client-portal.html?token=${encodeURIComponent(token)}`;
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: env.RESEND_FROM_EMAIL,
      to: [to],
      subject: 'Verify your Pibixo client account',
      html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#171323"><h1>Welcome to Pibixo, ${escapeHtml(name)}</h1><p>Confirm your email address to activate your Pibixo client account.</p><p><a href="${verifyUrl}" style="display:inline-block;padding:13px 20px;background:#7656d8;color:#fff;text-decoration:none;border-radius:9px">Verify email address</a></p><p>This link expires in 30 minutes. If you did not create this account, you can ignore this email.</p></div>`
    })
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => 'Unknown email provider error');
    throw new Error(`Email provider rejected the message (${response.status}): ${detail.slice(0, 300)}`);
  }
}

export async function sendContactNotification(input: { name: string; email: string; company?: string | null; phone: string; budgetRange?: string; timeline?: string; service: string; message: string }) {
  if (!env.RESEND_API_KEY || !env.CONTACT_NOTIFICATION_EMAIL) return;
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: env.RESEND_FROM_EMAIL,
      to: [env.CONTACT_NOTIFICATION_EMAIL],
      reply_to: input.email,
      subject: `New Pibixo enquiry — ${input.service}`,
      html: `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;color:#171323"><h1>New project enquiry</h1><p><b>Name:</b> ${escapeHtml(input.name)}</p><p><b>Email:</b> ${escapeHtml(input.email)}</p><p><b>Company:</b> ${escapeHtml(input.company || 'Not provided')}</p><p><b>Phone:</b> ${escapeHtml(input.phone)}</p><p><b>Budget:</b> ${escapeHtml(input.budgetRange || 'Not specified')}</p><p><b>Timeline:</b> ${escapeHtml(input.timeline || 'Not specified')}</p><p><b>Service:</b> ${escapeHtml(input.service)}</p><h2>Project details</h2><p style="white-space:pre-wrap">${escapeHtml(input.message)}</p></div>`
    })
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => 'Unknown email provider error');
    throw new Error(`Email provider rejected the notification (${response.status}): ${detail.slice(0, 300)}`);
  }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

export async function sendProjectActivatedEmail(input: { to: string; name: string; projectName: string }): Promise<boolean> {
  if (!env.RESEND_API_KEY) return false;
  const portalUrl = `${env.APP_URL.replace(/\/$/, '')}/client-portal.html`;
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.RESEND_FROM_EMAIL,
      to: [input.to],
      subject: `Your Pibixo project is now active — ${input.projectName}`,
      html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#171323"><h1>Your project is moving forward.</h1><p>Hello ${escapeHtml(input.name)},</p><p>We've confirmed your engagement and activated <b>${escapeHtml(input.projectName)}</b> in your Pibixo workspace.</p><p>You can sign in to view the project status and future updates.</p><p><a href="${portalUrl}">Open your Pibixo client portal</a></p><p>— Pibixo</p></div>`
    })
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => 'Unknown email provider error');
    throw new Error(`Email provider rejected the project update (${response.status}): ${detail.slice(0, 300)}`);
  }
  return true;
}
