import nodemailer from 'nodemailer';

export interface SmtpConfigStatus {
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  from: string;
}

export function getSmtpConfigStatus(): SmtpConfigStatus {
  const host = (process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const secureEnv = (process.env.SMTP_SECURE || '').trim().toLowerCase();
  const secure = secureEnv ? secureEnv === 'true' : port === 465;
  const from = (process.env.SMTP_FROM || user || 'no-reply@aurex-exchange.local').trim();

  return {
    configured: Boolean(host && user && pass),
    host,
    port,
    secure,
    from,
  };
}

export async function sendVerificationEmail(params: {
  to: string;
  code: string;
  purpose: 'register' | 'verify_email' | 'reset_password';
}): Promise<void> {
  const status = getSmtpConfigStatus();
  if (!status.configured) {
    throw new Error('SMTP service is not configured.');
  }

  const transporter = nodemailer.createTransport({
    host: status.host,
    port: status.port,
    secure: status.secure,
    auth: {
      user: process.env.SMTP_USER!.trim(),
      pass: process.env.SMTP_PASS!.trim(),
    },
  });

  const purposeLabelEn =
    params.purpose === 'reset_password'
      ? 'Password Reset Verification'
      : 'Account Registration Verification';

  const subject = `Aurex Exchange — ${purposeLabelEn} Code`;

  const text = [
    `Aurex Exchange — ${purposeLabelEn}`,
    '',
    `Your 6-digit verification code is: ${params.code}`,
    'This code expires in 5 minutes.',
    '',
    'Security Notice: Never share this code with anyone. Aurex Exchange staff will never ask for your verification code or password.',
    '',
    '---',
    `Aurex Exchange 验证码：${params.code}（5 分钟内有效，请勿泄露给任何人）`,
    `Aurex Exchange លេខកូដផ្ទៀងផ្ទាត់៖ ${params.code} (ផុតកំណត់ក្នុងរយៈពេល ៥ នាទី — សូមកុំចែករំលែកលេខកូដនេះ)`,
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
      <div style="background: #080808; padding: 20px 24px; color: #ffffff;">
        <div style="font-size: 18px; font-weight: 700; letter-spacing: 0.4px;">Aurex Exchange</div>
        <div style="font-size: 12px; color: #FFD500; margin-top: 4px;">${purposeLabelEn}</div>
      </div>
      <div style="padding: 24px; color: #111827; font-size: 14px; line-height: 1.6;">
        <p style="margin: 0 0 12px;">Use the verification code below to complete your request on <strong>Aurex Exchange</strong>:</p>
        <div style="margin: 18px 0; padding: 16px; background: #F5F6F8; border-radius: 10px; text-align: center; font-size: 28px; font-weight: 700; letter-spacing: 6px; color: #080808;">
          ${params.code}
        </div>
        <p style="margin: 0 0 12px; font-size: 13px; color: #4b5563;">
          This code will expire in <strong>5 minutes</strong>.
        </p>
        <div style="margin-top: 16px; padding: 12px 14px; background: #FEF2F2; border: 1px solid #FECACA; border-radius: 8px; font-size: 12px; color: #991B1B;">
          <strong>Security Notice:</strong> Do not share this code with anyone. Aurex Exchange representatives will never ask for your verification code or password.
        </div>
        <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
        <p style="margin: 0 0 6px; font-size: 12px; color: #4b5563;">
          <strong>简体中文：</strong>您的 Aurex Exchange 验证码为 <strong>${params.code}</strong>，5 分钟内有效。请勿向任何人透露此验证码。
        </p>
        <p style="margin: 0; font-size: 12px; color: #4b5563;">
          <strong>ភាសាខ្មែរ៖</strong> លេខកូដផ្ទៀងផ្ទាត់ Aurex Exchange របស់អ្នកគឺ <strong>${params.code}</strong> (ផុតកំណត់ក្នុងរយៈពេល ៥ នាទី)។ សូមកុំចែករំលែកលេខកូដនេះជាមួយអ្នកដទៃ។
        </p>
      </div>
    </div>
  `;

  await transporter.sendMail({
    from: status.from,
    to: params.to,
    subject,
    text,
    html,
  });
}
