-- Aurex Exchange Admin Panel & Shared Trading Platform Migration
-- Adds RBAC administrator tables, product/contract configuration, risk controls,
-- announcements, system settings, loans, strategies, and audit log columns.

ALTER TABLE users ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_status TEXT NOT NULL DEFAULT 'unverified';
ALTER TABLE users ADD COLUMN IF NOT EXISTS level_code TEXT NOT NULL DEFAULT 'VIP0';
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMP;

ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS admin_id INTEGER;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS previous_value_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS new_value_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS reason TEXT NOT NULL DEFAULT '';
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'approved';

CREATE TABLE IF NOT EXISTS user_levels (
  id SERIAL PRIMARY KEY,
  level_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  fee_discount_percent NUMERIC(6, 2) NOT NULL DEFAULT 0.00,
  max_leverage INTEGER NOT NULL DEFAULT 20,
  daily_withdraw_limit NUMERIC(20, 8) NOT NULL DEFAULT 0.00000000,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS admin_roles (
  id SERIAL PRIMARY KEY,
  role_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  permissions_json TEXT NOT NULL DEFAULT '[]',
  is_system BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS administrators (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role_code TEXT NOT NULL DEFAULT 'read_only_auditor',
  status TEXT NOT NULL DEFAULT 'active',
  two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  two_factor_secret TEXT,
  last_login_at TIMESTAMP,
  last_login_ip TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE administrators ADD COLUMN IF NOT EXISTS is_owner BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS admin_sessions (
  id SERIAL PRIMARY KEY,
  admin_id INTEGER NOT NULL REFERENCES administrators(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  ip_address TEXT NOT NULL DEFAULT 'unknown',
  user_agent TEXT NOT NULL DEFAULT 'unknown',
  expires_at TIMESTAMP NOT NULL,
  revoked_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS admin_sessions_admin_idx ON admin_sessions(admin_id);

CREATE TABLE IF NOT EXISTS product_categories (
  id SERIAL PRIMARY KEY,
  category_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  symbol TEXT NOT NULL UNIQUE,
  base_asset TEXT NOT NULL,
  quote_asset TEXT NOT NULL,
  name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'binance_public',
  display_order INTEGER NOT NULL DEFAULT 1,
  homepage_visible BOOLEAN NOT NULL DEFAULT TRUE,
  trading_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  min_order_amount NUMERIC(20, 8) NOT NULL DEFAULT 10.00000000,
  max_order_amount NUMERIC(20, 8) NOT NULL DEFAULT 100000.00000000,
  fee_rate NUMERIC(8, 6) NOT NULL DEFAULT 0.000500,
  schedule_json TEXT NOT NULL DEFAULT '{"mode":"24/7"}',
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS market_data_sources (
  id SERIAL PRIMARY KEY,
  source_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  last_checked_at TIMESTAMP,
  latency_ms INTEGER
);

CREATE TABLE IF NOT EXISTS contract_configurations (
  id SERIAL PRIMARY KEY,
  symbol TEXT NOT NULL,
  contract_type TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  durations_json TEXT NOT NULL DEFAULT '[60,120,180,300]',
  min_order_amount NUMERIC(20, 8) NOT NULL DEFAULT 10.00000000,
  max_order_amount NUMERIC(20, 8) NOT NULL DEFAULT 50000.00000000,
  max_leverage INTEGER NOT NULL DEFAULT 20,
  initial_margin_rate NUMERIC(8, 6) NOT NULL DEFAULT 0.050000,
  maintenance_margin_rate NUMERIC(8, 6) NOT NULL DEFAULT 0.005000,
  fee_rate NUMERIC(8, 6) NOT NULL DEFAULT 0.000500,
  position_limit NUMERIC(20, 8) NOT NULL DEFAULT 250000.00000000,
  settlement_source TEXT NOT NULL DEFAULT 'independent_market_feed',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  effective_from TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by_admin_id INTEGER
);

CREATE TABLE IF NOT EXISTS risk_controls (
  id SERIAL PRIMARY KEY,
  control_code TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL DEFAULT 'global',
  target_symbol TEXT NOT NULL DEFAULT 'ALL',
  control_type TEXT NOT NULL,
  rule_value TEXT NOT NULL DEFAULT '',
  start_time TIMESTAMP,
  end_time TIMESTAMP,
  reason TEXT NOT NULL DEFAULT '',
  approval_status TEXT NOT NULL DEFAULT 'approved',
  status TEXT NOT NULL DEFAULT 'active',
  created_by_admin_id INTEGER,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS announcements (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'notice',
  priority TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'draft',
  published_at TIMESTAMP,
  created_by_admin_id INTEGER,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS platform_settings (
  id SERIAL PRIMARY KEY,
  category TEXT NOT NULL,
  setting_key TEXT NOT NULL,
  value_json TEXT NOT NULL,
  is_secret BOOLEAN NOT NULL DEFAULT FALSE,
  effective_date TEXT,
  updated_by_admin_id INTEGER,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(category, setting_key)
);

CREATE TABLE IF NOT EXISTS loan_products (
  id SERIAL PRIMARY KEY,
  product_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USDT',
  min_amount NUMERIC(20, 8) NOT NULL DEFAULT 100.00000000,
  max_amount NUMERIC(20, 8) NOT NULL DEFAULT 50000.00000000,
  durations_json TEXT NOT NULL DEFAULT '[7,15,30,60,90]',
  daily_rate_percent NUMERIC(8, 4) NOT NULL DEFAULT 0.3000,
  is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS loan_applications (
  id SERIAL PRIMARY KEY,
  application_code TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  currency TEXT NOT NULL DEFAULT 'USDT',
  amount NUMERIC(20, 8) NOT NULL,
  duration_days INTEGER NOT NULL,
  daily_rate_percent NUMERIC(8, 4) NOT NULL,
  status TEXT NOT NULL DEFAULT 'disabled_provider',
  reviewer_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS loans (
  id SERIAL PRIMARY KEY,
  loan_code TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  currency TEXT NOT NULL DEFAULT 'USDT',
  principal_amount NUMERIC(20, 8) NOT NULL,
  outstanding_principal NUMERIC(20, 8) NOT NULL,
  daily_rate_percent NUMERIC(8, 4) NOT NULL,
  status TEXT NOT NULL DEFAULT 'closed',
  issued_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  due_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS repayments (
  id SERIAL PRIMARY KEY,
  repayment_code TEXT NOT NULL UNIQUE,
  loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount NUMERIC(20, 8) NOT NULL,
  paid_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS strategies (
  id SERIAL PRIMARY KEY,
  strategy_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  symbol TEXT NOT NULL,
  strategy_type TEXT NOT NULL DEFAULT 'grid',
  config_json TEXT NOT NULL DEFAULT '{}',
  is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS strategy_orders (
  id SERIAL PRIMARY KEY,
  order_code TEXT NOT NULL UNIQUE,
  strategy_id INTEGER NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  allocated_amount NUMERIC(20, 8) NOT NULL,
  realized_pnl NUMERIC(20, 8) NOT NULL DEFAULT 0.00000000,
  status TEXT NOT NULL DEFAULT 'stopped',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS faqs (
  id SERIAL PRIMARY KEY,
  category TEXT NOT NULL DEFAULT 'general',
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 1,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_admin_notes (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  admin_id INTEGER REFERENCES administrators(id) ON DELETE SET NULL,
  note TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
