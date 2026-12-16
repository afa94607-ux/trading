import { Router } from 'express';
import { z } from 'zod';
import { and, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { db, createPool } from '../../src/db/index.ts';
import {
  administrators,
  adminRoles,
  adminSessions,
  announcements,
  auditLogs,
  contractConfigurations,
  depositRecords,
  faqs,
  ledgerEntries,
  loanApplications,
  loanProducts,
  loans,
  marketDataCache,
  marketDataSources,
  notifications,
  orders,
  platformSettings,
  positions,
  practiceWallets,
  productCategories,
  products,
  repayments,
  riskControls,
  securityEvents,
  strategies,
  strategyOrders,
  supportTickets,
  tradingPairs,
  userAdminNotes,
  userLevels,
  userProfiles,
  users,
  withdrawalRecords,
  kycSubmissions,
  paymentMethodsConfig,
  localBankAccounts,
  khqrConfigs,
  usdtTrc20Configs,
  paymentQrImages,
} from '../../src/db/schema.ts';
import { addDec } from '../services/decimal.ts';
import {
  computeTotpCode,
  createRateLimiter,
  generateSecureToken,
  generateTotpSecret,
  hashPassword,
  sha256Hex,
  verifyPassword,
  verifyTotpCode,
} from '../security/crypto.ts';
import { getClientIp } from '../middleware/auth.ts';
import {
  type AdminRequest,
  recordAdminAudit,
  requireAdminAuth,
  requireAnyPermission,
  requirePermission,
} from '../middleware/adminAuth.ts';
import { ensurePlatformReferenceData } from '../services/platformBootstrap.ts';

const router = Router();

// Ensure reference metadata is initialized when DB is available
router.use(async (_req, _res, next) => {
  await ensurePlatformReferenceData();
  next();
});

// ============================================================================
// 1. ADMIN AUTHENTICATION & SECURE INITIAL SUPER ADMIN SETUP
// ============================================================================

router.get('/auth/setup-status', async (_req, res) => {
  try {
    const existing = await db.select({ id: administrators.id }).from(administrators).limit(1);
    return res.json({ initialized: existing.length > 0 });
  } catch {
    return res.status(503).json({ error: 'Database unavailable.', initialized: false });
  }
});

const adminLoginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyPrefix: 'admin_login',
});

const initialSetupSchema = z.object({
  username: z.string().min(3).max(40).regex(/^[a-zA-Z0-9_.-]+$/),
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

router.post('/auth/setup', async (req, res) => {
  const parsed = initialSetupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Username (3+ chars), valid email, and strong password (10+ chars) are required.',
    });
  }
  try {
    await ensurePlatformReferenceData();
    const existing = await db.select({ id: administrators.id }).from(administrators).limit(1);
    if (existing.length > 0) {
      return res.status(409).json({
        error: 'Super Administrator is already initialized. Please sign in.',
      });
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const [created] = await db
      .insert(administrators)
      .values({
        username: parsed.data.username.trim(),
        email: parsed.data.email.trim().toLowerCase(),
        passwordHash,
        roleCode: 'super_admin',
        isOwner: true,
        status: 'active',
      })
      .returning({
        id: administrators.id,
        username: administrators.username,
        email: administrators.email,
        roleCode: administrators.roleCode,
      });

    await recordAdminAudit({
      adminId: created.id,
      action: 'admin.initial_setup',
      resourceType: 'administrators',
      resourceId: String(created.id),
      newValue: { username: created.username, roleCode: created.roleCode },
      reason: 'Initial Super Administrator setup',
    });

    return res.status(201).json({
      ok: true,
      administrator: created,
    });
  } catch (err) {
    console.error('Admin setup error:', err);
    return res.status(500).json({ error: 'Failed to initialize Super Administrator.' });
  }
});

const adminLoginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
  totpCode: z.string().optional(),
});

router.post('/auth/login', adminLoginLimiter, async (req, res) => {
  const parsed = adminLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }
  const { username, password, totpCode } = parsed.data;
  const ip = getClientIp(req);

  try {
    const rows = await db
      .select()
      .from(administrators)
      .where(
        or(
          eq(administrators.username, username.trim()),
          eq(administrators.email, username.trim().toLowerCase())
        )
      )
      .limit(1);

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid administrator credentials.' });
    }
    const admin = rows[0];
    if (admin.status !== 'active') {
      return res.status(403).json({ error: 'This administrator account is disabled.' });
    }

    const ok = await verifyPassword(password, admin.passwordHash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid administrator credentials.' });
    }

    if (admin.twoFactorEnabled) {
      if (!totpCode || !admin.twoFactorSecret || !verifyTotpCode(admin.twoFactorSecret, totpCode)) {
        return res.status(401).json({
          error: 'Valid 6-digit two-factor authentication code is required.',
          requiresTwoFactor: true,
        });
      }
    }

    const token = `adm_${generateSecureToken(32)}`;
    const tokenHash = sha256Hex(token);
    const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000); // 12h

    await db.insert(adminSessions).values({
      adminId: admin.id,
      tokenHash,
      ipAddress: ip,
      userAgent: String(req.headers['user-agent'] || 'AdminBrowser').slice(0, 200),
      expiresAt,
    });

    await db
      .update(administrators)
      .set({ lastLoginAt: new Date(), lastLoginIp: ip, updatedAt: new Date() })
      .where(eq(administrators.id, admin.id));

    const roleRows = await db
      .select()
      .from(adminRoles)
      .where(eq(adminRoles.roleCode, admin.roleCode))
      .limit(1);
    const role = roleRows[0];

    await recordAdminAudit({
      adminId: admin.id,
      action: 'admin.login',
      resourceType: 'admin_sessions',
      resourceId: String(admin.id),
      newValue: { ip },
      reason: 'Administrator sign-in',
    });

    return res.json({
      token,
      expiresAt: expiresAt.toISOString(),
      administrator: {
        id: admin.id,
        username: admin.username,
        email: admin.email,
        roleCode: admin.roleCode,
        roleName: role?.name || admin.roleCode,
        isOwner: Boolean(admin.isOwner),
        permissions: role ? JSON.parse(role.permissionsJson) : [],
        twoFactorEnabled: admin.twoFactorEnabled,
      },
    });
  } catch (err) {
    console.error('Admin login error:', err);
    return res.status(500).json({ error: 'Administrator login failed.' });
  }
});

router.post('/auth/logout', requireAdminAuth, async (req: AdminRequest, res) => {
  if (req.adminUser?.sessionId) {
    await db
      .update(adminSessions)
      .set({ revokedAt: new Date() })
      .where(eq(adminSessions.id, req.adminUser.sessionId));
    await recordAdminAudit({
      adminId: req.adminUser.id,
      action: 'admin.logout',
      resourceType: 'admin_sessions',
      resourceId: String(req.adminUser.sessionId),
    });
  }
  return res.json({ ok: true });
});

router.get('/auth/me', requireAdminAuth, (req: AdminRequest, res) => {
  return res.json({ administrator: req.adminUser });
});

router.post('/auth/reset-password', requireAdminAuth, async (req: AdminRequest, res) => {
  const schema = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(10).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'New password must be at least 10 characters.' });
  }
  const [admin] = await db
    .select()
    .from(administrators)
    .where(eq(administrators.id, req.adminUser!.id))
    .limit(1);
  if (!admin || !(await verifyPassword(parsed.data.currentPassword, admin.passwordHash))) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }
  const newHash = await hashPassword(parsed.data.newPassword);
  await db
    .update(administrators)
    .set({ passwordHash: newHash, updatedAt: new Date() })
    .where(eq(administrators.id, admin.id));
  await recordAdminAudit({
    adminId: admin.id,
    action: 'admin.password_reset',
    resourceType: 'administrators',
    resourceId: String(admin.id),
    reason: 'Self-service password update',
  });
  return res.json({ ok: true });
});

router.post('/auth/2fa/setup', requireAdminAuth, async (req: AdminRequest, res) => {
  const secret = generateTotpSecret();
  await db
    .update(administrators)
    .set({ twoFactorSecret: secret, updatedAt: new Date() })
    .where(eq(administrators.id, req.adminUser!.id));
  const otpauthUrl = `otpauth://totp/AurexAdmin:${encodeURIComponent(req.adminUser!.username)}?secret=${secret}&issuer=AurexAdmin`;
  return res.json({ secret, otpauthUrl, sampleCode: computeTotpCode(secret) });
});

router.post('/auth/2fa/verify', requireAdminAuth, async (req: AdminRequest, res) => {
  const code = String(req.body?.code || '');
  const [admin] = await db
    .select()
    .from(administrators)
    .where(eq(administrators.id, req.adminUser!.id))
    .limit(1);
  if (!admin?.twoFactorSecret || !verifyTotpCode(admin.twoFactorSecret, code)) {
    return res.status(400).json({ error: 'Invalid verification code.' });
  }
  await db
    .update(administrators)
    .set({ twoFactorEnabled: true, updatedAt: new Date() })
    .where(eq(administrators.id, admin.id));
  await recordAdminAudit({
    adminId: admin.id,
    action: 'admin.2fa_enabled',
    resourceType: 'administrators',
    resourceId: String(admin.id),
  });
  return res.json({ ok: true, twoFactorEnabled: true });
});

// ============================================================================
// 2. DASHBOARD (Real SQL Aggregations Only)
// ============================================================================

router.get(
  '/dashboard',
  requireAdminAuth,
  requireAnyPermission([
    'dashboard.platform.read',
    'dashboard.users.read',
    'dashboard.finance.read',
    'dashboard.risk.read',
    'dashboard.compliance.read',
    'dashboard.support.read',
    'dashboard.audit.read',
  ]),
  async (req: AdminRequest, res) => {
  try {
    const pool = createPool();
    let dbConnected = true;
    try {
      await pool.query('SELECT 1');
    } catch {
      dbConnected = false;
    }

    const [
      userCounts,
      depositStats,
      withdrawalStats,
      orderStats,
      positionStats,
      loanStats,
      ticketCounts,
    ] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*)::int AS total_users,
          COUNT(*) FILTER (WHERE status = 'active')::int AS active_users,
          COUNT(*) FILTER (WHERE kyc_status = 'pending')::int AS pending_kyc
        FROM users
      `),
      pool.query(`
        SELECT
          COALESCE(SUM(amount) FILTER (WHERE status IN ('completed', 'verified')), 0)::text AS total_verified_deposits,
          COALESCE(SUM(amount) FILTER (WHERE status IN ('completed', 'verified') AND created_at >= CURRENT_DATE), 0)::text AS today_verified_deposits,
          COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_deposits
        FROM deposit_records
      `),
      pool.query(`
        SELECT
          COALESCE(SUM(amount) FILTER (WHERE status = 'completed'), 0)::text AS total_completed_withdrawals,
          COALESCE(SUM(amount) FILTER (WHERE status = 'completed' AND created_at >= CURRENT_DATE), 0)::text AS today_completed_withdrawals,
          COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_withdrawals
        FROM withdrawal_records
      `),
      pool.query(`
        SELECT
          COALESCE(SUM(notional_amount), 0)::text AS total_trading_volume,
          COALESCE(SUM(fee_amount), 0)::text AS total_collected_fees
        FROM orders
      `),
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'open')::int AS open_positions,
          COUNT(*) FILTER (WHERE status <> 'open')::int AS completed_positions,
          COALESCE(SUM(realized_pnl), 0)::text AS realized_pnl,
          COALESCE(SUM(margin_used) FILTER (WHERE status = 'open'), 0)::text AS platform_exposure
        FROM positions
      `),
      pool.query(`
        SELECT COALESCE(SUM(outstanding_principal), 0)::text AS outstanding_loan_principal FROM loans WHERE status = 'active'
      `),
      pool.query(`SELECT COUNT(*) FILTER (WHERE status = 'open')::int AS open_tickets FROM support_tickets`),
    ]);

    const u = userCounts.rows[0] || {};
    const d = depositStats.rows[0] || {};
    const w = withdrawalStats.rows[0] || {};
    const o = orderStats.rows[0] || {};
    const p = positionStats.rows[0] || {};
    const l = loanStats.rows[0] || {};
    const t = ticketCounts.rows[0] || {};

    return res.json({
      timezone: String(req.query.timezone || 'UTC'),
      totalRegisteredUsers: u.total_users ?? 0,
      activeUsers: u.active_users ?? 0,
      pendingIdentityVerification: u.pending_kyc ?? 0,
      totalVerifiedDeposits: d.total_verified_deposits ?? '0',
      todayVerifiedDeposits: d.today_verified_deposits ?? '0',
      totalCompletedWithdrawals: w.total_completed_withdrawals ?? '0',
      todayCompletedWithdrawals: w.today_completed_withdrawals ?? '0',
      pendingFinancialReviews: (d.pending_deposits ?? 0) + (w.pending_withdrawals ?? 0),
      totalTradingVolume: o.total_trading_volume ?? '0',
      totalCollectedTradingFees: o.total_collected_fees ?? '0',
      totalOpenPositions: p.open_positions ?? 0,
      totalCompletedPositions: p.completed_positions ?? 0,
      realizedPnl: p.realized_pnl ?? '0',
      unrealizedPnl: '0.00000000',
      platformExposure: p.platform_exposure ?? '0',
      outstandingLoanPrincipal: l.outstanding_loan_principal ?? '0',
      openSupportTickets: t.open_tickets ?? 0,
      backendApiStatus: 'online',
      databaseStatus: dbConnected ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Dashboard aggregation error:', err);
    return res.status(500).json({ error: 'Failed to load dashboard statistics.' });
  }
});

// ============================================================================
// 3. USER MANAGEMENT
// ============================================================================

router.get(
  '/users',
  requireAdminAuth,
  requireAnyPermission(['users.read', 'compliance.verifications.read', 'users.support.read']),
  async (req, res) => {
  const search = String(req.query.search || '').trim();
  const limit = Math.min(Number(req.query.limit || 50), 200);
  const offset = Math.max(Number(req.query.offset || 0), 0);

  const rows = await db
    .select({
      id: users.id,
      uid: users.uid,
      accountNumber: users.accountNumber,
      email: users.email,
      phone: users.phone,
      emailVerified: users.emailVerified,
      phoneVerified: users.phoneVerified,
      twoFactorEnabled: users.twoFactorEnabled,
      country: users.country,
      role: users.role,
      status: users.status,
      kycStatus: users.kycStatus,
      levelCode: users.levelCode,
      lastLoginAt: users.lastLoginAt,
      createdAt: users.createdAt,
      displayName: userProfiles.displayName,
    })
    .from(users)
    .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
    .where(
      search
        ? or(
            ilike(users.email, `%${search}%`),
            ilike(users.accountNumber, `%${search}%`),
            ilike(users.uid, `%${search}%`)
          )
        : undefined
    )
    .orderBy(desc(users.createdAt))
    .limit(limit)
    .offset(offset);

  return res.json({ users: rows, limit, offset });
});

router.get(
  '/users/levels',
  requireAdminAuth,
  requireAnyPermission(['users.levels.read', 'users.read']),
  async (_req, res) => {
  const levels = await db.select().from(userLevels).orderBy(userLevels.id);
  return res.json({ levels });
});

router.get(
  '/users/:id',
  requireAdminAuth,
  requireAnyPermission(['users.read', 'compliance.verifications.read', 'users.support.read']),
  async (req, res) => {
  const userId = Number(req.params.id);
  if (!Number.isInteger(userId)) return res.status(400).json({ error: 'Invalid user ID.' });

  const [userRow] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!userRow) return res.status(404).json({ error: 'User not found.' });

  const [profile, wallets, userOrders, userPositions, userDeposits, userWithdrawals, notes, secEvents, kycRows] =
    await Promise.all([
      db.select().from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1),
      db.select().from(practiceWallets).where(eq(practiceWallets.userId, userId)),
      db.select().from(orders).where(eq(orders.userId, userId)).orderBy(desc(orders.createdAt)).limit(50),
      db.select().from(positions).where(eq(positions.userId, userId)).orderBy(desc(positions.openedAt)).limit(50),
      db.select().from(depositRecords).where(eq(depositRecords.userId, userId)).orderBy(desc(depositRecords.createdAt)).limit(50),
      db.select().from(withdrawalRecords).where(eq(withdrawalRecords.userId, userId)).orderBy(desc(withdrawalRecords.createdAt)).limit(50),
      db.select().from(userAdminNotes).where(eq(userAdminNotes.userId, userId)).orderBy(desc(userAdminNotes.createdAt)),
      db.select().from(securityEvents).where(eq(securityEvents.userId, userId)).orderBy(desc(securityEvents.createdAt)).limit(50),
      db.select().from(kycSubmissions).where(eq(kycSubmissions.userId, userId)).limit(1),
    ]);

  const { passwordHash: _pw, twoFactorSecret: _tfa, ...safeUser } = userRow;
  const kycSub = kycRows[0]
    ? {
        country: kycRows[0].country,
        fullName: kycRows[0].fullName,
        dateOfBirth: kycRows[0].dateOfBirth,
        idType: kycRows[0].idType,
        idNumberMasked: kycRows[0].idNumberMasked,
        providerName: kycRows[0].providerName,
        status: kycRows[0].status,
        reviewNote: kycRows[0].reviewNote,
        submittedAt: kycRows[0].submittedAt,
        reviewedAt: kycRows[0].reviewedAt,
      }
    : null;
  return res.json({
    user: safeUser,
    profile: profile[0] || null,
    kycSubmission: kycSub,
    wallets,
    orders: userOrders,
    positions: userPositions,
    deposits: userDeposits,
    withdrawals: userWithdrawals,
    notes,
    securityEvents: secEvents,
  });
});

router.patch(
  '/users/:id',
  requireAdminAuth,
  requireAnyPermission(['users.update', 'users.security.manage', 'compliance.verifications.review']),
  async (req: AdminRequest, res) => {
  const userId = Number(req.params.id);
  const schema = z.object({
    levelCode: z.string().optional(),
    kycStatus: z.enum(['unverified', 'pending', 'verified', 'rejected', 'additional_info_required']).optional(),
    status: z.enum(['active', 'restricted', 'suspended']).optional(),
    reason: z.string().min(2).max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid user update payload.' });

  const [prev] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!prev) return res.status(404).json({ error: 'User not found.' });

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.levelCode) updates.levelCode = parsed.data.levelCode;
  if (parsed.data.kycStatus) updates.kycStatus = parsed.data.kycStatus;
  if (parsed.data.status) updates.status = parsed.data.status;

  const [updated] = await db.update(users).set(updates).where(eq(users.id, userId)).returning({
    id: users.id,
    email: users.email,
    status: users.status,
    kycStatus: users.kycStatus,
    levelCode: users.levelCode,
  });

  if (parsed.data.kycStatus) {
    const kycSubmissionStatus =
      parsed.data.kycStatus === 'verified'
        ? 'approved'
        : parsed.data.kycStatus === 'pending'
        ? 'pending_review'
        : parsed.data.kycStatus === 'rejected'
        ? 'rejected'
        : parsed.data.kycStatus === 'additional_info_required'
        ? 'additional_info_required'
        : 'not_submitted';
    await db
      .update(kycSubmissions)
      .set({
        status: kycSubmissionStatus,
        reviewerAdminId: req.adminUser!.id,
        reviewNote: parsed.data.reason || '',
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(kycSubmissions.userId, userId));
  }

  if (parsed.data.status && parsed.data.status !== prev.status) {
    await db.insert(securityEvents).values({
      userId,
      eventType: `admin_account_${parsed.data.status}`,
      ipAddress: getClientIp(req),
      userAgent: 'Admin Panel',
      metadataJson: JSON.stringify({ reason: parsed.data.reason || '', adminId: req.adminUser!.id }),
    });
  }

  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'user.update',
    resourceType: 'users',
    resourceId: String(userId),
    previousValue: { status: prev.status, kycStatus: prev.kycStatus, levelCode: prev.levelCode },
    newValue: updated,
    reason: parsed.data.reason || 'Administrative user update',
  });

  return res.json({ user: updated });
});

router.post(
  '/users/:id/note',
  requireAdminAuth,
  requireAnyPermission(['users.update', 'compliance.verifications.review']),
  async (req: AdminRequest, res) => {
  const userId = Number(req.params.id);
  const note = String(req.body?.note || '').trim();
  if (!note) return res.status(400).json({ error: 'Note text is required.' });
  const [created] = await db
    .insert(userAdminNotes)
    .values({ userId, adminId: req.adminUser!.id, note })
    .returning();
  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'user.add_note',
    resourceType: 'users',
    resourceId: String(userId),
    newValue: { note },
  });
  return res.status(201).json({ note: created });
});

// ============================================================================
// 4. PRODUCT & CATEGORY MANAGEMENT (Syncs to Trading Page)
// ============================================================================

router.get('/products', requireAdminAuth, requirePermission('products.read'), async (_req, res) => {
  const [cats, prods] = await Promise.all([
    db.select().from(productCategories).orderBy(productCategories.displayOrder),
    db.select().from(products).orderBy(products.displayOrder),
  ]);
  return res.json({ categories: cats, products: prods });
});

router.patch('/products/:id', requireAdminAuth, requirePermission('products.update'), async (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    displayName: z.string().min(1).max(80).optional(),
    displayOrder: z.number().int().min(0).optional(),
    homepageVisible: z.boolean().optional(),
    tradingEnabled: z.boolean().optional(),
    minOrderAmount: z.string().optional(),
    maxOrderAmount: z.string().optional(),
    feeRate: z.string().optional(),
    scheduleJson: z.string().optional(),
    reason: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid product configuration.' });

  const [prev] = await db.select().from(products).where(eq(products.id, id)).limit(1);
  if (!prev) return res.status(404).json({ error: 'Product not found.' });

  const { reason, ...fields } = parsed.data;
  const [updated] = await db
    .update(products)
    .set({ ...fields, updatedAt: new Date() })
    .where(eq(products.id, id))
    .returning();

  // Keep trading_pairs synchronized with Trading Page
  if (fields.tradingEnabled !== undefined || fields.minOrderAmount !== undefined) {
    await db
      .update(tradingPairs)
      .set({
        ...(fields.tradingEnabled !== undefined ? { isActive: fields.tradingEnabled } : {}),
        ...(fields.minOrderAmount !== undefined ? { minOrderSize: fields.minOrderAmount } : {}),
      })
      .where(eq(tradingPairs.symbol, prev.symbol));
  }

  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'product.update',
    resourceType: 'products',
    resourceId: prev.symbol,
    previousValue: prev,
    newValue: updated,
    reason: reason || 'Product configuration update',
  });

  return res.json({ product: updated });
});

// ============================================================================
// 5. CONTRACT CONFIGURATION, ORDERS, POSITIONS & SETTLEMENTS
// ============================================================================

router.get('/contracts', requireAdminAuth, requirePermission('contracts.read'), async (_req, res) => {
  const rows = await db
    .select()
    .from(contractConfigurations)
    .orderBy(desc(contractConfigurations.effectiveFrom));
  return res.json({ contracts: rows });
});

router.post('/contracts', requireAdminAuth, requirePermission('contracts.configure'), async (req: AdminRequest, res) => {
  const schema = z.object({
    symbol: z.string().min(1),
    contractType: z.enum(['delivery', 'perpetual', 'usdt_m']),
    durationsJson: z.string().default('[60,120,180,300]'),
    minOrderAmount: z.string(),
    maxOrderAmount: z.string(),
    maxLeverage: z.number().int().min(1).max(125),
    initialMarginRate: z.string(),
    maintenanceMarginRate: z.string(),
    feeRate: z.string(),
    positionLimit: z.string(),
    reason: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid contract configuration.' });

  const existing = await db
    .select()
    .from(contractConfigurations)
    .where(
      and(
        eq(contractConfigurations.symbol, parsed.data.symbol),
        eq(contractConfigurations.contractType, parsed.data.contractType)
      )
    )
    .orderBy(desc(contractConfigurations.version))
    .limit(1);

  const nextVersion = existing.length > 0 ? existing[0].version + 1 : 1;
  await db
    .update(contractConfigurations)
    .set({ isActive: false })
    .where(
      and(
        eq(contractConfigurations.symbol, parsed.data.symbol),
        eq(contractConfigurations.contractType, parsed.data.contractType)
      )
    );

  const { reason, ...fields } = parsed.data;
  const [created] = await db
    .insert(contractConfigurations)
    .values({
      ...fields,
      version: nextVersion,
      settlementSource: 'independent_market_feed',
      isActive: true,
      createdByAdminId: req.adminUser!.id,
    })
    .returning();

  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'contract.version_created',
    resourceType: 'contract_configurations',
    resourceId: `${created.symbol}:${created.version}`,
    previousValue: existing[0] || null,
    newValue: created,
    reason: reason || 'Prospective contract configuration update',
  });

  return res.status(201).json({ contract: created });
});

router.get('/orders', requireAdminAuth, requirePermission('orders.read'), async (req, res) => {
  const limit = Math.min(Number(req.query.limit || 100), 300);
  const rows = await db.select().from(orders).orderBy(desc(orders.createdAt)).limit(limit);
  return res.json({ orders: rows });
});

router.get('/positions', requireAdminAuth, requirePermission('positions.read'), async (req, res) => {
  const status = String(req.query.status || '').trim();
  const limit = Math.min(Number(req.query.limit || 100), 300);
  const rows = await db
    .select()
    .from(positions)
    .where(status ? eq(positions.status, status) : undefined)
    .orderBy(desc(positions.openedAt))
    .limit(limit);
  return res.json({ positions: rows });
});

router.get('/settlements', requireAdminAuth, requirePermission('settlements.read'), async (req, res) => {
  const limit = Math.min(Number(req.query.limit || 100), 300);
  const pool = createPool();
  const result = await pool.query(
    `SELECT * FROM contract_settlements ORDER BY settled_at DESC LIMIT $1`,
    [limit]
  );
  return res.json({ settlements: result.rows });
});

// ============================================================================
// 6. SMART TRADING STRATEGIES
// ============================================================================

router.get('/strategies', requireAdminAuth, requirePermission('smart.read'), async (_req, res) => {
  const [list, stratOrders] = await Promise.all([
    db.select().from(strategies).orderBy(desc(strategies.createdAt)),
    db.select().from(strategyOrders).orderBy(desc(strategyOrders.createdAt)).limit(100),
  ]);
  return res.json({ strategies: list, strategyOrders: stratOrders });
});

router.post('/strategies', requireAdminAuth, requirePermission('smart.write'), async (req: AdminRequest, res) => {
  const schema = z.object({
    strategyCode: z.string().min(2).max(40),
    name: z.string().min(2).max(80),
    symbol: z.string().min(2),
    strategyType: z.string().default('grid'),
    configJson: z.string().default('{}'),
    isEnabled: z.boolean().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid strategy configuration.' });
  const [created] = await db.insert(strategies).values(parsed.data).returning();
  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'strategy.create',
    resourceType: 'strategies',
    resourceId: created.strategyCode,
    newValue: created,
  });
  return res.status(201).json({ strategy: created });
});

// ============================================================================
// 7. RISK MANAGEMENT
// ============================================================================

router.get('/risk-controls', requireAdminAuth, requirePermission('risk.read'), async (_req, res) => {
  const rows = await db.select().from(riskControls).orderBy(desc(riskControls.createdAt));
  return res.json({ riskControls: rows });
});

router.post('/risk-controls', requireAdminAuth, requirePermission('risk.settings.manage'), async (req: AdminRequest, res) => {
  const schema = z.object({
    scope: z.enum(['global', 'market', 'account']).default('market'),
    targetSymbol: z.string().default('ALL'),
    controlType: z.enum([
      'order_halt',
      'max_order_size',
      'max_position_size',
      'exposure_limit',
      'circuit_breaker',
      'stale_data_guard',
      'maintenance',
    ]),
    ruleValue: z.string().default(''),
    reason: z.string().min(3).max(500),
    approvalStatus: z.enum(['pending', 'approved']).default('approved'),
    status: z.enum(['active', 'inactive']).default('active'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid risk control configuration.' });

  const controlCode = `RC-${Date.now().toString(36).toUpperCase()}`;
  const [created] = await db
    .insert(riskControls)
    .values({
      controlCode,
      ...parsed.data,
      createdByAdminId: req.adminUser!.id,
    })
    .returning();

  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'risk_control.create',
    resourceType: 'risk_controls',
    resourceId: controlCode,
    newValue: created,
    reason: parsed.data.reason,
    approvalStatus: parsed.data.approvalStatus,
  });

  return res.status(201).json({ riskControl: created });
});

router.patch('/risk-controls/:id', requireAdminAuth, requirePermission('risk.settings.manage'), async (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  const status = req.body?.status === 'inactive' ? 'inactive' : 'active';
  const [prev] = await db.select().from(riskControls).where(eq(riskControls.id, id)).limit(1);
  if (!prev) return res.status(404).json({ error: 'Risk control not found.' });
  const [updated] = await db.update(riskControls).set({ status }).where(eq(riskControls.id, id)).returning();
  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'risk_control.toggle',
    resourceType: 'risk_controls',
    resourceId: prev.controlCode,
    previousValue: { status: prev.status },
    newValue: { status: updated.status },
    reason: String(req.body?.reason || 'Risk control status update'),
  });
  return res.json({ riskControl: updated });
});

// ============================================================================
// 8. FINANCIAL MANAGEMENT & LOANS
// ============================================================================

router.get(
  '/deposits',
  requireAdminAuth,
  requireAnyPermission(['finance.deposits.read', 'finance.reports.read']),
  async (req, res) => {
  const search = String(req.query.search || '').trim();
  const method = String(req.query.method || '').trim();
  const status = String(req.query.status || '').trim();
  const from = String(req.query.from || '').trim();
  const to = String(req.query.to || '').trim();

  const conditions: any[] = [];
  if (method) conditions.push(eq(depositRecords.method, method));
  if (status) conditions.push(eq(depositRecords.status, status));
  if (from && !Number.isNaN(Date.parse(from))) conditions.push(gte(depositRecords.createdAt, new Date(from)));
  if (to && !Number.isNaN(Date.parse(to))) {
    const end = new Date(to);
    end.setHours(23, 59, 59, 999);
    conditions.push(lte(depositRecords.createdAt, end));
  }
  if (search) {
    conditions.push(
      or(
        ilike(depositRecords.recordCode, `%${search}%`),
        ilike(depositRecords.referenceNote, `%${search}%`),
        ilike(users.email, `%${search}%`),
        ilike(users.accountNumber, `%${search}%`),
        ilike(userProfiles.displayName, `%${search}%`)
      )
    );
  }

  const rows = await db
    .select({
      id: depositRecords.id,
      recordCode: depositRecords.recordCode,
      userId: depositRecords.userId,
      playerEmail: users.email,
      playerAccountNumber: users.accountNumber,
      playerName: userProfiles.displayName,
      method: depositRecords.method,
      currency: depositRecords.currency,
      network: depositRecords.network,
      country: depositRecords.country,
      bankCode: depositRecords.bankCode,
      proofRef: depositRecords.proofRef,
      amount: depositRecords.amount,
      approvedAmount: depositRecords.approvedAmount,
      referenceNote: depositRecords.referenceNote,
      status: depositRecords.status,
      mode: depositRecords.mode,
      rejectionReason: depositRecords.rejectionReason,
      reviewedByAdminId: depositRecords.reviewedByAdminId,
      reviewerUsername: administrators.username,
      reviewedAt: depositRecords.reviewedAt,
      completedAt: depositRecords.completedAt,
      creditedAt: depositRecords.creditedAt,
      verifiedAt: depositRecords.verifiedAt,
      verificationNote: depositRecords.verificationNote,
      createdAt: depositRecords.createdAt,
    })
    .from(depositRecords)
    .leftJoin(users, eq(depositRecords.userId, users.id))
    .leftJoin(userProfiles, eq(depositRecords.userId, userProfiles.userId))
    .leftJoin(administrators, eq(depositRecords.reviewedByAdminId, administrators.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(depositRecords.createdAt))
    .limit(200);
  return res.json({ deposits: rows });
});

router.get(
  '/withdrawals',
  requireAdminAuth,
  requireAnyPermission(['finance.withdrawals.read', 'finance.reports.read']),
  async (_req, res) => {
  const rows = await db
    .select({
      id: withdrawalRecords.id,
      recordCode: withdrawalRecords.recordCode,
      userId: withdrawalRecords.userId,
      playerEmail: users.email,
      playerName: userProfiles.displayName,
      method: withdrawalRecords.method,
      currency: withdrawalRecords.currency,
      network: withdrawalRecords.network,
      country: withdrawalRecords.country,
      bankCode: withdrawalRecords.bankCode,
      accountName: withdrawalRecords.accountName,
      destinationAddress: withdrawalRecords.destinationAddress,
      amount: withdrawalRecords.amount,
      feeAmount: withdrawalRecords.feeAmount,
      netAmount: withdrawalRecords.netAmount,
      status: withdrawalRecords.status,
      mode: withdrawalRecords.mode,
      createdAt: withdrawalRecords.createdAt,
    })
    .from(withdrawalRecords)
    .leftJoin(users, eq(withdrawalRecords.userId, users.id))
    .leftJoin(userProfiles, eq(withdrawalRecords.userId, userProfiles.userId))
    .orderBy(desc(withdrawalRecords.createdAt))
    .limit(200);
  return res.json({ withdrawals: rows });
});

const IMAGE_DATA_URL_RE = /^(|\/api\/public\/qr-images\/\d+|https:\/\/.+|data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+)$/i;

router.post(
  '/qr-images',
  requireAdminAuth,
  requireAnyPermission(['finance.transactions.review', 'settings.platform.write']),
  async (req: AdminRequest, res) => {
  const schema = z.object({
    dataUrl: z.string().trim().min(20).max(7_500_000),
    fileName: z.string().trim().max(120).optional().default('khqr.png'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid image upload payload.' });
  }
  const match = parsed.data.dataUrl.match(/^data:(image\/(png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    return res.status(400).json({ error: 'Unsupported image format. Upload PNG, JPG, JPEG, or WebP.' });
  }
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64Data = match[3];
  const byteSize = Buffer.byteLength(base64Data, 'base64');
  if (byteSize <= 0 || byteSize > 5 * 1024 * 1024) {
    return res.status(400).json({ error: 'Image file size must be between 1 byte and 5 MB.' });
  }

  const [created] = await db
    .insert(paymentQrImages)
    .values({
      mimeType,
      fileName: parsed.data.fileName.slice(0, 120),
      byteSize,
      dataBase64: base64Data,
      uploadedByAdminId: req.adminUser!.id,
    })
    .returning({ id: paymentQrImages.id, mimeType: paymentQrImages.mimeType, byteSize: paymentQrImages.byteSize });

  const imageUrl = `/api/public/qr-images/${created.id}`;
  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'qr_image.upload',
    resourceType: 'payment_qr_images',
    resourceId: String(created.id),
    newValue: { imageUrl, mimeType, byteSize },
  });

  return res.status(201).json({ id: created.id, imageUrl, mimeType, byteSize });
});

router.get(
  '/payment-management',
  requireAdminAuth,
  requireAnyPermission(['finance.deposits.read', 'finance.withdrawals.read', 'finance.reports.read', 'settings.platform.read']),
  async (_req, res) => {
  const [methods, localBanks, khqrRows, usdtRows] = await Promise.all([
    db.select().from(paymentMethodsConfig).orderBy(paymentMethodsConfig.id),
    db.select().from(localBankAccounts).orderBy(localBankAccounts.countryCode, localBankAccounts.id),
    db.select().from(khqrConfigs).orderBy(khqrConfigs.id).limit(1),
    db.select().from(usdtTrc20Configs).orderBy(usdtTrc20Configs.id).limit(1),
  ]);
  const sandboxMode = process.env.PAYMENT_SANDBOX_MODE === 'true';
  const localBankProviderConnected =
    sandboxMode ||
    Boolean((process.env.KHQR_PROVIDER_API_KEY || '').trim() && (process.env.KHQR_MERCHANT_ACCOUNT || '').trim());
  const usdtTrc20ProviderConnected =
    Boolean((process.env.CUSTODY_PROVIDER_API_KEY || '').trim() && /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test((process.env.USDT_TRC20_DEPOSIT_ADDRESS || '').trim()));

  return res.json({
    paymentMethods: methods,
    localBanks,
    khqr: khqrRows[0] || null,
    usdtTrc20: usdtRows[0] || null,
    providers: {
      sandboxMode,
      localBankProviderConnected,
      usdtTrc20ProviderConnected,
    },
  });
});

const localBankSchema = z.object({
  countryCode: z.string().trim().min(2).max(16).default('KH'),
  bankName: z.string().trim().min(2).max(100),
  bankLogoUrl: z.string().trim().max(400).optional().default(''),
  accountHolderName: z.string().trim().min(2).max(120),
  accountNumber: z.string().trim().min(3).max(80),
  branch: z.string().trim().max(120).optional().default(''),
  instructions: z.string().trim().max(600).optional().default(''),
  qrImageData: z.string().trim().max(3_000_000).optional().default(''),
  minDeposit: z.number().positive().default(10),
  maxDeposit: z.number().positive().default(50000),
  status: z.enum(['active', 'inactive']).default('inactive'),
});

router.post(
  '/local-banks',
  requireAdminAuth,
  requireAnyPermission(['finance.transactions.review', 'settings.platform.write']),
  async (req: AdminRequest, res) => {
  const parsed = localBankSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please complete all required bank fields.' });
  const d = parsed.data;
  if (!IMAGE_DATA_URL_RE.test(d.qrImageData)) {
    return res.status(400).json({ error: 'Invalid QR image format (PNG, JPEG, or WebP required).' });
  }
  if (d.minDeposit > d.maxDeposit) {
    return res.status(400).json({ error: 'Minimum deposit cannot exceed maximum deposit.' });
  }
  const [created] = await db
    .insert(localBankAccounts)
    .values({
      countryCode: d.countryCode.toUpperCase(),
      bankName: d.bankName,
      bankLogoUrl: d.bankLogoUrl,
      accountHolderName: d.accountHolderName,
      accountNumber: d.accountNumber,
      branch: d.branch,
      instructions: d.instructions,
      qrImageData: d.qrImageData,
      minDeposit: d.minDeposit.toFixed(8),
      maxDeposit: d.maxDeposit.toFixed(8),
      status: d.status,
    })
    .returning();

  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'local_bank.create',
    resourceType: 'local_bank_accounts',
    resourceId: String(created.id),
    newValue: { countryCode: created.countryCode, bankName: created.bankName, status: created.status },
  });
  return res.status(201).json({ bank: created });
});

router.patch(
  '/local-banks/:id',
  requireAdminAuth,
  requireAnyPermission(['finance.transactions.review', 'settings.platform.write']),
  async (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid bank ID.' });
  const parsed = localBankSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid bank update payload.' });
  const [prev] = await db.select().from(localBankAccounts).where(eq(localBankAccounts.id, id)).limit(1);
  if (!prev) return res.status(404).json({ error: 'Bank configuration not found.' });
  const d = parsed.data;
  if (d.qrImageData !== undefined && !IMAGE_DATA_URL_RE.test(d.qrImageData)) {
    return res.status(400).json({ error: 'Invalid QR image format.' });
  }
  const [updated] = await db
    .update(localBankAccounts)
    .set({
      countryCode: d.countryCode ? d.countryCode.toUpperCase() : prev.countryCode,
      bankName: d.bankName ?? prev.bankName,
      bankLogoUrl: d.bankLogoUrl ?? prev.bankLogoUrl,
      accountHolderName: d.accountHolderName ?? prev.accountHolderName,
      accountNumber: d.accountNumber ?? prev.accountNumber,
      branch: d.branch ?? prev.branch,
      instructions: d.instructions ?? prev.instructions,
      qrImageData: d.qrImageData ?? prev.qrImageData,
      minDeposit: d.minDeposit !== undefined ? d.minDeposit.toFixed(8) : prev.minDeposit,
      maxDeposit: d.maxDeposit !== undefined ? d.maxDeposit.toFixed(8) : prev.maxDeposit,
      status: d.status ?? prev.status,
      updatedAt: new Date(),
    })
    .where(eq(localBankAccounts.id, id))
    .returning();
  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'local_bank.update',
    resourceType: 'local_bank_accounts',
    resourceId: String(id),
    previousValue: { status: prev.status, bankName: prev.bankName },
    newValue: { status: updated.status, bankName: updated.bankName },
  });
  return res.json({ bank: updated });
});

router.delete(
  '/local-banks/:id',
  requireAdminAuth,
  requireAnyPermission(['finance.transactions.review', 'settings.platform.write']),
  async (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid bank ID.' });
  const [deleted] = await db.delete(localBankAccounts).where(eq(localBankAccounts.id, id)).returning();
  if (!deleted) return res.status(404).json({ error: 'Bank configuration not found.' });
  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'local_bank.delete',
    resourceType: 'local_bank_accounts',
    resourceId: String(id),
    previousValue: { bankName: deleted.bankName, countryCode: deleted.countryCode },
  });
  return res.json({ ok: true });
});

router.patch(
  '/khqr',
  requireAdminAuth,
  requireAnyPermission(['finance.transactions.review', 'settings.platform.write']),
  async (req: AdminRequest, res) => {
  const schema = z.object({
    merchantName: z.string().trim().min(2).max(120),
    bankName: z.string().trim().max(120).optional().default(''),
    countryCode: z.string().trim().min(2).max(16).optional().default('KH'),
    merchantAccountId: z.string().trim().max(120).optional().default(''),
    currency: z.enum(['USD', 'KHR']).default('USD'),
    qrImageData: z.string().trim().max(7_500_000).optional().default(''),
    instructions: z.string().trim().max(600).optional().default(''),
    minDeposit: z.number().positive().default(10),
    maxDeposit: z.number().positive().default(50000),
    status: z.enum(['active', 'inactive']).default('inactive'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please complete all required KHQR fields.' });
  const d = parsed.data;
  if (d.minDeposit > d.maxDeposit) {
    return res.status(400).json({ error: 'Minimum deposit cannot exceed maximum deposit.' });
  }
  if (!IMAGE_DATA_URL_RE.test(d.qrImageData)) {
    return res.status(400).json({ error: 'Invalid KHQR image format (PNG, JPG, JPEG, or WebP required).' });
  }
  const existing = await db.select().from(khqrConfigs).orderBy(khqrConfigs.id).limit(1);
  const nextQrUrl = d.qrImageData || existing[0]?.qrImageData || '';
  if (d.status === 'active' && !nextQrUrl) {
    return res.status(400).json({ error: 'A genuine uploaded KHQR image is required before activating KHQR.' });
  }
  let saved;
  if (existing.length > 0) {
    const oldQrUrl = existing[0].qrImageData;
    const [updated] = await db
      .update(khqrConfigs)
      .set({
        merchantName: d.merchantName,
        bankName: d.bankName,
        countryCode: d.countryCode.toUpperCase(),
        merchantAccountId: d.merchantAccountId,
        currency: d.currency,
        qrImageData: nextQrUrl,
        instructions: d.instructions,
        minDeposit: d.minDeposit.toFixed(8),
        maxDeposit: d.maxDeposit.toFixed(8),
        status: d.status,
        updatedAt: new Date(),
      })
      .where(eq(khqrConfigs.id, existing[0].id))
      .returning();
    saved = updated;

    // Safely clean up replaced QR image row if a new permanent image replaced an old one
    if (oldQrUrl && oldQrUrl !== nextQrUrl) {
      const oldMatch = oldQrUrl.match(/^\/api\/public\/qr-images\/(\d+)$/);
      if (oldMatch) {
        await db.delete(paymentQrImages).where(eq(paymentQrImages.id, Number(oldMatch[1]))).catch(() => {});
      }
    }
  } else {
    const [created] = await db
      .insert(khqrConfigs)
      .values({
        merchantName: d.merchantName,
        bankName: d.bankName,
        countryCode: d.countryCode.toUpperCase(),
        merchantAccountId: d.merchantAccountId,
        currency: d.currency,
        qrImageData: nextQrUrl,
        instructions: d.instructions,
        minDeposit: d.minDeposit.toFixed(8),
        maxDeposit: d.maxDeposit.toFixed(8),
        status: d.status,
      })
      .returning();
    saved = created;
  }
  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'khqr.update',
    resourceType: 'khqr_configs',
    resourceId: String(saved.id),
    newValue: { merchantName: saved.merchantName, bankName: saved.bankName, countryCode: saved.countryCode, currency: saved.currency, status: saved.status },
  });
  return res.json({ khqr: saved });
});

router.patch(
  '/usdt-trc20',
  requireAdminAuth,
  requireAnyPermission(['finance.transactions.review', 'settings.platform.write']),
  async (req: AdminRequest, res) => {
  const schema = z.object({
    receivingAddress: z.string().trim().max(120).default(''),
    qrImageData: z.string().trim().max(3_000_000).optional().default(''),
    minDeposit: z.number().positive().default(10),
    maxDeposit: z.number().positive().default(100000),
    networkFee: z.string().trim().max(60).optional().default('1.00 USDT'),
    instructions: z.string().trim().max(600).optional().default(''),
    status: z.enum(['active', 'inactive']).default('inactive'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid USDT TRC20 configuration.' });
  const d = parsed.data;
  if (d.receivingAddress && !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(d.receivingAddress)) {
    return res.status(400).json({ error: 'Invalid TRON (TRC20) receiving address format.' });
  }
  if (d.status === 'active' && !d.receivingAddress) {
    return res.status(400).json({ error: 'A verified USDT TRC20 receiving address is required before activation.' });
  }
  if (!IMAGE_DATA_URL_RE.test(d.qrImageData)) {
    return res.status(400).json({ error: 'Invalid QR image format.' });
  }
  const existing = await db.select().from(usdtTrc20Configs).orderBy(usdtTrc20Configs.id).limit(1);
  let saved;
  if (existing.length > 0) {
    const [updated] = await db
      .update(usdtTrc20Configs)
      .set({
        receivingAddress: d.receivingAddress,
        qrImageData: d.qrImageData,
        minDeposit: d.minDeposit.toFixed(8),
        maxDeposit: d.maxDeposit.toFixed(8),
        networkFee: d.networkFee,
        instructions: d.instructions,
        status: d.status,
        updatedAt: new Date(),
      })
      .where(eq(usdtTrc20Configs.id, existing[0].id))
      .returning();
    saved = updated;
  } else {
    const [created] = await db
      .insert(usdtTrc20Configs)
      .values({
        receivingAddress: d.receivingAddress,
        qrImageData: d.qrImageData,
        minDeposit: d.minDeposit.toFixed(8),
        maxDeposit: d.maxDeposit.toFixed(8),
        networkFee: d.networkFee,
        instructions: d.instructions,
        status: d.status,
      })
      .returning();
    saved = created;
  }
  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'usdt_trc20.update',
    resourceType: 'usdt_trc20_configs',
    resourceId: String(saved.id),
    newValue: { receivingAddress: saved.receivingAddress, status: saved.status },
  });
  return res.json({ usdtTrc20: saved });
});

router.get(
  '/payment-methods',
  requireAdminAuth,
  requireAnyPermission(['finance.deposits.read', 'finance.withdrawals.read', 'finance.reports.read', 'settings.platform.read']),
  async (_req, res) => {
  const methods = await db.select().from(paymentMethodsConfig).orderBy(paymentMethodsConfig.id);
  const sandboxMode = process.env.PAYMENT_SANDBOX_MODE === 'true';
  const localBankProviderConnected =
    sandboxMode ||
    Boolean((process.env.KHQR_PROVIDER_API_KEY || '').trim() && (process.env.KHQR_MERCHANT_ACCOUNT || '').trim());
  const usdtTrc20ProviderConnected =
    Boolean((process.env.CUSTODY_PROVIDER_API_KEY || '').trim() && /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test((process.env.USDT_TRC20_DEPOSIT_ADDRESS || '').trim()));
  return res.json({
    methods,
    providers: {
      sandboxMode,
      localBankProviderConnected,
      usdtTrc20ProviderConnected,
    },
  });
});

router.patch(
  '/payment-methods/:id',
  requireAdminAuth,
  requireAnyPermission(['finance.transactions.review', 'settings.platform.write']),
  async (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid payment method ID.' });
  const schema = z.object({
    enabled: z.boolean().optional(),
    minDeposit: z.number().positive().optional(),
    maxDeposit: z.number().positive().optional(),
    minWithdrawal: z.number().positive().optional(),
    maxWithdrawal: z.number().positive().optional(),
    withdrawalFeePercent: z.number().min(0).max(20).optional(),
    withdrawalFlatFee: z.number().min(0).max(1000).optional(),
    confirmationsRequired: z.number().int().min(1).max(100).optional(),
    instructionsText: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid payment method configuration.' });

  const [prev] = await db.select().from(paymentMethodsConfig).where(eq(paymentMethodsConfig.id, id)).limit(1);
  if (!prev) return res.status(404).json({ error: 'Payment method not found.' });

  const d = parsed.data;
  const [updated] = await db
    .update(paymentMethodsConfig)
    .set({
      enabled: d.enabled ?? prev.enabled,
      minDeposit: d.minDeposit !== undefined ? d.minDeposit.toFixed(8) : prev.minDeposit,
      maxDeposit: d.maxDeposit !== undefined ? d.maxDeposit.toFixed(8) : prev.maxDeposit,
      minWithdrawal: d.minWithdrawal !== undefined ? d.minWithdrawal.toFixed(8) : prev.minWithdrawal,
      maxWithdrawal: d.maxWithdrawal !== undefined ? d.maxWithdrawal.toFixed(8) : prev.maxWithdrawal,
      withdrawalFeePercent: d.withdrawalFeePercent !== undefined ? d.withdrawalFeePercent.toFixed(4) : prev.withdrawalFeePercent,
      withdrawalFlatFee: d.withdrawalFlatFee !== undefined ? d.withdrawalFlatFee.toFixed(8) : prev.withdrawalFlatFee,
      confirmationsRequired: d.confirmationsRequired ?? prev.confirmationsRequired,
      instructionsText: d.instructionsText ?? prev.instructionsText,
      updatedAt: new Date(),
    })
    .where(eq(paymentMethodsConfig.id, id))
    .returning();

  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'payment_method.update',
    resourceType: 'payment_methods_config',
    resourceId: updated.methodCode,
    previousValue: prev,
    newValue: updated,
    reason: 'Updated payment method configuration',
  });

  return res.json({ method: updated });
});

router.post(
  '/deposits/:id/verify',
  requireAdminAuth,
  requireAnyPermission(['finance.transactions.review']),
  async (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid deposit ID.' });
  const manualNote = String(req.body?.note || '').trim();

  try {
    const [dep] = await db.select().from(depositRecords).where(eq(depositRecords.id, id)).limit(1);
    if (!dep) return res.status(404).json({ error: 'Deposit record not found.' });
    if (dep.method === 'practice_grant') {
      return res.status(400).json({ error: 'Practice credit grants cannot be verified as real deposits.' });
    }
    if (dep.status === 'completed' || dep.status === 'approved' || dep.status === 'rejected') {
      return res.status(409).json({ error: `Deposit already finalized (${dep.status}).` });
    }

    let verificationNote = manualNote || 'Admin verified recipient, amount, and transaction reference.';
    if (dep.method === 'usdt_trc20') {
      const txHash = dep.referenceNote.trim();
      if (!/^[a-fA-F0-9]{64}$/.test(txHash)) {
        verificationNote = `Warning: TxHash format is not a standard 64-hex TRON hash (${txHash}). ${manualNote}`.trim();
      } else {
        try {
          const tronRes = await fetch(`https://api.trongrid.io/v1/transactions/${txHash}`, {
            signal: AbortSignal.timeout(5000),
          });
          if (tronRes.ok) {
            const tronJson: any = await tronRes.json().catch(() => null);
            const contractRet = tronJson?.data?.[0]?.ret?.[0]?.contractRet;
            verificationNote = contractRet
              ? `TRON network lookup: ${contractRet} (TxID ${txHash.slice(0, 12)}...). ${manualNote}`.trim()
              : `TRON network lookup: Transaction not found on mainnet yet. ${manualNote}`.trim();
          }
        } catch {
          verificationNote = `TRON lookup unavailable; manual verification note: ${manualNote || 'Checked'}`.trim();
        }
      }
    }

    const now = new Date();
    const [updated] = await db
      .update(depositRecords)
      .set({
        status: 'under_review',
        verifiedAt: now,
        verificationNote: verificationNote.slice(0, 400),
        reviewedByAdminId: req.adminUser!.id,
        reviewedAt: now,
      })
      .where(eq(depositRecords.id, id))
      .returning();

    await recordAdminAudit({
      adminId: req.adminUser!.id,
      action: 'deposit.verify',
      resourceType: 'deposit_records',
      resourceId: dep.recordCode,
      newValue: { status: 'under_review', verificationNote },
    });

    return res.json({ deposit: updated });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Unable to verify deposit.' });
  }
});

router.patch(
  '/deposits/:id',
  requireAdminAuth,
  requireAnyPermission(['finance.transactions.review']),
  async (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  const rawStatus = String(req.body?.status || '');
  const reason = String(req.body?.reason || '').trim();
  const requestedApprovedAmount = req.body?.approvedAmount !== undefined ? Number(req.body.approvedAmount) : undefined;
  if (!Number.isInteger(id) || !['under_review', 'approved', 'rejected', 'completed'].includes(rawStatus)) {
    return res.status(400).json({ error: 'Invalid deposit review request.' });
  }
  if (rawStatus === 'rejected' && reason.length < 3) {
    return res.status(400).json({ error: 'A rejection reason (min 3 characters) is required.' });
  }
  const targetStatus = rawStatus === 'approved' || rawStatus === 'completed' ? 'completed' : rawStatus;

  try {
    const result = await db.transaction(async (tx) => {
      const [dep] = await tx.select().from(depositRecords).where(eq(depositRecords.id, id)).for('update').limit(1);
      if (!dep) throw new Error('Deposit record not found.');
      if (dep.method === 'practice_grant') {
        throw new Error('Practice credit grants are separate and cannot be approved as real deposits.');
      }
      if (dep.creditedAt || dep.status === 'approved' || dep.status === 'completed' || dep.status === 'rejected') {
        throw new Error(`Deposit already finalized (${dep.status}). Duplicate action blocked.`);
      }

      const now = new Date();
      if (targetStatus === 'completed') {
        const creditAmtNum = requestedApprovedAmount !== undefined ? requestedApprovedAmount : Number(dep.amount);
        if (!Number.isFinite(creditAmtNum) || creditAmtNum <= 0) {
          throw new Error('Approved deposit amount must be greater than 0.');
        }
        const creditAmtStr = creditAmtNum.toFixed(8);
        const [updated] = await tx
          .update(depositRecords)
          .set({
            status: 'completed',
            approvedAmount: creditAmtStr,
            reviewedByAdminId: req.adminUser!.id,
            reviewedAt: now,
            completedAt: now,
            creditedAt: now,
          })
          .where(eq(depositRecords.id, id))
          .returning();

        const [wallet] = await tx
          .select()
          .from(practiceWallets)
          .where(and(eq(practiceWallets.userId, dep.userId), eq(practiceWallets.currency, 'USDT')))
          .for('update');
        if (!wallet) throw new Error('Player USDT wallet not found.');

        const nextBal = addDec(wallet.availableBalance, creditAmtStr);
        await tx
          .update(practiceWallets)
          .set({ availableBalance: nextBal, updatedAt: now })
          .where(eq(practiceWallets.id, wallet.id));

        await tx.insert(ledgerEntries).values({
          userId: dep.userId,
          currency: 'USDT',
          entryType: 'deposit_completed',
          amount: creditAmtStr,
          balanceAfter: nextBal,
          referenceType: 'deposit',
          referenceId: dep.recordCode,
          description: `Admin approved & completed deposit (${dep.method})`,
        });

        return updated;
      }

      const [updated] = await tx
        .update(depositRecords)
        .set({
          status: targetStatus,
          rejectionReason: targetStatus === 'rejected' ? reason : dep.rejectionReason,
          reviewedByAdminId: req.adminUser!.id,
          reviewedAt: now,
        })
        .where(eq(depositRecords.id, id))
        .returning();
      return updated;
    });
    await recordAdminAudit({
      adminId: req.adminUser!.id,
      action: `deposit.${targetStatus}`,
      resourceType: 'deposit_records',
      resourceId: result.recordCode,
      newValue: { status: targetStatus, approvedAmount: result.approvedAmount, rejectionReason: result.rejectionReason },
      reason: reason || `Deposit ${targetStatus}`,
    });
    return res.json({ deposit: result });
  } catch (error: any) {
    return res.status(400).json({ error: error?.message || 'Unable to update deposit.' });
  }
});

router.patch(
  '/withdrawals/:id',
  requireAdminAuth,
  requireAnyPermission(['finance.transactions.review']),
  async (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status || '');
  if (!Number.isInteger(id) || !['processing', 'completed', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Invalid withdrawal review request.' });
  }
  try {
    const result = await db.transaction(async (tx) => {
      const [wdr] = await tx.select().from(withdrawalRecords).where(eq(withdrawalRecords.id, id)).for('update').limit(1);
      if (!wdr) throw new Error('Withdrawal record not found.');
      if (wdr.status === 'completed' || wdr.status === 'rejected' || wdr.status === 'cancelled') {
        throw new Error(`Withdrawal already finalized (${wdr.status}).`);
      }
      const [updated] = await tx.update(withdrawalRecords).set({ status }).where(eq(withdrawalRecords.id, id)).returning();
      if (status === 'rejected') {
        const [wallet] = await tx
          .select()
          .from(practiceWallets)
          .where(and(eq(practiceWallets.userId, wdr.userId), eq(practiceWallets.currency, 'USDT')))
          .for('update');
        if (wallet) {
          const nextBal = addDec(wallet.availableBalance, wdr.amount);
          await tx.update(practiceWallets).set({ availableBalance: nextBal, updatedAt: new Date() }).where(eq(practiceWallets.id, wallet.id));
          await tx.insert(ledgerEntries).values({
            userId: wdr.userId,
            currency: 'USDT',
            entryType: 'withdrawal_refunded',
            amount: wdr.amount,
            balanceAfter: nextBal,
            referenceType: 'withdrawal',
            referenceId: wdr.recordCode,
            description: `Refunded rejected withdrawal (${wdr.recordCode})`,
          });
        }
      }
      return updated;
    });
    await recordAdminAudit({
      adminId: req.adminUser!.id,
      action: `withdrawal.${status}`,
      resourceType: 'withdrawal_records',
      resourceId: result.recordCode,
      newValue: { status },
      reason: String(req.body?.reason || `Withdrawal ${status}`),
    });
    return res.json({ withdrawal: result });
  } catch (error: any) {
    return res.status(400).json({ error: error?.message || 'Unable to update withdrawal.' });
  }
});

router.get(
  '/ledger',
  requireAdminAuth,
  requireAnyPermission(['finance.ledger.read', 'finance.reconciliation.read', 'finance.reports.read']),
  async (req, res) => {
  const limit = Math.min(Number(req.query.limit || 200), 500);
  const rows = await db.select().from(ledgerEntries).orderBy(desc(ledgerEntries.createdAt)).limit(limit);
  return res.json({ ledgerEntries: rows });
});

router.get('/loans', requireAdminAuth, requirePermission('loans.finance.read'), async (_req, res) => {
  const [prods, apps, activeLoans, repays] = await Promise.all([
    db.select().from(loanProducts).orderBy(loanProducts.id),
    db.select().from(loanApplications).orderBy(desc(loanApplications.createdAt)).limit(100),
    db.select().from(loans).orderBy(desc(loans.issuedAt)).limit(100),
    db.select().from(repayments).orderBy(desc(repayments.paidAt)).limit(100),
  ]);
  return res.json({ loanProducts: prods, loanApplications: apps, loans: activeLoans, repayments: repays });
});

// ============================================================================
// 9. ANNOUNCEMENTS & CONTENT (Syncs to Trading Page)
// ============================================================================

router.get('/announcements', requireAdminAuth, requirePermission('announcements.read'), async (_req, res) => {
  const rows = await db.select().from(announcements).orderBy(desc(announcements.createdAt));
  return res.json({ announcements: rows });
});

router.post('/announcements', requireAdminAuth, requirePermission('announcements.write'), async (req: AdminRequest, res) => {
  const schema = z.object({
    title: z.string().min(2).max(200),
    content: z.string().min(2).max(5000),
    category: z.enum(['notice', 'maintenance', 'banner', 'listing']).default('notice'),
    priority: z.enum(['normal', 'high', 'urgent']).default('normal'),
    status: z.enum(['draft', 'published', 'archived']).default('published'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Title and content are required.' });

  const [created] = await db
    .insert(announcements)
    .values({
      ...parsed.data,
      publishedAt: parsed.data.status === 'published' ? new Date() : null,
      createdByAdminId: req.adminUser!.id,
    })
    .returning();

  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'announcement.create',
    resourceType: 'announcements',
    resourceId: String(created.id),
    newValue: created,
  });

  return res.status(201).json({ announcement: created });
});

router.patch('/announcements/:id', requireAdminAuth, requirePermission('announcements.write'), async (req: AdminRequest, res) => {
  const id = Number(req.params.id);
  const status = z.enum(['draft', 'published', 'archived']).safeParse(req.body?.status);
  if (!status.success) return res.status(400).json({ error: 'Invalid status.' });

  const [updated] = await db
    .update(announcements)
    .set({
      status: status.data,
      publishedAt: status.data === 'published' ? new Date() : null,
    })
    .where(eq(announcements.id, id))
    .returning();
  if (!updated) return res.status(404).json({ error: 'Announcement not found.' });

  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'announcement.status_update',
    resourceType: 'announcements',
    resourceId: String(id),
    newValue: { status: status.data },
  });
  return res.json({ announcement: updated });
});

// ============================================================================
// 10. SYSTEM SETTINGS (Never expose secret values to frontend)
// ============================================================================

router.get('/settings', requireAdminAuth, requirePermission('settings.platform.read'), async (_req, res) => {
  const rows = await db.select().from(platformSettings).orderBy(platformSettings.category, platformSettings.settingKey);
  return res.json({
    settings: rows.map((r) => ({
      id: r.id,
      category: r.category,
      settingKey: r.settingKey,
      value: r.isSecret ? '••••••••' : JSON.parse(r.valueJson),
      isSecret: r.isSecret,
      effectiveDate: r.effectiveDate,
      updatedAt: r.updatedAt,
    })),
  });
});

router.patch('/settings', requireAdminAuth, requirePermission('settings.platform.write'), async (req: AdminRequest, res) => {
  const schema = z.object({
    category: z.string().min(1),
    settingKey: z.string().min(1),
    value: z.unknown(),
    isSecret: z.boolean().optional(),
    reason: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid setting payload.' });

  const valueJson = JSON.stringify(parsed.data.value);
  await db
    .insert(platformSettings)
    .values({
      category: parsed.data.category,
      settingKey: parsed.data.settingKey,
      valueJson,
      isSecret: parsed.data.isSecret ?? false,
      updatedByAdminId: req.adminUser!.id,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [platformSettings.category, platformSettings.settingKey],
      set: {
        valueJson,
        updatedByAdminId: req.adminUser!.id,
        updatedAt: new Date(),
      },
    });

  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'setting.update',
    resourceType: 'platform_settings',
    resourceId: `${parsed.data.category}.${parsed.data.settingKey}`,
    newValue: parsed.data.isSecret ? { updated: true } : parsed.data.value,
    reason: parsed.data.reason || 'System parameter update',
  });

  return res.json({ ok: true });
});

// ============================================================================
// 11. ADMINISTRATORS, ROLES, MONITORING, AUDIT LOGS & SUPPORT
// ============================================================================

router.get('/administrators', requireAdminAuth, requirePermission('*'), async (_req, res) => {
  const rows = await db
    .select({
      id: administrators.id,
      username: administrators.username,
      email: administrators.email,
      roleCode: administrators.roleCode,
      isOwner: administrators.isOwner,
      status: administrators.status,
      twoFactorEnabled: administrators.twoFactorEnabled,
      lastLoginAt: administrators.lastLoginAt,
      createdAt: administrators.createdAt,
    })
    .from(administrators)
    .orderBy(administrators.id);
  return res.json({ administrators: rows });
});

router.post('/administrators', requireAdminAuth, requirePermission('*'), async (req: AdminRequest, res) => {
  const schema = z.object({
    username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9_.-]+$/),
    email: z.string().trim().email().optional().or(z.literal('')),
    password: z.string().min(10).max(128),
    confirmPassword: z.string().min(10).max(128).optional(),
    roleCode: z.string().min(2),
    status: z.enum(['active', 'disabled']).default('active'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Valid username (3+ chars), role, and password (10+ chars) are required.',
    });
  }

  if (parsed.data.confirmPassword !== undefined && parsed.data.password !== parsed.data.confirmPassword) {
    return res.status(400).json({ error: 'Passwords do not match.' });
  }

  const cleanUsername = parsed.data.username.trim();
  const cleanEmail = parsed.data.email ? parsed.data.email.trim().toLowerCase() : null;

  try {
    const [roleExists] = await db
      .select({ roleCode: adminRoles.roleCode })
      .from(adminRoles)
      .where(eq(adminRoles.roleCode, parsed.data.roleCode))
      .limit(1);
    if (!roleExists) {
      return res.status(400).json({ error: 'Invalid administrator role selected.' });
    }

    const existingUser = await db
      .select({ id: administrators.id })
      .from(administrators)
      .where(ilike(administrators.username, cleanUsername))
      .limit(1);
    if (existingUser.length > 0) {
      return res.status(409).json({ error: 'An administrator with this username already exists.' });
    }

    if (cleanEmail) {
      const existingEmail = await db
        .select({ id: administrators.id })
        .from(administrators)
        .where(eq(administrators.email, cleanEmail))
        .limit(1);
      if (existingEmail.length > 0) {
        return res.status(409).json({
          error: 'An administrator with this email address already exists. Leave email blank or use a different email.',
        });
      }
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const [created] = await db
      .insert(administrators)
      .values({
        username: cleanUsername,
        email: cleanEmail,
        passwordHash,
        roleCode: parsed.data.roleCode,
        isOwner: false,
        status: parsed.data.status,
      })
      .returning({
        id: administrators.id,
        username: administrators.username,
        email: administrators.email,
        roleCode: administrators.roleCode,
        isOwner: administrators.isOwner,
        status: administrators.status,
      });

    await recordAdminAudit({
      adminId: req.adminUser!.id,
      action: 'administrator.create',
      resourceType: 'administrators',
      resourceId: String(created.id),
      newValue: { username: created.username, roleCode: created.roleCode, status: created.status },
    });
    return res.status(201).json({ administrator: created });
  } catch (err: any) {
    const code = err?.code || err?.cause?.code;
    if (code === '23505') {
      return res.status(409).json({
        error: 'An administrator with this username or email already exists.',
      });
    }
    console.error('Create administrator error:', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'Failed to create administrator account.' });
  }
});

router.patch('/administrators/:id', requireAdminAuth, requirePermission('*'), async (req: AdminRequest, res) => {
  const targetId = Number(req.params.id);
  if (!Number.isInteger(targetId)) {
    return res.status(400).json({ error: 'Invalid administrator ID.' });
  }
  const schema = z.object({
    roleCode: z.string().min(2).optional(),
    status: z.enum(['active', 'disabled']).optional(),
    newPassword: z.string().min(10).max(128).optional(),
    reason: z.string().max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid administrator update payload (password min 10 chars).' });
  }

  const [prev] = await db
    .select()
    .from(administrators)
    .where(eq(administrators.id, targetId))
    .limit(1);
  if (!prev) {
    return res.status(404).json({ error: 'Administrator not found.' });
  }
  if (prev.isOwner && ((parsed.data.roleCode && parsed.data.roleCode !== 'super_admin') || parsed.data.status === 'disabled')) {
    return res.status(403).json({
      error: 'Protected platform owner account cannot be downgraded or disabled.',
    });
  }
  if (targetId === req.adminUser!.id && (parsed.data.status === 'disabled' || (parsed.data.roleCode && parsed.data.roleCode !== prev.roleCode))) {
    return res.status(400).json({ error: 'You cannot disable or change the role of your own active Super Administrator account.' });
  }
  if (prev.roleCode === 'super_admin' && (parsed.data.status === 'disabled' || (parsed.data.roleCode && parsed.data.roleCode !== 'super_admin'))) {
    const activeSuperAdmins = await db
      .select({ id: administrators.id })
      .from(administrators)
      .where(and(eq(administrators.roleCode, 'super_admin'), eq(administrators.status, 'active')));
    if (activeSuperAdmins.length <= 1) {
      return res.status(400).json({ error: 'Cannot disable or demote the last active Super Administrator.' });
    }
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.roleCode) updates.roleCode = parsed.data.roleCode;
  if (parsed.data.status) updates.status = parsed.data.status;
  if (parsed.data.newPassword) {
    updates.passwordHash = await hashPassword(parsed.data.newPassword);
  }

  const [updated] = await db
    .update(administrators)
    .set(updates)
    .where(eq(administrators.id, targetId))
    .returning({
      id: administrators.id,
      username: administrators.username,
      email: administrators.email,
      roleCode: administrators.roleCode,
      isOwner: administrators.isOwner,
      status: administrators.status,
      twoFactorEnabled: administrators.twoFactorEnabled,
    });

  // Revoke active sessions if role changed, disabled, or password reset
  if (parsed.data.status === 'disabled' || parsed.data.newPassword || (parsed.data.roleCode && parsed.data.roleCode !== prev.roleCode)) {
    await db
      .update(adminSessions)
      .set({ revokedAt: new Date() })
      .where(eq(adminSessions.adminId, targetId));
  }

  await recordAdminAudit({
    adminId: req.adminUser!.id,
    action: 'administrator.update',
    resourceType: 'administrators',
    resourceId: String(targetId),
    previousValue: { roleCode: prev.roleCode, status: prev.status },
    newValue: {
      roleCode: updated.roleCode,
      status: updated.status,
      passwordRotated: Boolean(parsed.data.newPassword),
    },
    reason: parsed.data.reason || 'Administrator account updated',
  });

  return res.json({ administrator: updated });
});

router.get('/roles', requireAdminAuth, requirePermission('*'), async (_req, res) => {
  const rows = await db.select().from(adminRoles).orderBy(adminRoles.id);
  return res.json({
    roles: rows.map((r) => ({
      ...r,
      permissions: JSON.parse(r.permissionsJson),
    })),
  });
});

router.get('/monitoring', requireAdminAuth, requirePermission('monitoring.read'), async (_req, res) => {
  let dbConnected = false;
  try {
    await createPool().query('SELECT 1');
    dbConnected = true;
  } catch {
    dbConnected = false;
  }
  const [sources, markets, secEvents] = await Promise.all([
    db.select().from(marketDataSources),
    db.select().from(marketDataCache),
    db.select().from(securityEvents).orderBy(desc(securityEvents.createdAt)).limit(50),
  ]);
  return res.json({
    apiStatus: 'healthy',
    databaseStatus: dbConnected ? 'connected' : 'disconnected',
    uptimeSeconds: Math.floor(process.uptime()),
    marketDataSources: sources,
    marketCacheCount: markets.length,
    securityEvents: secEvents,
    timestamp: new Date().toISOString(),
  });
});

router.get('/audit-logs', requireAdminAuth, requirePermission('audit.read'), async (req, res) => {
  const limit = Math.min(Number(req.query.limit || 200), 500);
  const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(limit);
  return res.json({ auditLogs: rows });
});

router.get('/support', requireAdminAuth, requirePermission('support.tickets.read'), async (_req, res) => {
  const [tickets, faqList] = await Promise.all([
    db.select().from(supportTickets).orderBy(desc(supportTickets.createdAt)).limit(100),
    db.select().from(faqs).orderBy(faqs.displayOrder),
  ]);
  return res.json({ tickets, faqs: faqList });
});

router.post('/support/faqs', requireAdminAuth, requirePermission('support.faqs.manage'), async (req: AdminRequest, res) => {
  const schema = z.object({
    category: z.string().default('general'),
    question: z.string().min(3),
    answer: z.string().min(3),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Question and answer are required.' });
  const [created] = await db.insert(faqs).values(parsed.data).returning();
  return res.status(201).json({ faq: created });
});

// Notification helper for Admin Panel (filtered by permissions)
router.get('/notifications', requireAdminAuth, async (req: AdminRequest, res) => {
  const perms = req.adminUser?.permissions || [];
  if (!perms.includes('*') && !perms.includes('announcements.read')) {
    return res.json({ notifications: [] });
  }
  const rows = await db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(20);
  return res.json({ notifications: rows });
});

export default router;
