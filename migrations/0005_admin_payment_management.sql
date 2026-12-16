-- Aurex Exchange Admin Payment Management (Local Banks, KHQR, USDT TRC20)
-- Backward-compatible: preserves all existing customer accounts, balances, and records.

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
);

CREATE INDEX IF NOT EXISTS local_bank_accounts_country_idx ON local_bank_accounts(country_code, status);

CREATE TABLE IF NOT EXISTS khqr_configs (
  id SERIAL PRIMARY KEY,
  merchant_name TEXT NOT NULL DEFAULT '',
  merchant_account_id TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'USD',
  qr_image_data TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  min_deposit NUMERIC(20, 8) NOT NULL DEFAULT 10.00000000,
  max_deposit NUMERIC(20, 8) NOT NULL DEFAULT 50000.00000000,
  status TEXT NOT NULL DEFAULT 'inactive',
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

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
);
