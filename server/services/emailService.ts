import nodemailer from 'nodemailer';

export type EmailProviderType = 'resend' | 'brevo' | 'smtp' | 'none';

export interface EmailConfigStatus {
  configured: boolean;
  provider: EmailProviderType;
  from: string;
  fromName: string;
}

export function getEmailConfigStatus(): EmailConfigStatus {
  const preferred = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  const brevoKey = (process.env.BREVO_API_KEY || '').trim();
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();

  const fromName = (process.env.EMAIL_FROM_NAME || 'Aurex Trading').trim();
  const from = (
    process.env.EMAIL_FROM ||
    process.env.SMTP_FROM ||
    smtpUser ||
    'no-reply@aurex-exchange.local'
  ).trim();

  if (preferred === 'brevo' && brevoKey && process.env.EMAIL_FROM) {
    return { configured: true, provider: 'brevo', from, fromName };
  }
  if (brevoKey && process.env.EMAIL_FROM) {
    return { configured: true, provider: 'brevo', from, fromName };
  }
  if (resendKey) {
    return { configured: true, provider: 'resend', from, fromName };
  }
  if (smtpHost && smtpUser && smtpPass) {
    return { configured: true, provider: 'smtp', from, fromName };
  }
  return { configured: false, provider: 'none', from, fromName };
}

function buildVerificationEmailContent(params: {
  code: string;
  purpose: 'register' | 'verify_email' | 'reset_password';
}) {
  const isReset = params.purpose === 'reset_password';
  const subject = isReset
    ? 'Reset your Aurex Trading password'
    : 'Verify your Aurex Trading account';

  const heading = isReset ? 'Password Reset Verification' : 'Welcome to Aurex Trading!';
  const intro = isReset
    ? 'Your password reset verification code is:'
    : 'Your email verification code is:';

  const text = [
    heading,
    '',
    intro,
    '',
    params.code,
    '',
    'This code expires in 10 minutes.',
    '',
    'If you did not request this registration, please ignore this email.',
    '',
    'Aurex Trading Support',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 520px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
      <div style="background: #080808; padding: 20px 24px; color: #ffffff;">
        <div style="font-size: 18px; font-weight: 700; letter-spacing: 0.4px;">Aurex Trading</div>
        <div style="font-size: 12px; color: #FFD500; margin-top: 4px;">${heading}</div>
      </div>
      <div style="padding: 24px; color: #111827; font-size: 15px; line-height: 1.6;">
        <p style="margin: 0 0 12px; font-weight: 600;">${heading}</p>
        <p style="margin: 0 0 12px;">${intro}</p>
        <div style="margin: 18px 0; padding: 16px; background: #F5F6F8; border-radius: 10px; text-align: center; font-size: 30px; font-weight: 700; letter-spacing: 6px; color: #080808;">
          ${params.code}
        </div>
        <p style="margin: 0 0 12px; font-size: 13px; color: #4b5563;">
          This code expires in <strong>10 minutes</strong>.
        </p>
        <p style="margin: 0 0 16px; font-size: 13px; color: #6b7280;">
          If you did not request this registration, please ignore this email.
        </p>
        <div style="font-size: 13px; font-weight: 600; color: #111827;">Aurex Trading Support</div>
      </div>
    </div>
  `;

  return { subject, text, html };
}

export async function sendVerificationEmail(params: {
  to: string;
  code: string;
  purpose: 'register' | 'verify_email' | 'reset_password';
}): Promise<{ provider: EmailProviderType }> {
  const status = getEmailConfigStatus();
  if (!status.configured) {
    throw new Error('Email verification API is not configured.');
  }

  const { subject, text, html } = buildVerificationEmailContent(params);

  // 1. Resend HTTPS API (Port 443 — Railway compatible)
  if (status.provider === 'resend') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: status.from,
        to: [params.to],
        subject,
        text,
        html,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Resend API error (${res.status}): ${errBody.slice(0, 200)}`);
    }
    return { provider: 'resend' };
  }

  // 2. Brevo HTTPS API (Port 443 — Railway compatible)
  if (status.provider === 'brevo') {
    const senderEmail = status.from.includes('<')
      ? status.from.match(/<([^>]+)>/)?.[1] || status.from
      : status.from;
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY!.trim(),
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: status.fromName, email: senderEmail },
        to: [{ email: params.to }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Brevo API error (${res.status}): ${errBody.slice(0, 200)}`);
    }
    return { provider: 'brevo' };
  }

  // 3. Optional SMTP fallback (non-Railway or dedicated SMTP hosts)
  const port = Number(process.env.SMTP_PORT || 587);
  const secureEnv = (process.env.SMTP_SECURE || '').trim().toLowerCase();
  const secure = secureEnv ? secureEnv === 'true' : port === 465;

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST!.trim(),
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER!.trim(),
      pass: process.env.SMTP_PASS!.trim(),
    },
  });

  await transporter.sendMail({
    from: status.from,
    to: params.to,
    subject,
    text,
    html,
  });
  return { provider: 'smtp' };
}
