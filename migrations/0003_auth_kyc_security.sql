-- Aurex Exchange Registration, KYC Identity Verification & Security Center Migration
-- Backward-compatible: preserves all existing customer accounts, balances, and records.

ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMP;
ALTER TABLE users ADD COLUMN IF NOT EXISTS privacy_accepted_at TIMESTAMP;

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
);

CREATE INDEX IF NOT EXISTS kyc_submissions_status_idx ON kyc_submissions(status);

CREATE TABLE IF NOT EXISTS withdrawal_whitelist_addresses (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  currency TEXT NOT NULL,
  network TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS withdrawal_whitelist_user_idx ON withdrawal_whitelist_addresses(user_id);
