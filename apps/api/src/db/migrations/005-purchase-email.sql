CREATE TABLE IF NOT EXISTS purchase_email_outbox (
  id uuid PRIMARY KEY,
  purchase_id uuid NOT NULL UNIQUE REFERENCES purchases(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent','review','cancelled')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_id uuid,
  first_attempt_at timestamptz,
  sent_at timestamptz,
  provider_message_id text,
  email_token_hash text UNIQUE,
  payload jsonb,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS purchase_email_due_idx ON purchase_email_outbox(next_attempt_at)
  WHERE status IN ('pending','sending');
ALTER TABLE purchase_email_outbox ENABLE ROW LEVEL SECURITY;
