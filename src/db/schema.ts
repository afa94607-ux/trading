import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

// 1. Users
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    accountNumber: text('account_number').notNull().unique(),
    email: text('email').notNull().unique(),
    phone: text('phone'),
    passwordHash: text('password_hash'),
    emailVerified: boolean('email_verified').default(false).notNull(),
    phoneVerified: boolean('phone_verified').default(false).notNull(),
    twoFactorEnabled: boolean('two_factor_enabled').default(false).notNull(),
    twoFactorSecret: text('two_factor_secret'),
    country: text('country').default('US').notNull(),
    language: text('language').default('en').notNull(),
    theme: text('theme').default('light').notNull(),
    role: text('role').default('trader').notNull(),
    status: text('status').default('active').notNull(), // 'active' | 'restricted' | 'suspended'
    kycStatus: text('kyc_status').default('unverified').notNull(), // 'unverified' | 'pending' | 'verified' | 'rejected' | 'additional_info_required'
    levelCode: text('level_code').default('VIP0').notNull(),
    termsAcceptedAt: timestamp('terms_accepted_at'),
    privacyAcceptedAt: timestamp('privacy_accepted_at'),
    lastLoginAt: timestamp('last_login_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('users_uid_idx').on(table.uid),
    uniqueIndex('users_email_idx').on(table.email),
  ]
);

// 2. User Profiles
export const userProfiles = pgTable('user_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  displayName: text('display_name').default('').notNull(),
  avatarUrl: text('avatar_url'),
  preferredCurrency: text('preferred_currency').default('USDT').notNull(),
  notificationsEnabled: boolean('notifications_enabled').default(true).notNull(),
  priceAlertsEnabled: boolean('price_alerts_enabled').default(true).notNull(),
  securityAlertsEnabled: boolean('security_alerts_enabled').default(true).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 3. Sessions
export const sessions = pgTable(
  'sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    deviceInfo: text('device_info').default('Web Browser').notNull(),
    ipAddress: text('ip_address').default('unknown').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    revokedAt: timestamp('revoked_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('sessions_user_id_idx').on(table.userId)]
);

// 4. Verification Codes
export const verificationCodes = pgTable(
  'verification_codes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    target: text('target').notNull(),
    purpose: text('purpose').notNull(), // 'register' | 'reset_password' | 'verify_email' | '2fa'
    codeHash: text('code_hash').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    consumedAt: timestamp('consumed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('verification_codes_target_idx').on(table.target, table.purpose)]
);

// 5. Practice Wallets (fixed-point numeric(20, 8))
export const practiceWallets = pgTable(
  'practice_wallets',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    currency: text('currency').notNull(), // 'USDT' | 'BTC' | 'ETH' | 'SOL' | 'DOGE' | 'XRP' | 'BNB' | 'ADA' | 'TRX' | 'XAU' | 'XAG'
    availableBalance: numeric('available_balance', { precision: 20, scale: 8 })
      .default('0.00000000')
      .notNull(),
    reservedMargin: numeric('reserved_margin', { precision: 20, scale: 8 })
      .default('0.00000000')
      .notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('practice_wallets_user_currency_idx').on(table.userId, table.currency),
  ]
);

// 6. Immutable Ledger Entries
export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    currency: text('currency').notNull(),
    entryType: text('entry_type').notNull(), // 'initial_grant' | 'practice_topup' | 'order_margin_lock' | 'order_fee' | 'settlement_payout' | 'position_close' | 'conversion_debit' | 'conversion_credit' | 'unresolved_refund'
    amount: numeric('amount', { precision: 20, scale: 8 }).notNull(),
    balanceAfter: numeric('balance_after', { precision: 20, scale: 8 }).notNull(),
    referenceType: text('reference_type').notNull(),
    referenceId: text('reference_id').notNull(),
    description: text('description').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('ledger_entries_user_id_idx').on(table.userId, table.createdAt)]
);

// 7. Trading Pairs
export const tradingPairs = pgTable('trading_pairs', {
  id: serial('id').primaryKey(),
  symbol: text('symbol').notNull().unique(),
  baseAsset: text('base_asset').notNull(),
  quoteAsset: text('quote_asset').notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(), // 'crypto' | 'forex' | 'metals'
  minOrderSize: numeric('min_order_size', { precision: 20, scale: 8 }).default('10.00000000').notNull(),
  pricePrecision: integer('price_precision').default(2).notNull(),
  qtyPrecision: integer('qty_precision').default(4).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
});

// 8. Market Data Cache
export const marketDataCache = pgTable('market_data_cache', {
  id: serial('id').primaryKey(),
  symbol: text('symbol').notNull().unique(),
  lastPrice: numeric('last_price', { precision: 20, scale: 8 }),
  change24h: numeric('change_24h', { precision: 10, scale: 4 }),
  high24h: numeric('high_24h', { precision: 20, scale: 8 }),
  low24h: numeric('low_24h', { precision: 20, scale: 8 }),
  volume24h: numeric('volume_24h', { precision: 24, scale: 8 }),
  source: text('source').default('unavailable').notNull(),
  status: text('status').default('unavailable').notNull(), // 'live' | 'delayed' | 'unavailable'
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 9. Orders
export const orders = pgTable(
  'orders',
  {
    id: serial('id').primaryKey(),
    orderCode: text('order_code').notNull().unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    symbol: text('symbol').notNull(),
    contractType: text('contract_type').notNull(), // 'delivery' | 'perpetual' | 'usdt_m'
    side: text('side').notNull(), // 'up' | 'down' | 'long' | 'short'
    orderType: text('order_type').default('market').notNull(), // 'market' | 'limit'
    marginMode: text('margin_mode').default('cross').notNull(), // 'cross' | 'isolated'
    leverage: integer('leverage').default(1).notNull(),
    durationSeconds: integer('duration_seconds'),
    payoutRate: numeric('payout_rate', { precision: 8, scale: 4 }),
    quantity: numeric('quantity', { precision: 20, scale: 8 }).notNull(),
    limitPrice: numeric('limit_price', { precision: 20, scale: 8 }),
    executedPrice: numeric('executed_price', { precision: 20, scale: 8 }),
    notionalAmount: numeric('notional_amount', { precision: 20, scale: 8 }).notNull(),
    marginRequired: numeric('margin_required', { precision: 20, scale: 8 }).notNull(),
    feeAmount: numeric('fee_amount', { precision: 20, scale: 8 }).default('0.00000000').notNull(),
    stopLoss: numeric('stop_loss', { precision: 20, scale: 8 }),
    takeProfit: numeric('take_profit', { precision: 20, scale: 8 }),
    status: text('status').default('filled').notNull(), // 'pending' | 'filled' | 'cancelled' | 'rejected'
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('orders_user_id_idx').on(table.userId, table.createdAt),
    uniqueIndex('orders_user_idempotency_idx').on(table.userId, table.idempotencyKey),
  ]
);

// 10. Positions
export const positions = pgTable(
  'positions',
  {
    id: serial('id').primaryKey(),
    positionCode: text('position_code').notNull().unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
    symbol: text('symbol').notNull(),
    contractType: text('contract_type').notNull(), // 'delivery' | 'perpetual' | 'usdt_m'
    direction: text('direction').notNull(), // 'up' | 'down' | 'long' | 'short'
    marginMode: text('margin_mode').default('cross').notNull(),
    leverage: integer('leverage').default(1).notNull(),
    quantity: numeric('quantity', { precision: 20, scale: 8 }).notNull(),
    stakeAmount: numeric('stake_amount', { precision: 20, scale: 8 }).notNull(),
    marginUsed: numeric('margin_used', { precision: 20, scale: 8 }).notNull(),
    entryPrice: numeric('entry_price', { precision: 20, scale: 8 }).notNull(),
    closePrice: numeric('close_price', { precision: 20, scale: 8 }),
    liquidationPrice: numeric('liquidation_price', { precision: 20, scale: 8 }),
    stopLoss: numeric('stop_loss', { precision: 20, scale: 8 }),
    takeProfit: numeric('take_profit', { precision: 20, scale: 8 }),
    feeAmount: numeric('fee_amount', { precision: 20, scale: 8 }).default('0.00000000').notNull(),
    realizedPnl: numeric('realized_pnl', { precision: 20, scale: 8 }).default('0.00000000').notNull(),
    payoutRate: numeric('payout_rate', { precision: 8, scale: 4 }),
    durationSeconds: integer('duration_seconds'),
    openedAt: timestamp('opened_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at'),
    closedAt: timestamp('closed_at'),
    status: text('status').default('open').notNull(), // 'open' | 'closed' | 'settled_win' | 'settled_loss' | 'settled_draw' | 'liquidated' | 'unresolved'
  },
  (table) => [
    index('positions_user_status_idx').on(table.userId, table.status),
    index('positions_expires_idx').on(table.status, table.expiresAt),
  ]
);

// 11. Contract Settlements (prevents duplicate settlements via unique positionId)
export const contractSettlements = pgTable('contract_settlements', {
  id: serial('id').primaryKey(),
  positionId: integer('position_id')
    .references(() => positions.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  symbol: text('symbol').notNull(),
  openingPrice: numeric('opening_price', { precision: 20, scale: 8 }).notNull(),
  closingPrice: numeric('closing_price', { precision: 20, scale: 8 }),
  priceSource: text('price_source').notNull(),
  outcome: text('outcome').notNull(), // 'win' | 'loss' | 'draw' | 'unresolved' | 'closed' | 'liquidated'
  payoutAmount: numeric('payout_amount', { precision: 20, scale: 8 }).notNull(),
  pnlAmount: numeric('pnl_amount', { precision: 20, scale: 8 }).notNull(),
  settledAt: timestamp('settled_at').defaultNow().notNull(),
});

// 12. Deposit Interface Records (Practice mode & future authorized integration)
export const depositRecords = pgTable(
  'deposit_records',
  {
    id: serial('id').primaryKey(),
    recordCode: text('record_code').notNull().unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    method: text('method').notNull(), // 'local_bank' | 'usdt_trc20' | 'practice_grant'
    currency: text('currency').notNull(),
    network: text('network').default('PRACTICE').notNull(),
    country: text('country').default('').notNull(),
    bankCode: text('bank_code').default('').notNull(),
    proofRef: text('proof_ref').default('').notNull(),
    idempotencyKey: text('idempotency_key'),
    amount: numeric('amount', { precision: 20, scale: 8 }).notNull(),
    approvedAmount: numeric('approved_amount', { precision: 20, scale: 8 }),
    referenceNote: text('reference_note').default('').notNull(),
    status: text('status').default('completed_practice').notNull(),
    mode: text('mode').default('paper').notNull(),
    rejectionReason: text('rejection_reason').default('').notNull(),
    reviewedByAdminId: integer('reviewed_by_admin_id').references(() => administrators.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at'),
    completedAt: timestamp('completed_at'),
    creditedAt: timestamp('credited_at'),
    verifiedAt: timestamp('verified_at'),
    verificationNote: text('verification_note').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('deposit_records_user_idx').on(table.userId, table.createdAt)]
);

// 13. Withdrawal Interface Records (Real withdrawals disabled; practice record log)
export const withdrawalRecords = pgTable(
  'withdrawal_records',
  {
    id: serial('id').primaryKey(),
    recordCode: text('record_code').notNull().unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    method: text('method').notNull(), // 'crypto' | 'bank' | 'local_bank' | 'usdt_trc20'
    currency: text('currency').notNull(),
    network: text('network').notNull(),
    country: text('country').default('').notNull(),
    bankCode: text('bank_code').default('').notNull(),
    accountName: text('account_name').default('').notNull(),
    idempotencyKey: text('idempotency_key'),
    destinationAddress: text('destination_address').notNull(),
    amount: numeric('amount', { precision: 20, scale: 8 }).notNull(),
    feeAmount: numeric('fee_amount', { precision: 20, scale: 8 }).notNull(),
    netAmount: numeric('net_amount', { precision: 20, scale: 8 }).notNull(),
    status: text('status').default('cancelled').notNull(), // 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled'
    mode: text('mode').default('paper_disabled').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('withdrawal_records_user_idx').on(table.userId, table.createdAt)]
);

// 14. Notifications
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    category: text('category').default('system').notNull(),
    isRead: boolean('is_read').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_user_idx').on(table.userId, table.createdAt)]
);

// 15. Favorites
export const favorites = pgTable(
  'favorites',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    symbol: text('symbol').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('favorites_user_symbol_idx').on(table.userId, table.symbol)]
);

// 16. Support Tickets
export const supportTickets = pgTable(
  'support_tickets',
  {
    id: serial('id').primaryKey(),
    ticketCode: text('ticket_code').notNull().unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    subject: text('subject').notNull(),
    category: text('category').default('general').notNull(),
    status: text('status').default('open').notNull(), // 'open' | 'in_progress' | 'resolved'
    messagesJson: text('messages_json').default('[]').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('support_tickets_user_idx').on(table.userId, table.createdAt)]
);

// 17. Security Events
export const securityEvents = pgTable(
  'security_events',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    eventType: text('event_type').notNull(),
    ipAddress: text('ip_address').default('unknown').notNull(),
    userAgent: text('user_agent').default('unknown').notNull(),
    metadataJson: text('metadata_json').default('{}').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('security_events_user_idx').on(table.userId, table.createdAt)]
);

// 18. Audit Logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    adminId: integer('admin_id'),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id').default('').notNull(),
    previousValueJson: text('previous_value_json').default('{}').notNull(),
    newValueJson: text('new_value_json').default('{}').notNull(),
    reason: text('reason').default('').notNull(),
    approvalStatus: text('approval_status').default('approved').notNull(),
    detailsJson: text('details_json').default('{}').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_logs_user_idx').on(table.userId, table.createdAt)]
);

// 19. User Levels
export const userLevels = pgTable('user_levels', {
  id: serial('id').primaryKey(),
  levelCode: text('level_code').notNull().unique(),
  name: text('name').notNull(),
  feeDiscountPercent: numeric('fee_discount_percent', { precision: 6, scale: 2 }).default('0.00').notNull(),
  maxLeverage: integer('max_leverage').default(20).notNull(),
  dailyWithdrawLimit: numeric('daily_withdraw_limit', { precision: 20, scale: 8 }).default('0.00000000').notNull(),
  description: text('description').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 20. Admin Roles
export const adminRoles = pgTable('admin_roles', {
  id: serial('id').primaryKey(),
  roleCode: text('role_code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').default('').notNull(),
  permissionsJson: text('permissions_json').default('[]').notNull(),
  isSystem: boolean('is_system').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 21. Administrators
export const administrators = pgTable('administrators', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  email: text('email').unique(),
  passwordHash: text('password_hash').notNull(),
  roleCode: text('role_code').default('read_only_auditor').notNull(),
  isOwner: boolean('is_owner').default(false).notNull(),
  status: text('status').default('active').notNull(), // 'active' | 'disabled'
  twoFactorEnabled: boolean('two_factor_enabled').default(false).notNull(),
  twoFactorSecret: text('two_factor_secret'),
  lastLoginAt: timestamp('last_login_at'),
  lastLoginIp: text('last_login_ip'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 22. Admin Sessions
export const adminSessions = pgTable(
  'admin_sessions',
  {
    id: serial('id').primaryKey(),
    adminId: integer('admin_id')
      .references(() => administrators.id, { onDelete: 'cascade' })
      .notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    ipAddress: text('ip_address').default('unknown').notNull(),
    userAgent: text('user_agent').default('unknown').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    revokedAt: timestamp('revoked_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('admin_sessions_admin_idx').on(table.adminId)]
);

// 23. Product Categories
export const productCategories = pgTable('product_categories', {
  id: serial('id').primaryKey(),
  categoryCode: text('category_code').notNull().unique(), // 'crypto' | 'forex' | 'metals'
  name: text('name').notNull(),
  displayOrder: integer('display_order').default(1).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
});

// 24. Products (Authoritative market product config synced to Trading Page)
export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  symbol: text('symbol').notNull().unique(),
  baseAsset: text('base_asset').notNull(),
  quoteAsset: text('quote_asset').notNull(),
  name: text('name').notNull(),
  displayName: text('display_name').notNull(),
  icon: text('icon').default('').notNull(),
  category: text('category').notNull(), // 'crypto' | 'forex' | 'metals'
  provider: text('provider').default('binance_public').notNull(),
  displayOrder: integer('display_order').default(1).notNull(),
  homepageVisible: boolean('homepage_visible').default(true).notNull(),
  tradingEnabled: boolean('trading_enabled').default(true).notNull(),
  minOrderAmount: numeric('min_order_amount', { precision: 20, scale: 8 }).default('10.00000000').notNull(),
  maxOrderAmount: numeric('max_order_amount', { precision: 20, scale: 8 }).default('100000.00000000').notNull(),
  feeRate: numeric('fee_rate', { precision: 8, scale: 6 }).default('0.000500').notNull(),
  scheduleJson: text('schedule_json').default('{"mode":"24/7"}').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 25. Market Data Sources
export const marketDataSources = pgTable('market_data_sources', {
  id: serial('id').primaryKey(),
  sourceCode: text('source_code').notNull().unique(),
  name: text('name').notNull(),
  endpoint: text('endpoint').notNull(),
  status: text('status').default('active').notNull(),
  lastCheckedAt: timestamp('last_checked_at'),
  latencyMs: integer('latency_ms'),
});

// 26. Contract Configurations (Versioned)
export const contractConfigurations = pgTable('contract_configurations', {
  id: serial('id').primaryKey(),
  symbol: text('symbol').notNull(),
  contractType: text('contract_type').notNull(), // 'delivery' | 'perpetual' | 'usdt_m'
  version: integer('version').default(1).notNull(),
  durationsJson: text('durations_json').default('[60,120,180,300]').notNull(),
  minOrderAmount: numeric('min_order_amount', { precision: 20, scale: 8 }).default('10.00000000').notNull(),
  maxOrderAmount: numeric('max_order_amount', { precision: 20, scale: 8 }).default('50000.00000000').notNull(),
  maxLeverage: integer('max_leverage').default(20).notNull(),
  initialMarginRate: numeric('initial_margin_rate', { precision: 8, scale: 6 }).default('0.050000').notNull(),
  maintenanceMarginRate: numeric('maintenance_margin_rate', { precision: 8, scale: 6 }).default('0.005000').notNull(),
  feeRate: numeric('fee_rate', { precision: 8, scale: 6 }).default('0.000500').notNull(),
  positionLimit: numeric('position_limit', { precision: 20, scale: 8 }).default('250000.00000000').notNull(),
  settlementSource: text('settlement_source').default('independent_market_feed').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  effectiveFrom: timestamp('effective_from').defaultNow().notNull(),
  createdByAdminId: integer('created_by_admin_id'),
});

// 27. Risk Controls
export const riskControls = pgTable('risk_controls', {
  id: serial('id').primaryKey(),
  controlCode: text('control_code').notNull().unique(),
  scope: text('scope').default('global').notNull(), // 'global' | 'market' | 'account'
  targetSymbol: text('target_symbol').default('ALL').notNull(),
  controlType: text('control_type').notNull(), // 'order_halt' | 'max_order_size' | 'max_position_size' | 'exposure_limit' | 'circuit_breaker' | 'stale_data_guard' | 'maintenance'
  ruleValue: text('rule_value').default('').notNull(),
  startTime: timestamp('start_time'),
  endTime: timestamp('end_time'),
  reason: text('reason').default('').notNull(),
  approvalStatus: text('approval_status').default('approved').notNull(), // 'pending' | 'approved' | 'rejected'
  status: text('status').default('active').notNull(), // 'active' | 'inactive'
  createdByAdminId: integer('created_by_admin_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 28. Announcements
export const announcements = pgTable('announcements', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  category: text('category').default('notice').notNull(), // 'notice' | 'maintenance' | 'banner' | 'listing'
  priority: text('priority').default('normal').notNull(), // 'normal' | 'high' | 'urgent'
  status: text('status').default('draft').notNull(), // 'draft' | 'published' | 'archived'
  publishedAt: timestamp('published_at'),
  createdByAdminId: integer('created_by_admin_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 29. Platform Settings (System Parameters)
export const platformSettings = pgTable(
  'platform_settings',
  {
    id: serial('id').primaryKey(),
    category: text('category').notNull(), // 'market' | 'account' | 'fund' | 'email_sms' | 'content' | 'language' | 'general'
    settingKey: text('setting_key').notNull(),
    valueJson: text('value_json').notNull(),
    isSecret: boolean('is_secret').default(false).notNull(),
    effectiveDate: text('effective_date'),
    updatedByAdminId: integer('updated_by_admin_id'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('platform_settings_cat_key_idx').on(table.category, table.settingKey)]
);

// 30. Loan Products, Applications, Loans & Repayments
export const loanProducts = pgTable('loan_products', {
  id: serial('id').primaryKey(),
  productCode: text('product_code').notNull().unique(),
  name: text('name').notNull(),
  currency: text('currency').default('USDT').notNull(),
  minAmount: numeric('min_amount', { precision: 20, scale: 8 }).default('100.00000000').notNull(),
  maxAmount: numeric('max_amount', { precision: 20, scale: 8 }).default('50000.00000000').notNull(),
  durationsJson: text('durations_json').default('[7,15,30,60,90]').notNull(),
  dailyRatePercent: numeric('daily_rate_percent', { precision: 8, scale: 4 }).default('0.3000').notNull(),
  isEnabled: boolean('is_enabled').default(false).notNull(), // Disabled until authorized lending provider
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const loanApplications = pgTable('loan_applications', {
  id: serial('id').primaryKey(),
  applicationCode: text('application_code').notNull().unique(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  currency: text('currency').default('USDT').notNull(),
  amount: numeric('amount', { precision: 20, scale: 8 }).notNull(),
  durationDays: integer('duration_days').notNull(),
  dailyRatePercent: numeric('daily_rate_percent', { precision: 8, scale: 4 }).notNull(),
  status: text('status').default('disabled_provider').notNull(),
  reviewerNote: text('reviewer_note').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const loans = pgTable('loans', {
  id: serial('id').primaryKey(),
  loanCode: text('loan_code').notNull().unique(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  currency: text('currency').default('USDT').notNull(),
  principalAmount: numeric('principal_amount', { precision: 20, scale: 8 }).notNull(),
  outstandingPrincipal: numeric('outstanding_principal', { precision: 20, scale: 8 }).notNull(),
  dailyRatePercent: numeric('daily_rate_percent', { precision: 8, scale: 4 }).notNull(),
  status: text('status').default('closed').notNull(),
  issuedAt: timestamp('issued_at').defaultNow().notNull(),
  dueAt: timestamp('due_at'),
});

export const repayments = pgTable('repayments', {
  id: serial('id').primaryKey(),
  repaymentCode: text('repayment_code').notNull().unique(),
  loanId: integer('loan_id').references(() => loans.id, { onDelete: 'cascade' }).notNull(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  amount: numeric('amount', { precision: 20, scale: 8 }).notNull(),
  paidAt: timestamp('paid_at').defaultNow().notNull(),
});

// 31. Smart Trading Strategies & Strategy Orders
export const strategies = pgTable('strategies', {
  id: serial('id').primaryKey(),
  strategyCode: text('strategy_code').notNull().unique(),
  name: text('name').notNull(),
  symbol: text('symbol').notNull(),
  strategyType: text('strategy_type').default('grid').notNull(),
  configJson: text('config_json').default('{}').notNull(),
  isEnabled: boolean('is_enabled').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const strategyOrders = pgTable('strategy_orders', {
  id: serial('id').primaryKey(),
  orderCode: text('order_code').notNull().unique(),
  strategyId: integer('strategy_id').references(() => strategies.id, { onDelete: 'cascade' }).notNull(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  symbol: text('symbol').notNull(),
  allocatedAmount: numeric('allocated_amount', { precision: 20, scale: 8 }).notNull(),
  realizedPnl: numeric('realized_pnl', { precision: 20, scale: 8 }).default('0.00000000').notNull(),
  status: text('status').default('stopped').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 32. FAQs & Customer Management Notes
export const faqs = pgTable('faqs', {
  id: serial('id').primaryKey(),
  category: text('category').default('general').notNull(),
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  displayOrder: integer('display_order').default(1).notNull(),
  isPublished: boolean('is_published').default(true).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userAdminNotes = pgTable('user_admin_notes', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  adminId: integer('admin_id').references(() => administrators.id, { onDelete: 'set null' }),
  note: text('note').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 33. Customer KYC Identity Verification Submissions
export const kycSubmissions = pgTable('kyc_submissions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull().unique(),
  country: text('country').notNull(),
  fullName: text('full_name').notNull(),
  dateOfBirth: text('date_of_birth').default('').notNull(),
  idType: text('id_type').default('passport').notNull(),
  idNumberMasked: text('id_number_masked').notNull(),
  idNumberHash: text('id_number_hash').notNull(),
  documentFrontRef: text('document_front_ref').default('').notNull(),
  documentBackRef: text('document_back_ref').default('').notNull(),
  selfieRef: text('selfie_ref').default('').notNull(),
  providerName: text('provider_name').default('manual_compliance').notNull(),
  providerReference: text('provider_reference').default('').notNull(),
  status: text('status').default('not_submitted').notNull(), // 'not_submitted' | 'pending_review' | 'approved' | 'rejected' | 'additional_info_required'
  reviewerAdminId: integer('reviewer_admin_id').references(() => administrators.id, { onDelete: 'set null' }),
  reviewNote: text('review_note').default('').notNull(),
  submittedAt: timestamp('submitted_at'),
  reviewedAt: timestamp('reviewed_at'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 34. Withdrawal Address Whitelist
export const withdrawalWhitelistAddresses = pgTable('withdrawal_whitelist_addresses', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  currency: text('currency').notNull(),
  network: text('network').notNull(),
  label: text('label').default('').notNull(),
  address: text('address').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 35. Payment Methods & Country/Bank Configuration
export const paymentMethodsConfig = pgTable('payment_methods_config', {
  id: serial('id').primaryKey(),
  methodCode: text('method_code').notNull().unique(), // 'local_bank' | 'usdt_trc20'
  displayName: text('display_name').notNull(),
  countryCode: text('country_code').default('KH').notNull(),
  enabled: boolean('enabled').default(false).notNull(),
  providerName: text('provider_name').default('none').notNull(),
  minDeposit: numeric('min_deposit', { precision: 20, scale: 8 }).default('10.00000000').notNull(),
  maxDeposit: numeric('max_deposit', { precision: 20, scale: 8 }).default('50000.00000000').notNull(),
  minWithdrawal: numeric('min_withdrawal', { precision: 20, scale: 8 }).default('10.00000000').notNull(),
  maxWithdrawal: numeric('max_withdrawal', { precision: 20, scale: 8 }).default('50000.00000000').notNull(),
  withdrawalFeePercent: numeric('withdrawal_fee_percent', { precision: 8, scale: 4 }).default('0.5000').notNull(),
  withdrawalFlatFee: numeric('withdrawal_flat_fee', { precision: 20, scale: 8 }).default('1.00000000').notNull(),
  confirmationsRequired: integer('confirmations_required').default(1).notNull(),
  supportedCountriesJson: text('supported_countries_json').default('["KH","TH","VN","SG","MY","US"]').notNull(),
  supportedBanksJson: text('supported_banks_json').default('[]').notNull(),
  instructionsText: text('instructions_text').default('').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 36. Local Bank Accounts (Admin Managed)
export const localBankAccounts = pgTable('local_bank_accounts', {
  id: serial('id').primaryKey(),
  countryCode: text('country_code').default('KH').notNull(),
  bankName: text('bank_name').notNull(),
  bankLogoUrl: text('bank_logo_url').default('').notNull(),
  accountHolderName: text('account_holder_name').notNull(),
  accountNumber: text('account_number').notNull(),
  branch: text('branch').default('').notNull(),
  instructions: text('instructions').default('').notNull(),
  qrImageData: text('qr_image_data').default('').notNull(),
  minDeposit: numeric('min_deposit', { precision: 20, scale: 8 }).default('10.00000000').notNull(),
  maxDeposit: numeric('max_deposit', { precision: 20, scale: 8 }).default('50000.00000000').notNull(),
  status: text('status').default('inactive').notNull(), // 'active' | 'inactive'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 37. KHQR Configuration (Admin Managed)
export const khqrConfigs = pgTable('khqr_configs', {
  id: serial('id').primaryKey(),
  merchantName: text('merchant_name').default('').notNull(),
  bankName: text('bank_name').default('').notNull(),
  countryCode: text('country_code').default('KH').notNull(),
  merchantAccountId: text('merchant_account_id').default('').notNull(),
  currency: text('currency').default('USD').notNull(),
  qrImageData: text('qr_image_data').default('').notNull(),
  instructions: text('instructions').default('').notNull(),
  minDeposit: numeric('min_deposit', { precision: 20, scale: 8 }).default('10.00000000').notNull(),
  maxDeposit: numeric('max_deposit', { precision: 20, scale: 8 }).default('50000.00000000').notNull(),
  status: text('status').default('inactive').notNull(), // 'active' | 'inactive'
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 39. Permanent QR Image Storage (PostgreSQL-backed, survives redeployments)
export const paymentQrImages = pgTable('payment_qr_images', {
  id: serial('id').primaryKey(),
  mimeType: text('mime_type').notNull(),
  fileName: text('file_name').default('khqr.png').notNull(),
  byteSize: integer('byte_size').notNull(),
  dataBase64: text('data_base64').notNull(),
  uploadedByAdminId: integer('uploaded_by_admin_id').references(() => administrators.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 38. USDT TRC20 Configuration (Admin Managed)
export const usdtTrc20Configs = pgTable('usdt_trc20_configs', {
  id: serial('id').primaryKey(),
  receivingAddress: text('receiving_address').default('').notNull(),
  qrImageData: text('qr_image_data').default('').notNull(),
  minDeposit: numeric('min_deposit', { precision: 20, scale: 8 }).default('10.00000000').notNull(),
  maxDeposit: numeric('max_deposit', { precision: 20, scale: 8 }).default('100000.00000000').notNull(),
  networkFee: text('network_fee').default('1.00 USDT').notNull(),
  instructions: text('instructions').default('').notNull(),
  status: text('status').default('inactive').notNull(), // 'active' | 'inactive'
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Drizzle Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(userProfiles, {
    fields: [users.id],
    references: [userProfiles.userId],
  }),
  wallets: many(practiceWallets),
  orders: many(orders),
  positions: many(positions),
  favorites: many(favorites),
  notifications: many(notifications),
  supportTickets: many(supportTickets),
  securityEvents: many(securityEvents),
}));
