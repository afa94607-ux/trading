import { sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  adminRoles,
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

  bootstrapped = true;
}
