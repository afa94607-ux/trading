import { Router } from 'express';
import { z } from 'zod';
import { and, desc, eq, gt, isNull, or } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { users, sessions, verificationCodes } from '../../src/db/schema.ts';
import {
  hashPassword,
  verifyPassword,
  sha256Hex,
  generateSecureToken,
  generateNumericCode,
  generateAccountNumber,
  generateTotpSecret,
  verifyTotpCode,
  createRateLimiter,
} from '../security/crypto.ts';
import { provisionUserResources, logSecurityEvent, logAudit } from '../database/users.ts';
import { requireAuth, getClientIp, type AuthRequest } from '../middleware/auth.ts';
import { getEmailConfigStatus, sendVerificationEmail } from '../services/emailService.ts';

const router = Router();

const authRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyPrefix: 'auth',
});

const failedCodeAttempts = new Map<string, { count: number; resetAt: number }>();

function checkCodeAttemptLimit(key: string): boolean {
  const entry = failedCodeAttempts.get(key);
  if (!entry || entry.resetAt <= Date.now()) return true;
  return entry.count < 5;
}

function recordFailedCodeAttempt(key: string) {
  const now = Date.now();
  const entry = failedCodeAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    failedCodeAttempts.set(key, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const REMEMBER_ME_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const failedLoginAttempts = new Map<string, { count: number; lockedUntil: number }>();

function checkLoginLockout(key: string): number {
  const entry = failedLoginAttempts.get(key);
  if (!entry) return 0;
  if (entry.lockedUntil > Date.now()) {
    return Math.ceil((entry.lockedUntil - Date.now()) / 1000);
  }
  if (entry.lockedUntil > 0 && entry.lockedUntil <= Date.now()) {
    failedLoginAttempts.delete(key);
  }
  return 0;
}

function recordFailedLogin(key: string) {
  const entry = failedLoginAttempts.get(key);
  const nextCount = (entry?.count || 0) + 1;
  failedLoginAttempts.set(key, {
    count: nextCount,
    lockedUntil: nextCount >= 5 ? Date.now() + 15 * 60 * 1000 : 0,
  });
}

router.get('/providers', (_req, res) => {
  const emailStatus = getEmailConfigStatus();
  res.json({
    emailConfigured: emailStatus.configured,
    emailProvider: emailStatus.provider,
    smsConfigured: Boolean((process.env.SMS_PROVIDER_KEY || '').trim()),
    googleConfigured: true,
    kycProviderConfigured: Boolean((process.env.KYC_PROVIDER_API_KEY || '').trim()),
    kycProvider: (process.env.KYC_PROVIDER_NAME || '').trim() || 'none',
  });
});

const requestCodeSchema = z.object({
  target: z.string().trim().min(3).max(160),
  purpose: z.enum(['register', 'verify_email', 'reset_password']),
});

router.post('/request-code', authRateLimit, async (req, res) => {
  const parsed = requestCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please provide a valid email or phone target.' });
  }
  const { target, purpose } = parsed.data;
  const normalizedTarget = target.toLowerCase();

  try {
    const isPhone = !normalizedTarget.includes('@');
    const emailStatus = getEmailConfigStatus();
    if (isPhone && !process.env.SMS_PROVIDER_KEY) {
      return res.status(503).json({
        sent: false,
        providerConfigured: false,
        error:
          'SMS verification provider is not configured yet. Please use Email registration or Google Sign-In.',
      });
    }

    if (!isPhone && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedTarget)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (purpose === 'register' && (isPhone || !normalizedTarget.endsWith('@gmail.com'))) {
      return res.status(400).json({ error: 'Registration is restricted to Gmail addresses (@gmail.com).' });
    }

    // Enforce 60-second resend cooldown per target+purpose
    const cooldownCutoff = new Date(Date.now() - 60 * 1000);
    const recentCodes = await db
      .select({ createdAt: verificationCodes.createdAt })
      .from(verificationCodes)
      .where(
        and(
          eq(verificationCodes.target, normalizedTarget),
          eq(verificationCodes.purpose, purpose),
          gt(verificationCodes.createdAt, cooldownCutoff)
        )
      )
      .orderBy(desc(verificationCodes.createdAt))
      .limit(1);

    if (recentCodes.length > 0) {
      const waitSec = Math.max(
        1,
        Math.ceil((recentCodes[0].createdAt.getTime() + 60_000 - Date.now()) / 1000)
      );
      return res.status(429).json({
        error: `Please wait ${waitSec} seconds before requesting another verification code.`,
        retryAfterSeconds: waitSec,
      });
    }

    if (!emailStatus.configured) {
      return res.status(503).json({
        sent: false,
        providerConfigured: false,
        error:
          'Email verification service is not configured yet. Configure BREVO_API_KEY and EMAIL_FROM in the backend environment.',
      });
    }

    // For password reset, avoid email enumeration if account does not exist
    if (purpose === 'reset_password') {
      const existingUser = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, normalizedTarget))
        .limit(1);
      if (existingUser.length === 0) {
        return res.json({
          sent: true,
          expiresInSeconds: 600,
          cooldownSeconds: 60,
          providerConfigured: true,
          message: 'Verification code sent. Please check your inbox.',
        });
      }
    }

    // Invalidate previous unused codes for this target and purpose
    await db
      .update(verificationCodes)
      .set({ consumedAt: new Date() })
      .where(
        and(
          eq(verificationCodes.target, normalizedTarget),
          eq(verificationCodes.purpose, purpose),
          isNull(verificationCodes.consumedAt)
        )
      );

    const code = generateNumericCode(6);
    const codeHash = sha256Hex(`${normalizedTarget}:${purpose}:${code}`);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    await db.insert(verificationCodes).values({
      target: normalizedTarget,
      purpose,
      codeHash,
      expiresAt,
    });

    try {
      await sendVerificationEmail({
        to: normalizedTarget,
        code,
        purpose,
      });
    } catch (mailErr) {
      console.error('Email API delivery failed:', mailErr instanceof Error ? mailErr.message : 'unknown error');
      return res.status(502).json({
        sent: false,
        providerConfigured: true,
        error: 'Failed to deliver verification email. Please verify your email address or provider API key.',
      });
    }

    return res.json({
      sent: true,
      expiresInSeconds: 600,
      cooldownSeconds: 60,
      providerConfigured: true,
      provider: emailStatus.provider,
      message: 'Verification code sent. Please check your inbox.',
    });
  } catch (error) {
    console.error('Error requesting verification code:', error);
    return res.status(500).json({ error: 'Could not issue verification code. Please try again.' });
  }
});

const verifyCodeSchema = z.object({
  email: z.string().trim().email().max(160),
  code: z.string().trim().regex(/^\d{6}$/),
  purpose: z.enum(['register', 'verify_email', 'reset_password']).default('register'),
});

router.post('/verify-code', authRateLimit, async (req, res) => {
  const parsed = verifyCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ valid: false, error: 'Please enter a valid email and 6-digit numeric code.' });
  }
  const normalizedEmail = parsed.data.email.toLowerCase();
  const attemptKey = `${normalizedEmail}:${parsed.data.purpose}`;
  if (!checkCodeAttemptLimit(attemptKey)) {
    return res.status(429).json({
      valid: false,
      error: 'Too many incorrect verification attempts. Please request a new code.',
    });
  }
  const codeHash = sha256Hex(`${normalizedEmail}:${parsed.data.purpose}:${parsed.data.code}`);
  const rows = await db
    .select({ id: verificationCodes.id })
    .from(verificationCodes)
    .where(
      and(
        eq(verificationCodes.target, normalizedEmail),
        eq(verificationCodes.purpose, parsed.data.purpose),
        eq(verificationCodes.codeHash, codeHash),
        isNull(verificationCodes.consumedAt),
        gt(verificationCodes.expiresAt, new Date())
      )
    )
    .limit(1);

  if (rows.length === 0) {
    recordFailedCodeAttempt(attemptKey);
    return res.status(400).json({ valid: false, error: 'Invalid or expired verification code.' });
  }
  return res.json({ valid: true, message: 'Email verification code confirmed.' });
});

const registerSchema = z.object({
  method: z.enum(['email', 'phone']).optional().default('email'),
  username: z.string().trim().min(2).max(40).optional().default(''),
  email: z.string().trim().email().max(160).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
  password: z.string().min(8).max(128),
  confirmPassword: z.string().min(8).max(128),
  verificationCode: z.string().trim().optional().default(''),
  country: z.string().trim().min(2).max(64).default('US'),
  acceptTerms: z.boolean(),
  acceptPrivacy: z.boolean().optional(),
});

router.post('/register', authRateLimit, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Please complete all required registration fields (password must be at least 8 characters).',
    });
  }

  const {
    method,
    username,
    email,
    phone,
    password,
    confirmPassword,
    verificationCode,
    country,
    acceptTerms,
    acceptPrivacy,
  } = parsed.data;

  if (!acceptTerms || acceptPrivacy === false) {
    return res.status(400).json({
      error: 'You must accept both the Terms and Conditions and Privacy Policy to register.',
    });
  }
  if (
    password.length < 8 ||
    !/[A-Z]/.test(password) ||
    !/[a-z]/.test(password) ||
    !/\d/.test(password)
  ) {
    return res.status(400).json({
      error: 'Password must be at least 8 characters and include uppercase, lowercase, and a number.',
    });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ error: 'Passwords do not match.' });
  }
  if (method === 'phone' && !process.env.SMS_PROVIDER_KEY) {
    return res.status(503).json({
      error: 'SMS verification provider is not configured yet. Please register with Email or Google Sign-In.',
    });
  }
  if (!email || !email.toLowerCase().endsWith('@gmail.com')) {
    return res.status(400).json({ error: 'Registration requires a valid Gmail address (@gmail.com).' });
  }

  const normalizedEmail = email.toLowerCase();

  try {
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existing.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    if (!verificationCode) {
      return res.status(400).json({
        error: 'Please verify your email address with the 6-digit code before creating an account.',
      });
    }
    if (verificationCode) {
      if (!/^\d{6}$/.test(verificationCode)) {
        return res.status(400).json({
          error: 'Verification code must be exactly 6 numeric digits (0-9).',
        });
      }
      const attemptKey = `${normalizedEmail}:register`;
      if (!checkCodeAttemptLimit(attemptKey)) {
        return res.status(429).json({
          error: 'Too many incorrect verification attempts. Please request a new code.',
        });
      }
      const codeHash = sha256Hex(`${normalizedEmail}:register:${verificationCode}`);
      const codeRows = await db
        .select()
        .from(verificationCodes)
        .where(
          and(
            eq(verificationCodes.target, normalizedEmail),
            eq(verificationCodes.purpose, 'register'),
            eq(verificationCodes.codeHash, codeHash),
            isNull(verificationCodes.consumedAt),
            gt(verificationCodes.expiresAt, new Date())
          )
        )
        .orderBy(desc(verificationCodes.createdAt))
        .limit(1);

      if (codeRows.length === 0) {
        recordFailedCodeAttempt(attemptKey);
        return res.status(400).json({ error: 'Invalid or expired verification code.' });
      }
      await db
        .update(verificationCodes)
        .set({ consumedAt: new Date() })
        .where(eq(verificationCodes.id, codeRows[0].id));
      failedCodeAttempts.delete(attemptKey);
    }

    const passwordHash = await hashPassword(password);
    const uid = `local_${generateSecureToken(16)}`;
    const accountNumber = generateAccountNumber();

    const [created] = await db
      .insert(users)
      .values({
        uid,
        accountNumber,
        email: normalizedEmail,
        phone: phone || null,
        passwordHash,
        emailVerified: true,
        phoneVerified: method === 'phone' && Boolean(process.env.SMS_PROVIDER_KEY),
        country,
        language: 'en',
        theme: 'light',
        termsAcceptedAt: new Date(),
        privacyAcceptedAt: new Date(),
        lastLoginAt: new Date(),
      })
      .returning();

    await provisionUserResources(created.id, username.trim() || normalizedEmail.split('@')[0]);

    const rawToken = `ax_${generateSecureToken(32)}`;
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    await db.insert(sessions).values({
      userId: created.id,
      tokenHash,
      deviceInfo: (req.headers['user-agent'] || 'Web Browser').slice(0, 180),
      ipAddress: getClientIp(req),
      expiresAt,
    });

    await logSecurityEvent({
      userId: created.id,
      eventType: 'account_registered',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] || 'unknown',
    });

    await logAudit({
      userId: created.id,
      action: 'register',
      resourceType: 'user',
      resourceId: created.accountNumber,
    });

    return res.status(201).json({
      token: rawToken,
      expiresAt: expiresAt.toISOString(),
      user: {
        id: created.id,
        uid: created.uid,
        accountNumber: created.accountNumber,
        email: created.email,
        phone: created.phone,
        emailVerified: created.emailVerified,
        phoneVerified: created.phoneVerified,
        twoFactorEnabled: created.twoFactorEnabled,
        kycStatus: created.kycStatus,
        country: created.country,
        language: created.language,
        theme: created.theme,
      },
    });
  } catch (error) {
    console.error('Registration error:', error);
    return res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(160).optional(),
  email: z.string().trim().min(3).max(160).optional(),
  password: z.string().min(1).max(128),
  totpCode: z.string().trim().optional(),
  rememberMe: z.boolean().optional().default(false),
});

router.post('/login', authRateLimit, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success || (!parsed.data.identifier && !parsed.data.email)) {
    return res.status(400).json({ error: 'Please enter a valid email or phone number and password.' });
  }

  const rawIdentifier = (parsed.data.identifier || parsed.data.email || '').trim();
  const { password, totpCode, rememberMe } = parsed.data;
  const normalizedIdentifier = rawIdentifier.toLowerCase();
  const lockRemain = checkLoginLockout(normalizedIdentifier);
  if (lockRemain > 0) {
    return res.status(429).json({
      error: `Too many failed login attempts. Account temporarily locked for ${Math.ceil(lockRemain / 60)} minute(s).`,
    });
  }

  try {
    const isEmailInput = normalizedIdentifier.includes('@');
    const found = await db
      .select()
      .from(users)
      .where(
        isEmailInput
          ? eq(users.email, normalizedIdentifier)
          : or(eq(users.phone, rawIdentifier), eq(users.email, normalizedIdentifier))
      )
      .limit(1);

    const user = found[0];
    if (!user || !user.passwordHash) {
      recordFailedLogin(normalizedIdentifier);
      return res.status(401).json({ error: 'Invalid email/phone or password.' });
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      recordFailedLogin(normalizedIdentifier);
      await logSecurityEvent({
        userId: user.id,
        eventType: 'login_failed',
        ipAddress: getClientIp(req),
        userAgent: req.headers['user-agent'] || 'unknown',
      });
      return res.status(401).json({ error: 'Invalid email/phone or password.' });
    }
    failedLoginAttempts.delete(normalizedIdentifier);

    if (user.status !== 'active') {
      return res.status(403).json({
        error: `This account is currently ${user.status}. Please contact Aurex Trading support.`,
        accountLocked: true,
      });
    }
    if (!user.emailVerified) {
      return res.status(403).json({
        error: 'Please verify your email address before signing in.',
        requiresEmailVerification: true,
      });
    }

    if (user.twoFactorEnabled && user.twoFactorSecret) {
      if (!totpCode) {
        return res.status(200).json({
          requiresTwoFactor: true,
          message: 'Please enter your 6-digit authenticator code.',
        });
      }
      const totpOk = verifyTotpCode(user.twoFactorSecret, totpCode);
      if (!totpOk) {
        return res.status(401).json({ error: 'Invalid two-factor authentication code.' });
      }
    }

    await db
      .update(users)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await provisionUserResources(user.id);

    const rawToken = `ax_${generateSecureToken(32)}`;
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + (rememberMe ? REMEMBER_ME_TTL_MS : SESSION_TTL_MS));

    await db.insert(sessions).values({
      userId: user.id,
      tokenHash,
      deviceInfo: (req.headers['user-agent'] || 'Web Browser').slice(0, 180),
      ipAddress: getClientIp(req),
      expiresAt,
    });

    await logSecurityEvent({
      userId: user.id,
      eventType: 'login_success',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] || 'unknown',
    });

    return res.json({
      token: rawToken,
      expiresAt: expiresAt.toISOString(),
      user: {
        id: user.id,
        uid: user.uid,
        accountNumber: user.accountNumber,
        email: user.email,
        phone: user.phone,
        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified,
        twoFactorEnabled: user.twoFactorEnabled,
        kycStatus: user.kycStatus,
        country: user.country,
        language: user.language,
        theme: user.theme,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Sign in failed. Please try again.' });
  }
});

router.post('/firebase-sync', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  await logSecurityEvent({
    userId: user.id,
    eventType: 'google_signin_sync',
    ipAddress: getClientIp(req),
    userAgent: req.headers['user-agent'] || 'unknown',
  });
  return res.json({ user });
});

router.post('/logout', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.authUser?.sessionId) {
      await db
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(eq(sessions.id, req.authUser.sessionId));
    }
    await logSecurityEvent({
      userId: req.authUser!.id,
      eventType: 'logout',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] || 'unknown',
    });
    return res.json({ ok: true });
  } catch (error) {
    console.error('Logout error:', error);
    return res.status(500).json({ error: 'Logout failed.' });
  }
});

router.post('/verify-email', requireAuth, async (req: AuthRequest, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (!/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: 'Please enter the 6-digit verification code.' });
  }

  try {
    const email = req.authUser!.email.toLowerCase();
    const codeHash = sha256Hex(`${email}:verify_email:${code}`);
    const match = await db
      .select()
      .from(verificationCodes)
      .where(
        and(
          eq(verificationCodes.target, email),
          eq(verificationCodes.purpose, 'verify_email'),
          eq(verificationCodes.codeHash, codeHash),
          isNull(verificationCodes.consumedAt),
          gt(verificationCodes.expiresAt, new Date())
        )
      )
      .limit(1);

    if (match.length === 0) {
      return res.status(400).json({ error: 'Invalid or expired verification code.' });
    }

    await db
      .update(verificationCodes)
      .set({ consumedAt: new Date() })
      .where(eq(verificationCodes.id, match[0].id));

    await db
      .update(users)
      .set({ emailVerified: true, updatedAt: new Date() })
      .where(eq(users.id, req.authUser!.id));

    await logSecurityEvent({
      userId: req.authUser!.id,
      eventType: 'email_verified',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] || 'unknown',
    });

    return res.json({ verified: true });
  } catch (error) {
    console.error('Verify email error:', error);
    return res.status(500).json({ error: 'Verification failed.' });
  }
});

router.post('/forgot-password', authRateLimit, async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  try {
    const found = await db.select().from(users).where(eq(users.email, email)).limit(1);
    const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);
    let previewCode: string | undefined;

    if (found.length > 0) {
      const code = generateNumericCode(6);
      const codeHash = sha256Hex(`${email}:reset_password:${code}`);
      await db.insert(verificationCodes).values({
        userId: found[0].id,
        target: email,
        purpose: 'reset_password',
        codeHash,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      });
      if (process.env.NODE_ENV !== 'production' && !smtpConfigured) {
        previewCode = code;
      }
    }

    if (process.env.NODE_ENV === 'production' && !smtpConfigured) {
      return res.status(503).json({
        ok: false,
        error:
          'Password reset email delivery requires an authorized SMTP provider configuration.',
      });
    }

    return res.json({
      ok: true,
      message:
        'If an account exists for that email, a password reset verification code has been issued.',
      ...(previewCode ? { previewResetCode: previewCode } : {}),
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    return res.status(500).json({ error: 'Unable to process reset request.' });
  }
});

const resetPasswordSchema = z.object({
  email: z.string().trim().email(),
  code: z.string().trim().regex(/^\d{6}$/),
  newPassword: z.string().min(8).max(128),
});

router.post('/reset-password', authRateLimit, async (req, res) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please enter a valid email, 6-digit code, and new password (8+ chars).' });
  }
  const { email, code, newPassword } = parsed.data;
  const normalizedEmail = email.toLowerCase();

  try {
    const codeHash = sha256Hex(`${normalizedEmail}:reset_password:${code}`);
    const match = await db
      .select()
      .from(verificationCodes)
      .where(
        and(
          eq(verificationCodes.target, normalizedEmail),
          eq(verificationCodes.purpose, 'reset_password'),
          eq(verificationCodes.codeHash, codeHash),
          isNull(verificationCodes.consumedAt),
          gt(verificationCodes.expiresAt, new Date())
        )
      )
      .limit(1);

    if (match.length === 0) {
      return res.status(400).json({ error: 'Invalid or expired reset code.' });
    }

    const userRows = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (userRows.length === 0) {
      return res.status(400).json({ error: 'Invalid reset request.' });
    }

    const passwordHash = await hashPassword(newPassword);
    await db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, userRows[0].id));

    await db
      .update(verificationCodes)
      .set({ consumedAt: new Date() })
      .where(eq(verificationCodes.id, match[0].id));

    await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(eq(sessions.userId, userRows[0].id));

    await logSecurityEvent({
      userId: userRows[0].id,
      eventType: 'password_reset',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] || 'unknown',
    });

    return res.json({ ok: true, message: 'Password updated. Please sign in with your new password.' });
  } catch (error) {
    console.error('Reset password error:', error);
    return res.status(500).json({ error: 'Password reset failed.' });
  }
});

router.post('/change-password', requireAuth, async (req: AuthRequest, res) => {
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  }

  try {
    const [user] = await db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1);
    if (!user) return res.status(404).json({ error: 'Account not found.' });

    if (user.passwordHash) {
      const ok = await verifyPassword(currentPassword, user.passwordHash);
      if (!ok) {
        return res.status(400).json({ error: 'Current password is incorrect.' });
      }
    }

    const nextHash = await hashPassword(newPassword);
    await db
      .update(users)
      .set({ passwordHash: nextHash, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await logSecurityEvent({
      userId: user.id,
      eventType: 'password_changed',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] || 'unknown',
    });

    return res.json({ ok: true });
  } catch (error) {
    console.error('Change password error:', error);
    return res.status(500).json({ error: 'Failed to update password.' });
  }
});

router.post('/2fa/setup', requireAuth, async (req: AuthRequest, res) => {
  try {
    const secret = generateTotpSecret(20);
    await db
      .update(users)
      .set({ twoFactorSecret: secret, updatedAt: new Date() })
      .where(eq(users.id, req.authUser!.id));

    const label = encodeURIComponent(`AurexExchange:${req.authUser!.email}`);
    const otpauthUrl = `otpauth://totp/${label}?secret=${secret}&issuer=AurexExchange`;
    return res.json({ secret, otpauthUrl });
  } catch (error) {
    console.error('2FA setup error:', error);
    return res.status(500).json({ error: 'Could not initialize 2FA.' });
  }
});

router.post('/2fa/enable', requireAuth, async (req: AuthRequest, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  try {
    const [user] = await db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1);
    if (!user?.twoFactorSecret) {
      return res.status(400).json({ error: 'Please initialize 2FA setup first.' });
    }
    if (!verifyTotpCode(user.twoFactorSecret, code)) {
      return res.status(400).json({ error: 'Invalid 6-digit authenticator code.' });
    }

    await db
      .update(users)
      .set({ twoFactorEnabled: true, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await logSecurityEvent({
      userId: user.id,
      eventType: 'two_factor_enabled',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] || 'unknown',
    });

    return res.json({ enabled: true });
  } catch (error) {
    console.error('2FA enable error:', error);
    return res.status(500).json({ error: 'Failed to enable 2FA.' });
  }
});

router.post('/2fa/disable', requireAuth, async (req: AuthRequest, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  try {
    const [user] = await db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1);
    if (!user?.twoFactorSecret || !verifyTotpCode(user.twoFactorSecret, code)) {
      return res.status(400).json({ error: 'Invalid 6-digit authenticator code.' });
    }
    await db
      .update(users)
      .set({ twoFactorEnabled: false, twoFactorSecret: null, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await logSecurityEvent({
      userId: user.id,
      eventType: 'two_factor_disabled',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] || 'unknown',
    });

    return res.json({ enabled: false });
  } catch (error) {
    console.error('2FA disable error:', error);
    return res.status(500).json({ error: 'Failed to disable 2FA.' });
  }
});

export default router;
