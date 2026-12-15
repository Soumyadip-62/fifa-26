ALTER TABLE orders ADD COLUMN IF NOT EXISTS recovery_token_hash text;
CREATE UNIQUE INDEX IF NOT EXISTS orders_recovery_token_idx ON orders(recovery_token_hash);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS last_reconciled_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS reconcile_after timestamptz NOT NULL DEFAULT now();
CREATE TABLE IF NOT EXISTS payment_refunds (
  id text PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders(id),
  razorpay_payment_id text NOT NULL,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  status text NOT NULL CHECK (status IN ('pending','processed','failed')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS payment_webhook_inbox (
  id text PRIMARY KEY, payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz,
  retry_after timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_webhook_pending_idx ON payment_webhook_inbox(retry_after) WHERE processed_at IS NULL;
ALTER TABLE payment_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_webhook_inbox ENABLE ROW LEVEL SECURITY;
