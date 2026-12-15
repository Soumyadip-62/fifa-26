-- Apply once with psql before starting the digital-products API.
CREATE TABLE IF NOT EXISTS digital_products (
  id text PRIMARY KEY, slug text NOT NULL UNIQUE, title text NOT NULL,
  description text NOT NULL, price_paise integer NOT NULL CHECK (price_paise > 0),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  storage_path text NOT NULL UNIQUE, is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY, customer_email text NOT NULL,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','paid','failed','refunded')),
  razorpay_order_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_customer_email_idx ON orders (customer_email);
CREATE TABLE IF NOT EXISTS order_items (
  id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES orders(id),
  product_id text NOT NULL REFERENCES digital_products(id),
  unit_price_paise integer NOT NULL CHECK (unit_price_paise > 0),
  UNIQUE (order_id, product_id)
);
CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES orders(id),
  razorpay_payment_id text NOT NULL UNIQUE,
  payment_status text NOT NULL,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS purchases (
  id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES orders(id),
  product_id text NOT NULL REFERENCES digital_products(id),
  customer_email text NOT NULL, access_token_hash text UNIQUE,
  access_expires_at timestamptz, download_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, product_id)
);
CREATE INDEX IF NOT EXISTS purchases_customer_email_idx ON purchases (customer_email);
CREATE TABLE IF NOT EXISTS checkout_codes (
  code_hash text PRIMARY KEY, order_id uuid NOT NULL REFERENCES orders(id),
  expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE TABLE IF NOT EXISTS payment_rate_limits (
  scope text NOT NULL, client_key text NOT NULL, window_start timestamptz NOT NULL,
  hits integer NOT NULL DEFAULT 1, PRIMARY KEY (scope, client_key)
);
-- All access to these tables is through the NestJS database connection.
ALTER TABLE digital_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE checkout_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_rate_limits ENABLE ROW LEVEL SECURITY;
INSERT INTO digital_products (id,slug,title,description,price_paise,currency,storage_path)
VALUES
 ('formation-decoder','formation-decoder','Formation Decoder','Understand how football formations shape a match.',4900,'INR','products/formation_decoder.pdf'),
 ('offside-guide','offside-finally-explained','Offside, Finally Explained','A clear, visual guide to the offside rule.',2900,'INR','products/offside_finally_explained.pdf'),
 ('card-guide','yellow-card-vs-red-card','Yellow Card vs Red Card','Learn when fouls lead to cautions and sendings off.',1900,'INR','products/yellow_card_vs_red_card.pdf'),
 ('manager-challenge','youre-the-manager', 'You''re the Manager!','Take on football decisions and challenges.',2900,'INR','products/youre_the_manager_football_challenge.pdf')
ON CONFLICT (id) DO UPDATE SET slug=EXCLUDED.slug, title=EXCLUDED.title,
 description=EXCLUDED.description, price_paise=EXCLUDED.price_paise,
 currency=EXCLUDED.currency, storage_path=EXCLUDED.storage_path,
 updated_at=now();
