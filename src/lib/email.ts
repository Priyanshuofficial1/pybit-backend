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
      subject: 'Verify your Pybit client account',
      html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#171323"><h1>Welcome to Pybit, ${escapeHtml(name)}</h1><p>Confirm your email address to activate your Pybit client account.</p><p><a href="${verifyUrl}" style="display:inline-block;padding:13px 20px;background:#7656d8;color:#fff;text-decoration:none;border-radius:9px">Verify email address</a></p><p>This link expires in 30 minutes. If you did not create this account, you can ignore this email.</p></div>`
    })
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => 'Unknown email provider error');
    throw new Error(`Email provider rejected the message (${response.status}): ${detail.slice(0, 300)}`);
  }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}
