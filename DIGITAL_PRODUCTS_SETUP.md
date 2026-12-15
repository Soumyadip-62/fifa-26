# Digital products setup

The four source PDFs are in `apps/api/ebooks`. The backend uses the existing PostgreSQL connection through TypeORM. It has no customer sign-in or email sender. The paywall adds database-backed prices, Razorpay Test Mode checkout, a verified webhook, and private Supabase downloads. The library currently stores 30-day purchase tokens in the buyer's browser; cross-device email recovery needs an email provider and verified email-link flow.

## Database

Apply `apps/api/src/payments/digital-products.sql` to the database named by `DATABASE_URL` before starting the API. The script is idempotent and seeds the four products. From `apps/api`, run:

```sh
npm run db:setup-digital-products
```

The five paywall tables and two supporting tables have RLS enabled with no public policies. Use a privileged backend database role as the existing app does. Do not expose this connection string to the browser.

## Storage

Copy placeholder variable names from `apps/api/.env.example` into your private API environment. Set `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (or the legacy `SUPABASE_SERVICE_ROLE_KEY`), then run from `apps/api`:

```sh
npm run ebooks:upload
```

The script checks that `digital-products` is private and uploads the four existing PDFs under `products/`. No PDF is placed in the web app or exposed through a public URL. The API creates a 60-second signed link internally, fetches the PDF, and sends the file to an entitled buyer. The signed link is never returned to the browser.

## Razorpay Test Mode

Generate a fresh **Test Mode** key pair in Razorpay. Put its ID and secret in the API environment and the same ID in `NEXT_PUBLIC_RAZORPAY_KEY_ID` for the web app. The old key pair in local `.env` caused an expired-key error and must be replaced. Do not use live keys; the new store refuses non-test IDs. Restart the API and rebuild the Next.js app after changing variables.

Create a Razorpay webhook endpoint at `<API_BASE_URL>/payments/webhook`, subscribe to `payment.captured`, `payment.failed`, `payment.refunded`, and `order.paid`, and set its signing secret as `RAZORPAY_WEBHOOK_SECRET`. Set `APP_BASE_URL` to the web origin for the Checkout redirect flow; the API falls back to the existing `FRONTEND_URL`. In local development, set `APP_BASE_URL=http://localhost:14000` and restart the API.

## Verification

1. Visit `/learn` and confirm all four database prices: ₹49, ₹29, ₹19, ₹29.
2. Open each product route and start a Razorpay Test Mode purchase.
3. Confirm a captured payment opens `/checkout/success` and its PDF download works.
4. Confirm a failed or cancelled payment creates no purchase.
5. Deliver the same signed webhook twice and check one `purchases` row per order and product.
6. Confirm invalid or expired access tokens return 401 and the Supabase bucket remains private.

The browser's local library is not an account. Clearing storage or switching devices loses its 30-day tokens. Add an email sender and verified email recovery before promising persistent cross-device access. Do not activate production payments until this flow has been tested end to end with fresh Test Mode credentials.
