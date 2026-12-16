import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  users,
  userProfiles,
  practiceWallets,
  ledgerEntries,
  depositRecords,
  withdrawalRecords,
  securityEvents,
  sessions,
  kycSubmissions,
  withdrawalWhitelistAddresses,
  paymentMethodsConfig,
  localBankAccounts,
  khqrConfigs,
  usdtTrc20Configs,
  paymentQrImages,
} from '../../src/db/schema.ts';
import { requireAuth, getClientIp, type AuthRequest } from '../middleware/auth.ts';
import { getUserAccountSummary } from '../services/tradingEngine.ts';
import { addDec, mulDec, subDec, fromFixedInt, toFixedInt } from '../services/decimal.ts';
import { generateRecordCode, sha256Hex, verifyTotpCode } from '../security/crypto.ts';
import { maskEmail, logSecurityEvent, logAudit, INITIAL_PRACTICE_USDT } from '../database/users.ts';

const router = Router();

router.get('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [user] = await db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1);
    const [profile] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, req.authUser!.id))
      .limit(1);

    if (!user) return res.status(404).json({ error: 'Account not found.' });

    return res.json({
      profile: {
        id: user.id,
        uid: user.uid,
        accountNumber: user.accountNumber,
        email: user.email,
        maskedEmail: maskEmail(user.email),
        phone: user.phone,
        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified,
        twoFactorEnabled: user.twoFactorEnabled,
        kycStatus: user.kycStatus,
        country: user.country,
        language: user.language,
        theme: user.theme,
        displayName: profile?.displayName || user.email.split('@')[0],
        avatarUrl: profile?.avatarUrl || null,
        preferredCurrency: profile?.preferredCurrency || 'USDT',
        notificationsEnabled: profile?.notificationsEnabled ?? true,
        priceAlertsEnabled: profile?.priceAlertsEnabled ?? true,
        securityAlertsEnabled: profile?.securityAlertsEnabled ?? true,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    console.error('Get profile error:', error);
    return res.status(500).json({ error: 'Unable to load account profile.' });
  }
});

const updateProfileSchema = z.object({
  displayName: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(30).optional(),
  country: z.string().trim().max(64).optional(),
  language: z.enum(['en', 'zh-CN', 'zh-TW', 'km', 'th', 'vi', 'ko', 'ja']).optional(),
  theme: z.enum(['light', 'dark']).optional(),
  notificationsEnabled: z.boolean().optional(),
  priceAlertsEnabled: z.boolean().optional(),
  securityAlertsEnabled: z.boolean().optional(),
});

router.patch('/profile', requireAuth, async (req: AuthRequest, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid profile settings.' });
  }
  const d = parsed.data;
  try {
    const userUpdates: Record<string, unknown> = { updatedAt: new Date() };
    if (d.phone !== undefined) userUpdates.phone = d.phone || null;
    if (d.country !== undefined) userUpdates.country = d.country;
    if (d.language !== undefined) userUpdates.language = d.language;
    if (d.theme !== undefined) userUpdates.theme = d.theme;

    await db.update(users).set(userUpdates).where(eq(users.id, req.authUser!.id));

    const profUpdates: Record<string, unknown> = { updatedAt: new Date() };
    if (d.displayName !== undefined) profUpdates.displayName = d.displayName;
    if (d.notificationsEnabled !== undefined) profUpdates.notificationsEnabled = d.notificationsEnabled;
    if (d.priceAlertsEnabled !== undefined) profUpdates.priceAlertsEnabled = d.priceAlertsEnabled;
    if (d.securityAlertsEnabled !== undefined) profUpdates.securityAlertsEnabled = d.securityAlertsEnabled;

    await db
      .insert(userProfiles)
      .values({
        userId: req.authUser!.id,
        displayName: d.displayName ?? '',
        notificationsEnabled: d.notificationsEnabled ?? true,
        priceAlertsEnabled: d.priceAlertsEnabled ?? true,
        securityAlertsEnabled: d.securityAlertsEnabled ?? true,
      })
      .onConflictDoUpdate({
        target: userProfiles.userId,
        set: profUpdates,
      });

    return res.json({ ok: true });
  } catch (error) {
    console.error('Update profile error:', error);
    return res.status(500).json({ error: 'Unable to update profile.' });
  }
});

router.get('/balance', requireAuth, async (req: AuthRequest, res) => {
  try {
    const summary = await getUserAccountSummary(req.authUser!.id);
    return res.json({ balance: summary });
  } catch (error) {
    console.error('Balance error:', error);
    return res.status(500).json({ error: 'Unable to calculate account balance.' });
  }
});

// Dedicated Practice-Credit Management (Paper-trading only; never represented as withdrawable funds)
const practiceCreditSchema = z.object({
  action: z.enum(['topup', 'reset']),
  amount: z.number().min(100).max(500000).optional(),
});

router.post('/practice-credits', requireAuth, async (req: AuthRequest, res) => {
  const parsed = practiceCreditSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid practice credit request (amount 100 – 500,000 USDT).' });
  }

  try {
    const result = await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(practiceWallets)
        .where(
          and(eq(practiceWallets.userId, req.authUser!.id), eq(practiceWallets.currency, 'USDT'))
        )
        .for('update');
      const wallet = rows[0];
      if (!wallet) throw new Error('Practice wallet not found.');

      let nextAvailable: string;
      let delta: string;
      let descText: string;

      if (parsed.data.action === 'reset') {
        nextAvailable = INITIAL_PRACTICE_USDT;
        delta = subDec(INITIAL_PRACTICE_USDT, wallet.availableBalance);
        descText = 'Reset paper-trading USDT practice balance to 100,000.00 USDT';
      } else {
        const grant = (parsed.data.amount ?? 10000).toFixed(8);
        nextAvailable = addDec(wallet.availableBalance, grant);
        delta = grant;
        descText = `Added ${Number(grant).toFixed(2)} virtual USDT practice credits (non-withdrawable)`;
      }

      await tx
        .update(practiceWallets)
        .set({ availableBalance: nextAvailable, updatedAt: new Date() })
        .where(eq(practiceWallets.id, wallet.id));

      const refCode = generateRecordCode('PRC');
      await tx.insert(ledgerEntries).values({
        userId: req.authUser!.id,
        currency: 'USDT',
        entryType: 'practice_topup',
        amount: delta,
        balanceAfter: nextAvailable,
        referenceType: 'practice_credit',
        referenceId: refCode,
        description: descText,
      });

      await tx.insert(depositRecords).values({
        recordCode: refCode,
        userId: req.authUser!.id,
        method: 'practice_grant',
        currency: 'USDT',
        network: 'PAPER-SANDBOX',
        amount: parsed.data.action === 'reset' ? INITIAL_PRACTICE_USDT : (parsed.data.amount ?? 10000).toFixed(8),
        referenceNote: descText,
        status: 'completed_practice',
        mode: 'paper',
      });

      return { availableBalance: fromFixedInt(toFixedInt(nextAvailable), 2), referenceCode: refCode };
    });

    await logAudit({
      userId: req.authUser!.id,
      action: 'practice_credit_adjustment',
      resourceType: 'wallet',
      resourceId: result.referenceCode,
      details: parsed.data,
    });

    return res.json(result);
  } catch (error: any) {
    return res.status(400).json({ error: error?.message || 'Unable to update practice credits.' });
  }
});

router.get('/transactions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [ledger, deposits, withdrawals] = await Promise.all([
      db
        .select()
        .from(ledgerEntries)
        .where(eq(ledgerEntries.userId, req.authUser!.id))
        .orderBy(desc(ledgerEntries.createdAt))
        .limit(100),
      db
        .select()
        .from(depositRecords)
        .where(eq(depositRecords.userId, req.authUser!.id))
        .orderBy(desc(depositRecords.createdAt))
        .limit(50),
      db
        .select()
        .from(withdrawalRecords)
        .where(eq(withdrawalRecords.userId, req.authUser!.id))
        .orderBy(desc(withdrawalRecords.createdAt))
        .limit(50),
    ]);

    return res.json({ ledger, deposits, withdrawals });
  } catch (error) {
    console.error('Transactions error:', error);
    return res.status(500).json({ error: 'Unable to load transaction history.' });
  }
});

// Payment method configuration & provider readiness (never fabricates addresses or banks)
const CAMBODIA_BANKS = [
  { code: 'KHQR_BAKONG', name: 'KHQR / Bakong (NBC)', country: 'KH' },
  { code: 'ABA', name: 'ABA Bank', country: 'KH' },
  { code: 'ACLEDA', name: 'ACLEDA Bank', country: 'KH' },
  { code: 'CANADIA', name: 'Canadia Bank', country: 'KH' },
  { code: 'WING', name: 'Wing Bank', country: 'KH' },
  { code: 'SATHAPANA', name: 'Sathapana Bank', country: 'KH' },
  { code: 'PRINCE', name: 'Prince Bank', country: 'KH' },
];

function getPaymentProviderReadiness() {
  const sandboxMode = process.env.PAYMENT_SANDBOX_MODE === 'true';
  const localBankProviderConnected =
    sandboxMode ||
    Boolean((process.env.KHQR_PROVIDER_API_KEY || '').trim() && (process.env.KHQR_MERCHANT_ACCOUNT || '').trim());
  const usdtTrc20Address = (process.env.USDT_TRC20_DEPOSIT_ADDRESS || '').trim();
  const usdtTrc20ProviderConnected =
    Boolean((process.env.CUSTODY_PROVIDER_API_KEY || '').trim() && /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(usdtTrc20Address));

  return {
    sandboxMode,
    localBankProviderConnected,
    localBankProviderName: sandboxMode
      ? 'khqr_bakong_sandbox'
      : (process.env.KHQR_PROVIDER_NAME || '').trim() || 'none',
    usdtTrc20ProviderConnected,
    usdtTrc20Address: usdtTrc20ProviderConnected ? usdtTrc20Address : null,
    practiceModeOnly: !localBankProviderConnected && !usdtTrc20ProviderConnected,
  };
}

router.get('/payment-methods', requireAuth, async (req: AuthRequest, res) => {
  try {
    const countryFilter = String(req.query.country || 'KH').trim().toUpperCase();
    const readiness = getPaymentProviderReadiness();
    const [methods, activeBanks, khqrRows, usdtRows] = await Promise.all([
      db.select().from(paymentMethodsConfig).orderBy(paymentMethodsConfig.id),
      db
        .select()
        .from(localBankAccounts)
        .where(and(eq(localBankAccounts.status, 'active'), eq(localBankAccounts.countryCode, countryFilter)))
        .orderBy(localBankAccounts.id),
      db.select().from(khqrConfigs).where(eq(khqrConfigs.status, 'active')).orderBy(khqrConfigs.id).limit(1),
      db.select().from(usdtTrc20Configs).where(eq(usdtTrc20Configs.status, 'active')).orderBy(usdtTrc20Configs.id).limit(1),
    ]);

    const rawKhqr = khqrRows[0] && khqrRows[0].qrImageData ? khqrRows[0] : null;
    const activeKhqr =
      rawKhqr &&
      (!rawKhqr.countryCode || rawKhqr.countryCode === countryFilter || rawKhqr.countryCode === 'GLOBAL')
        ? rawKhqr
        : null;
    const activeUsdtConfig =
      usdtRows[0] && /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(usdtRows[0].receivingAddress) ? usdtRows[0] : null;

    return res.json({
      ...readiness,
      usdtTrc20Address: readiness.usdtTrc20Address || activeUsdtConfig?.receivingAddress || null,
      activeLocalBanks: activeBanks,
      activeKhqr,
      activeUsdtTrc20: activeUsdtConfig,
      cambodiaBanks: CAMBODIA_BANKS.map((b) => ({
        ...b,
        supportedByProvider: readiness.localBankProviderConnected,
      })),
      methods,
    });
  } catch (error) {
    console.error('Payment methods load error:', error);
    return res.status(500).json({ error: 'Unable to load payment method configuration.' });
  }
});

const depositCreateSchema = z.object({
  method: z.enum(['local_bank', 'khqr', 'usdt_trc20']),
  country: z.string().trim().min(2).max(64).default('KH'),
  bankCode: z.string().trim().max(80).optional().default(''),
  amount: z.number().positive(),
  txReference: z.string().trim().min(4).max(160),
  proofRef: z.string().trim().max(240).optional().default(''),
  idempotencyKey: z.string().trim().min(8).max(96).optional(),
});

router.post('/receipts', requireAuth, async (req: AuthRequest, res) => {
  const schema = z.object({
    dataUrl: z.string().trim().min(20).max(7_500_000),
    fileName: z.string().trim().max(120).optional().default('receipt.png'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid receipt image payload.' });
  }
  const match = parsed.data.dataUrl.match(/^data:(image\/(png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    return res.status(400).json({ error: 'Unsupported receipt format. Upload PNG, JPG, JPEG, or WebP.' });
  }
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64Data = match[3];
  const byteSize = Buffer.byteLength(base64Data, 'base64');
  if (byteSize <= 0 || byteSize > 5 * 1024 * 1024) {
    return res.status(400).json({ error: 'Receipt image must be under 5 MB.' });
  }
  const [created] = await db
    .insert(paymentQrImages)
    .values({
      mimeType,
      fileName: parsed.data.fileName.slice(0, 120),
      byteSize,
      dataBase64: base64Data,
    })
    .returning({ id: paymentQrImages.id });
  return res.status(201).json({ receiptUrl: `/api/public/qr-images/${created.id}` });
});

// Deposit interface endpoint: accepts requests only for active Admin-configured or provider-connected methods
router.post('/deposits', requireAuth, async (req: AuthRequest, res) => {
  const readiness = getPaymentProviderReadiness();
  const parsed = depositCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please enter a valid deposit amount and transaction reference.' });
  }

  const { method, country, bankCode, amount, txReference, proofRef, idempotencyKey } = parsed.data;
  try {
    if (idempotencyKey) {
      const existingByKey = await db
        .select()
        .from(depositRecords)
        .where(and(eq(depositRecords.userId, req.authUser!.id), eq(depositRecords.idempotencyKey, idempotencyKey)))
        .limit(1);
      if (existingByKey.length > 0) {
        return res.status(200).json({ deposit: existingByKey[0] });
      }
    }
    const [activeBanks, khqrRows, usdtRows] = await Promise.all([
      db.select().from(localBankAccounts).where(and(eq(localBankAccounts.status, 'active'), eq(localBankAccounts.countryCode, country.toUpperCase()))),
      db.select().from(khqrConfigs).where(eq(khqrConfigs.status, 'active')).limit(1),
      db.select().from(usdtTrc20Configs).where(eq(usdtTrc20Configs.status, 'active')).limit(1),
    ]);

    const hasActiveBank = activeBanks.length > 0 || readiness.localBankProviderConnected;
    const hasActiveKhqr = Boolean(khqrRows[0]?.qrImageData) || readiness.localBankProviderConnected;
    const hasActiveUsdt = Boolean(usdtRows[0]?.receivingAddress) || readiness.usdtTrc20ProviderConnected;

    if (method === 'local_bank' && !hasActiveBank) {
      return res.status(403).json({
        error: 'Local Bank deposits are currently inactive for this country. Use Practice Credit Top-Up.',
        mode: 'paper_only',
      });
    }
    if (method === 'khqr' && !hasActiveKhqr) {
      return res.status(403).json({
        error: 'KHQR deposits are currently inactive. Use Practice Credit Top-Up.',
        mode: 'paper_only',
      });
    }
    if (method === 'usdt_trc20' && !hasActiveUsdt) {
      return res.status(403).json({
        error: 'USDT TRC20 deposits are currently inactive. Use Practice Credit Top-Up.',
        mode: 'paper_only',
      });
    }

    const [cfg] = await db
      .select()
      .from(paymentMethodsConfig)
      .where(eq(paymentMethodsConfig.methodCode, method === 'khqr' ? 'local_bank' : method))
      .limit(1);

    const minDep = cfg ? Number(cfg.minDeposit) : 10;
    const maxDep = cfg ? Number(cfg.maxDeposit) : 50000;
    if (amount < minDep || amount > maxDep) {
      return res.status(400).json({ error: `Deposit amount must be between ${minDep} and ${maxDep} USDT.` });
    }

    const dup = await db
      .select({ id: depositRecords.id })
      .from(depositRecords)
      .where(eq(depositRecords.referenceNote, txReference))
      .limit(1);
    if (dup.length > 0) {
      return res.status(409).json({ error: 'Duplicate transaction reference detected.' });
    }

    const [created] = await db
      .insert(depositRecords)
      .values({
        recordCode: generateRecordCode('DEP'),
        userId: req.authUser!.id,
        method,
        currency: 'USDT',
        network: method === 'usdt_trc20' ? 'TRC20' : method === 'khqr' ? 'KHQR' : `BANK-${country.toUpperCase()}`,
        country,
        bankCode,
        proofRef,
        idempotencyKey: idempotencyKey || null,
        amount: amount.toFixed(8),
        referenceNote: txReference,
        status: 'pending',
        mode: readiness.sandboxMode ? 'sandbox' : 'manual_review_pending',
      })
      .returning();

    await logAudit({
      userId: req.authUser!.id,
      action: 'deposit.submitted',
      resourceType: 'deposit',
      resourceId: created.recordCode,
      details: { method, country, bankCode, amount },
    });

    return res.status(201).json({ deposit: created });
  } catch (error) {
    console.error('Deposit submit error:', error);
    return res.status(500).json({ error: 'Unable to submit deposit request.' });
  }
});

// Withdrawal interface endpoint: real withdrawals strictly disabled unless custody/provider is configured
const withdrawalPreviewSchema = z.object({
  method: z.enum(['crypto', 'bank', 'local_bank', 'usdt_trc20']),
  currency: z.string().min(2).max(12).default('USDT'),
  network: z.string().min(2).max(32).default('TRC20'),
  country: z.string().trim().max(64).optional().default('KH'),
  bankCode: z.string().trim().max(40).optional().default(''),
  accountName: z.string().trim().max(120).optional().default(''),
  amount: z.number().positive(),
  destinationAddress: z.string().min(6).max(160),
  totpCode: z.string().trim().optional(),
  idempotencyKey: z.string().trim().min(8).max(96).optional(),
});

router.post('/withdrawals', requireAuth, async (req: AuthRequest, res) => {
  const parsed = withdrawalPreviewSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please enter a valid amount and destination account/address.' });
  }
  const { method, currency, network, country, bankCode, accountName, amount, destinationAddress, totpCode, idempotencyKey } = parsed.data;
  const isCrypto = method === 'crypto' || method === 'usdt_trc20';
  if (isCrypto && network.toUpperCase() === 'TRC20' && !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(destinationAddress.trim())) {
    return res.status(400).json({ error: 'Invalid USDT TRC20 address format (must start with T and be 34 characters).' });
  }

  const readiness = getPaymentProviderReadiness();
  if ((isCrypto && !readiness.usdtTrc20ProviderConnected) || (!isCrypto && !readiness.localBankProviderConnected)) {
    const amountStr = amount.toFixed(8);
    const feeStr = mulDec(amountStr, '0.005');
    const netStr = subDec(amountStr, feeStr);
    await db.insert(withdrawalRecords).values({
      recordCode: generateRecordCode('WDR'),
      userId: req.authUser!.id,
      method,
      currency,
      network,
      country,
      bankCode,
      accountName,
      destinationAddress: destinationAddress.slice(0, 120),
      amount: amountStr,
      feeAmount: feeStr,
      netAmount: netStr,
      status: 'cancelled',
      mode: 'paper_disabled',
    });

    return res.status(403).json({
      error:
        'Real withdrawals are disabled in paper-trading mode. Practice balances are virtual simulation credits and cannot be withdrawn as real cryptocurrency or fiat.',
      mode: 'paper_only',
    });
  }

  try {
    const [user] = await db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1);
    if (user?.twoFactorEnabled && user.twoFactorSecret) {
      if (!totpCode || !verifyTotpCode(user.twoFactorSecret, totpCode)) {
        return res.status(403).json({ error: 'Valid 6-digit 2FA code is required to submit a withdrawal.' });
      }
    }

    const methodCode = isCrypto ? 'usdt_trc20' : 'local_bank';
    const [cfg] = await db
      .select()
      .from(paymentMethodsConfig)
      .where(eq(paymentMethodsConfig.methodCode, methodCode))
      .limit(1);

    if (cfg && !cfg.enabled) {
      return res.status(403).json({ error: 'Withdrawals for this payment method are currently disabled.' });
    }
    const minW = cfg ? Number(cfg.minWithdrawal) : 10;
    const maxW = cfg ? Number(cfg.maxWithdrawal) : 50000;
    if (amount < minW || amount > maxW) {
      return res.status(400).json({ error: `Withdrawal amount must be between ${minW} and ${maxW} USDT.` });
    }

    const amountStr = amount.toFixed(8);
    const pctFee = cfg ? mulDec(amountStr, (Number(cfg.withdrawalFeePercent) / 100).toFixed(6)) : mulDec(amountStr, '0.005');
    const flatFee = cfg ? Number(cfg.withdrawalFlatFee).toFixed(8) : '0.00000000';
    const feeStr = addDec(pctFee, flatFee);
    const netStr = subDec(amountStr, feeStr);
    if (Number(netStr) <= 0) {
      return res.status(400).json({ error: 'Withdrawal amount must exceed the network/provider fee.' });
    }

    const created = await db.transaction(async (tx) => {
      if (idempotencyKey) {
        const existing = await tx
          .select()
          .from(withdrawalRecords)
          .where(and(eq(withdrawalRecords.userId, req.authUser!.id), eq(withdrawalRecords.idempotencyKey, idempotencyKey)))
          .limit(1);
        if (existing.length > 0) return existing[0];
      }

      const [wallet] = await tx
        .select()
        .from(practiceWallets)
        .where(and(eq(practiceWallets.userId, req.authUser!.id), eq(practiceWallets.currency, 'USDT')))
        .for('update');
      if (!wallet || Number(wallet.availableBalance) < Number(amountStr)) {
        throw new Error('Insufficient available balance for withdrawal.');
      }

      const nextAvail = subDec(wallet.availableBalance, amountStr);
      await tx
        .update(practiceWallets)
        .set({ availableBalance: nextAvail, updatedAt: new Date() })
        .where(eq(practiceWallets.id, wallet.id));

      const recCode = generateRecordCode('WDR');
      const [row] = await tx
        .insert(withdrawalRecords)
        .values({
          recordCode: recCode,
          userId: req.authUser!.id,
          method: methodCode,
          currency,
          network,
          country,
          bankCode,
          accountName,
          idempotencyKey: idempotencyKey || null,
          destinationAddress: destinationAddress.slice(0, 120),
          amount: amountStr,
          feeAmount: feeStr,
          netAmount: netStr,
          status: 'pending',
          mode: readiness.sandboxMode ? 'sandbox' : 'live',
        })
        .returning();

      await tx.insert(ledgerEntries).values({
        userId: req.authUser!.id,
        currency: 'USDT',
        entryType: 'withdrawal_pending',
        amount: `-${amountStr}`,
        balanceAfter: nextAvail,
        referenceType: 'withdrawal',
        referenceId: recCode,
        description: `Withdrawal request (${methodCode} ${network})`,
      });

      return row;
    });

    return res.status(201).json({ withdrawal: created });
  } catch (error: any) {
    return res.status(400).json({ error: error?.message || 'Unable to submit withdrawal request.' });
  }
});

// HMAC-verified payment provider webhook (idempotent)
router.post('/webhooks/payment', async (req, res) => {
  const secret = (process.env.PAYMENT_WEBHOOK_SECRET || '').trim();
  if (!secret) {
    return res.status(503).json({ error: 'Payment webhook secret is not configured.' });
  }
  const signature = String(req.headers['x-aurex-signature'] || '');
  const expected = crypto.createHmac('sha256', secret).update(JSON.stringify(req.body || {})).digest('hex');
  if (!signature || signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    return res.status(401).json({ error: 'Invalid webhook signature.' });
  }
  const recordCode = String(req.body?.recordCode || '');
  const status = String(req.body?.status || '');
  if (!recordCode || !['approved', 'rejected', 'processing'].includes(status)) {
    return res.status(400).json({ error: 'Invalid webhook payload.' });
  }
  try {
    await db.transaction(async (tx) => {
      const [dep] = await tx
        .select()
        .from(depositRecords)
        .where(eq(depositRecords.recordCode, recordCode))
        .for('update')
        .limit(1);
      if (!dep || dep.status === 'approved' || dep.status === 'rejected') return;

      await tx.update(depositRecords).set({ status }).where(eq(depositRecords.id, dep.id));
      if (status === 'approved') {
        const [wallet] = await tx
          .select()
          .from(practiceWallets)
          .where(and(eq(practiceWallets.userId, dep.userId), eq(practiceWallets.currency, 'USDT')))
          .for('update');
        if (wallet) {
          const nextBal = addDec(wallet.availableBalance, dep.amount);
          await tx.update(practiceWallets).set({ availableBalance: nextBal, updatedAt: new Date() }).where(eq(practiceWallets.id, wallet.id));
          await tx.insert(ledgerEntries).values({
            userId: dep.userId,
            currency: 'USDT',
            entryType: 'deposit_approved',
            amount: dep.amount,
            balanceAfter: nextBal,
            referenceType: 'deposit',
            referenceId: dep.recordCode,
            description: `Verified deposit (${dep.method})`,
          });
        }
      }
    });
    return res.json({ ok: true });
  } catch (error) {
    console.error('Webhook error:', error);
    return res.status(500).json({ error: 'Webhook processing failed.' });
  }
});

router.get('/security', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [events, activeSessions] = await Promise.all([
      db
        .select()
        .from(securityEvents)
        .where(eq(securityEvents.userId, req.authUser!.id))
        .orderBy(desc(securityEvents.createdAt))
        .limit(50),
      db
        .select({
          id: sessions.id,
          deviceInfo: sessions.deviceInfo,
          ipAddress: sessions.ipAddress,
          expiresAt: sessions.expiresAt,
          createdAt: sessions.createdAt,
        })
        .from(sessions)
        .where(and(eq(sessions.userId, req.authUser!.id), isNull(sessions.revokedAt)))
        .orderBy(desc(sessions.createdAt))
        .limit(20),
    ]);

    return res.json({
      events,
      sessions: activeSessions.map((s) => ({
        ...s,
        isCurrent: s.id === req.authUser?.sessionId,
      })),
    });
  } catch (error) {
    console.error('Security info error:', error);
    return res.status(500).json({ error: 'Unable to load security activity.' });
  }
});

router.post('/sessions/:id/revoke', requireAuth, async (req: AuthRequest, res) => {
  const sessionId = Number(req.params.id);
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return res.status(400).json({ error: 'Invalid session ID.' });
  }
  try {
    await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.id, sessionId), eq(sessions.userId, req.authUser!.id)));

    await logSecurityEvent({
      userId: req.authUser!.id,
      eventType: 'session_revoked',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] || 'unknown',
      metadata: { revokedSessionId: sessionId },
    });

    return res.json({ ok: true });
  } catch (error) {
    console.error('Revoke session error:', error);
    return res.status(500).json({ error: 'Unable to revoke device session.' });
  }
});

// KYC Identity Verification
router.get('/kyc', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [user] = await db
      .select({ kycStatus: users.kycStatus, country: users.country })
      .from(users)
      .where(eq(users.id, req.authUser!.id))
      .limit(1);
    const [submission] = await db
      .select()
      .from(kycSubmissions)
      .where(eq(kycSubmissions.userId, req.authUser!.id))
      .limit(1);

    const kycProviderConfigured = Boolean((process.env.KYC_PROVIDER_API_KEY || '').trim());
    return res.json({
      kycStatus: user?.kycStatus || 'unverified',
      kycProviderConfigured,
      kycProvider: (process.env.KYC_PROVIDER_NAME || '').trim() || 'none',
      submission: submission
        ? {
            country: submission.country,
            fullName: submission.fullName,
            dateOfBirth: submission.dateOfBirth,
            idType: submission.idType,
            idNumberMasked: submission.idNumberMasked,
            status: submission.status,
            reviewNote: submission.reviewNote,
            submittedAt: submission.submittedAt,
            reviewedAt: submission.reviewedAt,
          }
        : null,
    });
  } catch (error) {
    console.error('Get KYC error:', error);
    return res.status(500).json({ error: 'Unable to load identity verification status.' });
  }
});

const kycSubmitSchema = z.object({
  country: z.string().trim().min(2).max(64),
  fullName: z.string().trim().min(2).max(120),
  dateOfBirth: z.string().trim().min(4).max(32),
  idType: z.enum(['passport', 'national_id', 'drivers_license']),
  idNumber: z.string().trim().min(4).max(64),
  documentFrontRef: z.string().trim().min(2).max(200),
  selfieRef: z.string().trim().min(2).max(200),
});

router.post('/kyc', requireAuth, async (req: AuthRequest, res) => {
  const parsed = kycSubmitSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please complete all required identity verification fields.' });
  }

  const { country, fullName, dateOfBirth, idType, idNumber, documentFrontRef, selfieRef } = parsed.data;
  const cleanId = idNumber.replace(/\s+/g, '');
  const maskedId =
    cleanId.length <= 4 ? '****' : `${'*'.repeat(Math.max(2, cleanId.length - 4))}${cleanId.slice(-4)}`;
  const idHash = sha256Hex(`kyc:${req.authUser!.id}:${cleanId}`);
  const kycProviderConfigured = Boolean((process.env.KYC_PROVIDER_API_KEY || '').trim());
  const providerName = (process.env.KYC_PROVIDER_NAME || '').trim() || 'manual_compliance';
  const now = new Date();

  try {
    await db
      .insert(kycSubmissions)
      .values({
        userId: req.authUser!.id,
        country,
        fullName,
        dateOfBirth,
        idType,
        idNumberMasked: maskedId,
        idNumberHash: idHash,
        documentFrontRef: documentFrontRef.slice(0, 200),
        selfieRef: selfieRef.slice(0, 200),
        providerName,
        status: 'pending_review',
        reviewNote: kycProviderConfigured
          ? 'Submitted for automated KYC provider verification.'
          : 'Submitted for compliance review (automated KYC document provider not configured yet).',
        submittedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: kycSubmissions.userId,
        set: {
          country,
          fullName,
          dateOfBirth,
          idType,
          idNumberMasked: maskedId,
          idNumberHash: idHash,
          documentFrontRef: documentFrontRef.slice(0, 200),
          selfieRef: selfieRef.slice(0, 200),
          providerName,
          status: 'pending_review',
          reviewNote: kycProviderConfigured
            ? 'Submitted for automated KYC provider verification.'
            : 'Submitted for compliance review (automated KYC document provider not configured yet).',
          submittedAt: now,
          updatedAt: now,
        },
      });

    await db
      .update(users)
      .set({ kycStatus: 'pending', country, updatedAt: now })
      .where(eq(users.id, req.authUser!.id));

    await logSecurityEvent({
      userId: req.authUser!.id,
      eventType: 'kyc_submitted',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] || 'unknown',
      metadata: { idType, country, providerName, kycProviderConfigured },
    });

    return res.status(201).json({
      kycStatus: 'pending',
      status: 'pending_review',
      providerConfigured: kycProviderConfigured,
      message: kycProviderConfigured
        ? 'KYC submission received and queued for verification.'
        : 'KYC details saved as Pending Review. Automated document verification requires an active KYC provider.',
    });
  } catch (error) {
    console.error('Submit KYC error:', error);
    return res.status(500).json({ error: 'Unable to submit identity verification.' });
  }
});

// Withdrawal Address Whitelist
router.get('/whitelist', requireAuth, async (req: AuthRequest, res) => {
  try {
    const items = await db
      .select()
      .from(withdrawalWhitelistAddresses)
      .where(eq(withdrawalWhitelistAddresses.userId, req.authUser!.id))
      .orderBy(desc(withdrawalWhitelistAddresses.createdAt))
      .limit(50);
    return res.json({ addresses: items });
  } catch (error) {
    console.error('Whitelist list error:', error);
    return res.status(500).json({ error: 'Unable to load withdrawal address whitelist.' });
  }
});

const whitelistSchema = z.object({
  currency: z.string().trim().min(2).max(16),
  network: z.string().trim().min(2).max(32),
  label: z.string().trim().max(60).optional().default(''),
  address: z.string().trim().min(8).max(160),
  totpCode: z.string().trim().optional(),
});

router.post('/whitelist', requireAuth, async (req: AuthRequest, res) => {
  const parsed = whitelistSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please provide valid currency, network, and address.' });
  }
  try {
    const [user] = await db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1);
    if (user?.twoFactorEnabled && user.twoFactorSecret) {
      if (!parsed.data.totpCode || !verifyTotpCode(user.twoFactorSecret, parsed.data.totpCode)) {
        return res.status(403).json({ error: 'Valid 6-digit 2FA code required to add a whitelisted address.' });
      }
    }
    const [created] = await db
      .insert(withdrawalWhitelistAddresses)
      .values({
        userId: req.authUser!.id,
        currency: parsed.data.currency.toUpperCase(),
        network: parsed.data.network.toUpperCase(),
        label: parsed.data.label,
        address: parsed.data.address,
      })
      .returning();

    await logSecurityEvent({
      userId: req.authUser!.id,
      eventType: 'whitelist_address_added',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] || 'unknown',
      metadata: { currency: created.currency, network: created.network },
    });

    return res.status(201).json({ address: created });
  } catch (error) {
    console.error('Whitelist add error:', error);
    return res.status(500).json({ error: 'Unable to add whitelist address.' });
  }
});

router.delete('/whitelist/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid whitelist ID.' });
  }
  try {
    await db
      .delete(withdrawalWhitelistAddresses)
      .where(and(eq(withdrawalWhitelistAddresses.id, id), eq(withdrawalWhitelistAddresses.userId, req.authUser!.id)));
    return res.json({ ok: true });
  } catch (error) {
    console.error('Whitelist delete error:', error);
    return res.status(500).json({ error: 'Unable to remove whitelist address.' });
  }
});

export default router;
