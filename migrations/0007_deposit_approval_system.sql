-- Aurex Exchange Complete Deposit Verification & Administrator Approval System
-- Backward-compatible: preserves all existing deposits, balances, and ledger records.

ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS approved_amount NUMERIC(20, 8);
ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS rejection_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS reviewed_by_admin_id INTEGER REFERENCES administrators(id) ON DELETE SET NULL;
ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMP;
ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS completed_at TIMESTAMP;
ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS credited_at TIMESTAMP;
ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP;
ALTER TABLE deposit_records ADD COLUMN IF NOT EXISTS verification_note TEXT NOT NULL DEFAULT '';
