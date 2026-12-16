import { asc, eq, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  adminRoles,
  administrators,
  adminSessions,
  auditLogs,
  contractConfigurations,
  loanProducts,
  marketDataSources,
  platformSettings,
  productCategories,
  products,
  userLevels,
} from '../../src/db/schema.ts';

export const ROLE_DEFINITIONS = [
  {
    roleCode: 'super_admin',
    name: 'Super Administrator',
    description: 'Full platform governance, administrator management, and security oversight.',
    permissions: ['*'],
  },
  {
    roleCode: 'platform_manager',
    name: 'Platform Manager',
    description: 'Manages trading products, categories, contract terms, announcements, and platform content.',
    permissions: [
      'dashboard.platform.read',
      'products.read',
      'products.create',
      'products.update',
      'contracts.read',
      'contracts.configure',
      'announcements.read',
      'announcements.write',
      'settings.platform.read',
      'settings.platform.write',
      'smart.read',
    ],
  },
  {
    roleCode: 'user_manager',
    name: 'User Manager',
    description: 'Manages registered customer accounts, levels, security restrictions, and login activity.',
    permissions: [
      'dashboard.users.read',
      'users.read',
      'users.update',
      'users.security.manage',
      'users.levels.read',
    ],
  },
  {
    roleCode: 'financial_manager',
    name: 'Financial Manager',
    description: 'Reviews verified deposits, withdrawals, account ledgers, reconciliation, fees, and financial reports.',
    permissions: [
      'dashboard.finance.read',
      'finance.deposits.read',
      'finance.withdrawals.read',
      'finance.transactions.review',
      'finance.ledger.read',
      'finance.reconciliation.read',
      'finance.fees.read',
      'finance.reports.read',
      'loans.finance.read',
    ],
  },
  {
    roleCode: 'risk_manager',
    name: 'Risk Manager',
    description: 'Configures exposure limits, position limits, trading restrictions, and circuit breakers.',
    permissions: [
      'dashboard.risk.read',
      'risk.read',
      'risk.settings.manage',
      'orders.read',
      'positions.read',
      'settlements.read',
    ],
  },
  {
    roleCode: 'compliance_reviewer',
    name: 'Compliance Reviewer',
    description: 'Reviews identity verification requests, compliance records, and audit trails.',
    permissions: [
      'dashboard.compliance.read',
      'compliance.verifications.read',
      'compliance.verifications.review',
      'audit.read',
    ],
  },
  {
    roleCode: 'customer_support',
    name: 'Customer Support',
    description: 'Handles support tickets, customer messages, and FAQ management.',
    permissions: [
      'dashboard.support.read',
      'support.tickets.read',
      'support.tickets.manage',
      'support.faqs.manage',
      'users.support.read',
    ],
  },
  {
    roleCode: 'read_only_auditor',
    name: 'Read-Only Auditor',
    description: 'Strictly read-only access to financial reports, trading reports, reconciliation, and audit logs.',
    permissions: [
      'dashboard.audit.read',
      'finance.reports.read',
      'finance.reconciliation.read',
      'orders.read',
      'positions.read',
      'settlements.read',
      'audit.read',
    ],
  },
];

const DEFAULT_CATEGORIES = [
  { categoryCode: 'crypto', name: 'Cryptocurrency', displayOrder: 1 },
  { categoryCode: 'forex', name: 'Forex', displayOrder: 2 },
  { categoryCode: 'metals', name: 'Precious Metals', displayOrder: 3 },
];

const DEFAULT_PRODUCTS = [
  { symbol: 'BTC-USDT', baseAsset: 'BTC', quoteAsset: 'USDT', name: 'Bitcoin', displayName: 'BTC / USDT', category: 'crypto', provider: 'binance_public', displayOrder: 1 },
  { symbol: 'ETH-USDT', baseAsset: 'ETH', quoteAsset: 'USDT', name: 'Ethereum', displayName: 'ETH / USDT', category: 'crypto', provider: 'binance_public', displayOrder: 2 },
  { symbol: 'SOL-USDT', baseAsset: 'SOL', quoteAsset: 'USDT', name: 'Solana', displayName: 'SOL / USDT', category: 'crypto', provider: 'binance_public', displayOrder: 3 },
  { symbol: 'DOGE-USDT', baseAsset: 'DOGE', quoteAsset: 'USDT', name: 'Dogecoin', displayName: 'DOGE / USDT', category: 'crypto', provider: 'binance_public', displayOrder: 4 },
  { symbol: 'XRP-USDT', baseAsset: 'XRP', quoteAsset: 'USDT', name: 'Ripple', displayName: 'XRP / USDT', category: 'crypto', provider: 'binance_public', displayOrder: 5 },
  { symbol: 'TRX-USDT', baseAsset: 'TRX', quoteAsset: 'USDT', name: 'TRON', displayName: 'TRX / USDT', category: 'crypto', provider: 'binance_public', displayOrder: 6 },
  { symbol: 'EUR/USD', baseAsset: 'EUR', quoteAsset: 'USD', name: 'Euro / US Dollar', displayName: 'EUR / USD', category: 'forex', provider: 'exchangerate_open', displayOrder: 7 },
  { symbol: 'GBP/USD', baseAsset: 'GBP', quoteAsset: 'USD', name: 'British Pound / US Dollar', displayName: 'GBP / USD', category: 'forex', provider: 'exchangerate_open', displayOrder: 8 },
  { symbol: 'USD/JPY', baseAsset: 'USD', quoteAsset: 'JPY', name: 'US Dollar / Japanese Yen', displayName: 'USD / JPY', category: 'forex', provider: 'exchangerate_open', displayOrder: 9 },
  { symbol: 'XAU/USD', baseAsset: 'XAU', quoteAsset: 'USD', name: 'Gold Spot', displayName: 'Gold (XAU/USD)', category: 'metals', provider: 'yahoo_finance_metals', displayOrder: 10 },
  { symbol: 'XAG/USD', baseAsset: 'XAG', quoteAsset: 'USD', name: 'Silver Spot', displayName: 'Silver (XAG/USD)', category: 'metals', provider: 'yahoo_finance_metals', displayOrder: 11 },
];

const DEFAULT_SETTINGS = [
  { category: 'market', settingKey: 'default_settlement_source', valueJson: JSON.stringify('independent_market_feed'), isSecret: false },
  { category: 'market', settingKey: 'stale_data_threshold_seconds', valueJson: JSON.stringify(120), isSecret: false },
  { category: 'account', settingKey: 'registration_enabled', valueJson: JSON.stringify(true), isSecret: false },
  { category: 'account', settingKey: 'email_verification_required', valueJson: JSON.stringify(false), isSecret: false },
  { category: 'account', settingKey: 'session_duration_hours', valueJson: JSON.stringify(24), isSecret: false },
  { category: 'fund', settingKey: 'real_deposits_enabled', valueJson: JSON.stringify(false), isSecret: false },
  { category: 'fund', settingKey: 'real_withdrawals_enabled', valueJson: JSON.stringify(false), isSecret: false },
  { category: 'fund', settingKey: 'real_lending_enabled', valueJson: JSON.stringify(false), isSecret: false },
  { category: 'fund', settingKey: 'paper_trading_enabled', valueJson: JSON.stringify(true), isSecret: false },
  { category: 'general', settingKey: 'platform_name', valueJson: JSON.stringify('Aurex Exchange'), isSecret: false },
  { category: 'general', settingKey: 'reporting_timezone', valueJson: JSON.stringify('UTC'), isSecret: false },
  { category: 'language', settingKey: 'default_language', valueJson: JSON.stringify('en'), isSecret: false },
];

let bootstrapped = false;

export async function ensurePlatformReferenceData(): Promise<void> {
  if (bootstrapped) return;
  try {
    await db.execute(sql`SELECT 1`);
  } catch {
    return;
  }

  // Idempotent backward-compatible schema ensures for Registration, KYC & Security Center
  try {
    await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE`);
    await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMP`);
    await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS privacy_accepted_at TIMESTAMP`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS kyc_submissions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        country TEXT NOT NULL,
        full_name TEXT NOT NULL,
        date_of_birth TEXT NOT NULL DEFAULT '',
        id_type TEXT NOT NULL DEFAULT 'passport',
        id_number_masked TEXT NOT NULL,
        id_number_hash TEXT NOT NULL,
        document_front_ref TEXT NOT NULL DEFAULT '',
        document_back_ref TEXT NOT NULL DEFAULT '',
        selfie_ref TEXT NOT NULL DEFAULT '',
        provider_name TEXT NOT NULL DEFAULT 'manual_compliance',
        provider_reference TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'not_submitted',
        reviewer_admin_id INTEGER REFERENCES administrators(id) ON DELETE SET NULL,
        review_note TEXT NOT NULL DEFAULT '',
        submitted_at TIMESTAMP,
        reviewed_at TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS withdrawal_whitelist_addresses (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        currency TEXT NOT NULL,
        network TEXT NOT NULL,
        label TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS payment_methods_config (
        id SERIAL PRIMARY KEY,
        method_code TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        country_code TEXT NOT NULL DEFAULT 'KH',
        enabled BOOLEAN NOT NULL DEFAULT FALSE,
        provider_name TEXT NOT NULL DEFAULT 'none',
        min_deposit NUMERIC(20, 8) NOT NULL DEFAULT 10.00000000,
        max_deposit NUMERIC(20, 8) NOT NULL DEFAULT 50000.00000000,
        min_withdrawal NUMERIC(20, 8) NOT NULL DEFAULT 10.00000000,
        max_withdrawal NUMERIC(20, 8) NOT NULL DEFAULT 50000.00000000,
        withdrawal_fee_percent NUMERIC(8, 4) NOT NULL DEFAULT 0.5000,
        withdrawal_flat_fee NUMERIC(20, 8) NOT NULL DEFAULT 1.00000000,
        confirmations_required INTEGER NOT NULL DEFAULT 1,
        supported_countries_json TEXT NOT NULL DEFAULT '["KH","TH","VN","SG","MY","US"]',
        supported_banks_json TEXT NOT NULL DEFAULT '[]',
        instructions_text TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await db.execute(sql`ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS country TEXT NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS bank_code TEXT NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS proof_ref TEXT NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS idempotency_key TEXT`);
    await db.execute(sql`ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS approved_amount NUMERIC(20, 8)`);
    await db.execute(sql`ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS rejection_reason TEXT NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS reviewed_by_admin_id INTEGER REFERENCES administrators(id) ON DELETE SET NULL`);
    await db.execute(sql`ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMP`);
    await db.execute(sql`ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS completed_at TIMESTAMP`);
    await db.execute(sql`ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS credited_at TIMESTAMP`);
    await db.execute(sql`ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP`);
    await db.execute(sql`ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS verification_note TEXT NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE withdrawal_records ADD COLUMN IF NOT EXISTS country TEXT NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE withdrawal_records ADD COLUMN IF NOT EXISTS bank_code TEXT NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE withdrawal_records ADD COLUMN IF NOT EXISTS account_name TEXT NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE withdrawal_records ADD COLUMN IF NOT EXISTS idempotency_key TEXT`);
    await db.execute(sql`
      INSERT INTO payment_methods_config (method_code, display_name, country_code, enabled, provider_name, min_deposit, max_deposit, min_withdrawal, max_withdrawal, withdrawal_fee_percent, withdrawal_flat_fee, confirmations_required, supported_countries_json, supported_banks_json, instructions_text)
      VALUES
        ('local_bank', 'Local Bank Transfer (KHQR / Bakong)', 'KH', FALSE, 'khqr_bakong_unconfigured', 10, 50000, 10, 50000, 0.5000, 0, 1, '["KH","TH","VN","SG","MY","US"]', '[]', 'Cambodia KHQR/Bakong & local bank transfers require an authorized licensed payment provider connection.'),
        ('usdt_trc20', 'USDT Cryptocurrency (TRC20)', 'GLOBAL', FALSE, 'custody_trc20_unconfigured', 10, 100000, 10, 100000, 0.0000, 1.00000000, 19, '["GLOBAL"]', '[]', 'Send only USDT on the TRON (TRC20) network once a verified custody receiving address is configured.')
      ON CONFLICT (method_code) DO NOTHING
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS local_bank_accounts (
        id SERIAL PRIMARY KEY,
        country_code TEXT NOT NULL DEFAULT 'KH',
        bank_name TEXT NOT NULL,
        bank_logo_url TEXT NOT NULL DEFAULT '',
        account_holder_name TEXT NOT NULL,
        account_number TEXT NOT NULL,
        branch TEXT NOT NULL DEFAULT '',
        instructions TEXT NOT NULL DEFAULT '',
        qr_image_data TEXT NOT NULL DEFAULT '',
        min_deposit NUMERIC(20, 8) NOT NULL DEFAULT 10.00000000,
        max_deposit NUMERIC(20, 8) NOT NULL DEFAULT 50000.00000000,
        status TEXT NOT NULL DEFAULT 'inactive',
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS khqr_configs (
        id SERIAL PRIMARY KEY,
        merchant_name TEXT NOT NULL DEFAULT '',
        bank_name TEXT NOT NULL DEFAULT '',
        country_code TEXT NOT NULL DEFAULT 'KH',
        merchant_account_id TEXT NOT NULL DEFAULT '',
        currency TEXT NOT NULL DEFAULT 'USD',
        qr_image_data TEXT NOT NULL DEFAULT '',
        instructions TEXT NOT NULL DEFAULT '',
        min_deposit NUMERIC(20, 8) NOT NULL DEFAULT 10.00000000,
        max_deposit NUMERIC(20, 8) NOT NULL DEFAULT 50000.00000000,
        status TEXT NOT NULL DEFAULT 'inactive',
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await db.execute(sql`ALTER TABLE khqr_configs ADD COLUMN IF NOT EXISTS bank_name TEXT NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE khqr_configs ADD COLUMN IF NOT EXISTS country_code TEXT NOT NULL DEFAULT 'KH'`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS payment_qr_images (
        id SERIAL PRIMARY KEY,
        mime_type TEXT NOT NULL,
        file_name TEXT NOT NULL DEFAULT 'khqr.png',
        byte_size INTEGER NOT NULL,
        data_base64 TEXT NOT NULL,
        uploaded_by_admin_id INTEGER REFERENCES administrators(id) ON DELETE SET NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS usdt_trc20_configs (
        id SERIAL PRIMARY KEY,
        receiving_address TEXT NOT NULL DEFAULT '',
        qr_image_data TEXT NOT NULL DEFAULT '',
        min_deposit NUMERIC(20, 8) NOT NULL DEFAULT 10.00000000,
        max_deposit NUMERIC(20, 8) NOT NULL DEFAULT 100000.00000000,
        network_fee TEXT NOT NULL DEFAULT '1.00 USDT',
        instructions TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'inactive',
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
  } catch (err) {
    console.error('Auth/KYC schema ensure warning:', err instanceof Error ? err.message : err);
  }

  for (const role of ROLE_DEFINITIONS) {
    await db
      .insert(adminRoles)
      .values({
        roleCode: role.roleCode,
        name: role.name,
        description: role.description,
        permissionsJson: JSON.stringify(role.permissions),
        isSystem: true,
      })
      .onConflictDoUpdate({
        target: adminRoles.roleCode,
        set: {
          name: role.name,
          description: role.description,
          permissionsJson: JSON.stringify(role.permissions),
        },
      });
  }

  for (const lvl of [
    { levelCode: 'VIP0', name: 'Standard Trader', feeDiscountPercent: '0.00', maxLeverage: 20, dailyWithdrawLimit: '0.00000000', description: 'Default paper-trading tier' },
    { levelCode: 'VIP1', name: 'Active Trader', feeDiscountPercent: '10.00', maxLeverage: 25, dailyWithdrawLimit: '0.00000000', description: 'Reduced practice fee tier' },
    { levelCode: 'VIP2', name: 'Pro Trader', feeDiscountPercent: '20.00', maxLeverage: 50, dailyWithdrawLimit: '0.00000000', description: 'Professional tier' },
  ]) {
    await db.insert(userLevels).values(lvl).onConflictDoNothing();
  }

  for (const cat of DEFAULT_CATEGORIES) {
    await db.insert(productCategories).values(cat).onConflictDoNothing();
  }

  for (const prod of DEFAULT_PRODUCTS) {
    await db.insert(products).values(prod).onConflictDoNothing();
  }

  const existingContracts = await db.select({ id: contractConfigurations.id }).from(contractConfigurations).limit(1);
  if (existingContracts.length === 0) {
    for (const prod of DEFAULT_PRODUCTS) {
      await db.insert(contractConfigurations).values({
        symbol: prod.symbol,
        contractType: prod.category === 'crypto' ? 'perpetual' : 'delivery',
        version: 1,
        durationsJson: '[60,120,180,300]',
        minOrderAmount: '10.00000000',
        maxOrderAmount: '50000.00000000',
        maxLeverage: 20,
        initialMarginRate: '0.050000',
        maintenanceMarginRate: '0.005000',
        feeRate: '0.000500',
        positionLimit: '250000.00000000',
        settlementSource: 'independent_market_feed',
        isActive: true,
      });
    }
  }

  for (const src of [
    { sourceCode: 'binance_public', name: 'Binance Public Market Data', endpoint: 'https://api.binance.com/api/v3', status: 'active' },
    { sourceCode: 'exchangerate_open', name: 'Open ExchangeRate FX Feed', endpoint: 'https://open.er-api.com/v6/latest/USD', status: 'active' },
    { sourceCode: 'yahoo_finance_metals', name: 'Precious Metals Spot Feed', endpoint: 'https://query1.finance.yahoo.com/v8/finance/chart', status: 'active' },
  ]) {
    await db.insert(marketDataSources).values(src).onConflictDoNothing();
  }

  for (const setting of DEFAULT_SETTINGS) {
    await db.insert(platformSettings).values(setting).onConflictDoNothing();
  }

  await db
    .insert(loanProducts)
    .values({
      productCode: 'PAPER_MARGIN_CALC',
      name: 'Illustrative Loan Calculator (Real Lending Disabled)',
      currency: 'USDT',
      minAmount: '100.00000000',
      maxAmount: '50000.00000000',
      durationsJson: '[7,15,30,60,90]',
      dailyRatePercent: '0.3000',
      isEnabled: false,
    })
    .onConflictDoNothing();

  // Verify and protect the original owner account by immutable ID (never by username)
  const existingOwners = await db
    .select({ id: administrators.id })
    .from(administrators)
    .where(eq(administrators.isOwner, true))
    .limit(1);

  if (existingOwners.length === 0) {
    const setupAudit = await db
      .select({ resourceId: auditLogs.resourceId })
      .from(auditLogs)
      .where(eq(auditLogs.action, 'admin.initial_setup'))
      .orderBy(asc(auditLogs.id))
      .limit(1);

    const ownerIdFromAudit = setupAudit[0]?.resourceId ? Number(setupAudit[0].resourceId) : null;
    const ownerRows = ownerIdFromAudit && Number.isInteger(ownerIdFromAudit)
      ? await db.select().from(administrators).where(eq(administrators.id, ownerIdFromAudit)).limit(1)
      : await db.select().from(administrators).orderBy(asc(administrators.id)).limit(1);

    if (ownerRows.length > 0) {
      const owner = ownerRows[0];
      const roleChanged = owner.roleCode !== 'super_admin' || owner.status !== 'active';
      await db
        .update(administrators)
        .set({
          isOwner: true,
          roleCode: 'super_admin',
          status: 'active',
          updatedAt: new Date(),
        })
        .where(eq(administrators.id, owner.id));

      if (roleChanged) {
        await db
          .update(adminSessions)
          .set({ revokedAt: new Date() })
          .where(eq(adminSessions.adminId, owner.id));

        await db.insert(auditLogs).values({
          adminId: owner.id,
          action: 'owner.integrity_restored',
          resourceType: 'administrators',
          resourceId: String(owner.id),
          previousValueJson: JSON.stringify({ roleCode: owner.roleCode, status: owner.status, isOwner: false }),
          newValueJson: JSON.stringify({ roleCode: 'super_admin', status: 'active', isOwner: true }),
          reason: 'Automatic original owner account protection and Super Administrator restoration',
          approvalStatus: 'approved',
          detailsJson: JSON.stringify({ ownerId: owner.id }),
        });
      }
    }
  }

  bootstrapped = true;
}
