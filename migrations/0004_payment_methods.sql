-- Aurex Exchange Payment Method Management & Deposit/Withdrawal Configuration Migration
-- Backward-compatible: preserves all existing customer accounts, balances, and records.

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
);

ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS country TEXT NOT NULL DEFAULT '';
ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS bank_code TEXT NOT NULL DEFAULT '';
ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS proof_ref TEXT NOT NULL DEFAULT '';
ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS deposit_records_idempotency_idx ON deposit_records(user_id, idempotency_key);

ALTER TABLE withdrawal_records ADD COLUMN IF NOT EXISTS country TEXT NOT NULL DEFAULT '';
ALTER TABLE withdrawal_records ADD COLUMN IF NOT EXISTS bank_code TEXT NOT NULL DEFAULT '';
ALTER TABLE withdrawal_records ADD COLUMN IF NOT EXISTS account_name TEXT NOT NULL DEFAULT '';
ALTER TABLE withdrawal_records ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS withdrawal_records_idempotency_idx ON withdrawal_records(user_id, idempotency_key);
