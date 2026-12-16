-- Aurex Exchange Permanent KHQR Image Storage & Metadata Migration
-- Backward-compatible: preserves all existing records.

CREATE TABLE IF NOT EXISTS payment_qr_images (
  id SERIAL PRIMARY KEY,
  mime_type TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT 'khqr.png',
  byte_size INTEGER NOT NULL,
  data_base64 TEXT NOT NULL,
  uploaded_by_admin_id INTEGER REFERENCES administrators(id) ON DELETE SET NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE khqr_configs ADD COLUMN IF NOT EXISTS bank_name TEXT NOT NULL DEFAULT '';
ALTER TABLE khqr_configs ADD COLUMN IF NOT EXISTS country_code TEXT NOT NULL DEFAULT 'KH';
