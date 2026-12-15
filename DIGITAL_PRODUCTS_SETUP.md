# Digital products setup

The four source PDFs are in `apps/api/ebooks`. The backend uses PostgreSQL through TypeORM. It has no customer sign-in. New checkouts save a private recovery key before opening Razorpay and offer a downloadable copy. Buyers can use that key on another device to recover an eligible purchase. The optional Resend sender queues a receipt with a separate private recovery key when payment capture creates the purchase. Follow [PURCHASE_EMAIL_SETUP.md](PURCHASE_EMAIL_SETUP.md) to activate it. An email address alone does not prove ownership.

## Database

Apply the versioned migrations to the database named by `DATABASE_URL` before starting the API. From `apps/api`, run:

```sh
npm run db:migrate
```

The legacy `db:setup-digital-products` command now delegates to this runner. For a compiled deployment use `npm run db:migrate:prod`. The Render start command runs migrations before starting NestJS. If the service is configured manually rather than through `render.yaml`, update its start command too. ORM synchronization is disabled, including in data-maintenance scripts. Applied migration checksums are verified; add a new numbered migration instead of editing an applied file. Initial seeds preserve existing product prices.

Paywall tables, the webhook inbox, refunds, and migration history have RLS enabled without public policies. Use a privileged backend migration role; never expose the connection string to the browser. See `IMMEDIATE_FIXES.md` for deployment, backup and rollback steps.

## Storage

Copy placeholder variable names from `apps/api/.env.example` into your private API environment. Set `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (or the legacy `SUPABASE_SERVICE_ROLE_KEY`), then run from `apps/api`:

```sh
npm run ebooks:upload
```

The script checks that `digital-products` is private and uploads the four existing PDFs under `products/`. No PDF is placed in the web app or exposed through a public URL. The API creates a 60-second signed link internally, fetches the PDF, and sends the file to an entitled buyer. The signed link is never returned to the browser.

## Razorpay Test Mode

Generate a fresh **Test Mode** key pair in Razorpay. Put its ID and secret in the API environment and the same ID in `NEXT_PUBLIC_RAZORPAY_KEY_ID` for the web app. The old key pair in local `.env` caused an expired-key error and must be replaced. Do not use live keys; the new store refuses non-test IDs. Restart the API and rebuild the Next.js app after changing variables.

Create a Razorpay webhook endpoint at `<API_BASE_URL>/payments/webhook`, subscribe to `payment.captured`, `payment.failed`, `order.paid`, `refund.created`, `refund.processed`, and `refund.failed`, and set its signing secret as `RAZORPAY_WEBHOOK_SECRET`. Production uses `APP_BASE_URL=https://www.wccompanion.online` and `FRONTEND_URL=https://www.wccompanion.online`. The backend chooses the final Checkout redirect from `APP_BASE_URL`, falling back to `FRONTEND_URL`; Razorpay's callback itself remains `<API_BASE_URL>/payments/callback`. Save and deploy backend environment changes for them to take effect. In local development, set `APP_BASE_URL=http://localhost:14000` and restart the API.

Processed refunds are deduplicated by refund ID. Partial refunds retain access; processed refunds totaling the payment amount revoke access. Failed refunds do not revoke access. Late capture events cannot reinstate a refunded purchase. The verified webhook inbox retains unresolved events for retries. A bounded minute job reconciles up to 20 recent orders and 20 pending events per run; each order is claimed for five minutes across instances. Monitor pending-event age and reconciliation backlog. The process must be running for scheduled reconciliation; buyer status checks also attempt reconciliation.

## Verification

1. Visit `/learn` and confirm all four database prices: ₹49, ₹29, ₹19, ₹29.
2. Open each product route and start a Razorpay Test Mode purchase.
3. Confirm a captured payment opens `/checkout/success` and its PDF download works.
4. Confirm a failed or cancelled payment creates no purchase.
5. Deliver the same signed webhook twice and check one `purchases` row per order and product.
6. Confirm invalid or expired access tokens return 401 and the Supabase bucket remains private.

The browser's local library is not an account. New purchases can be restored using the saved or emailed recovery key, without extending the original 30-day entitlement. Existing purchases created before these changes are not automatically emailed; preserve their existing browser tokens. Email delivery requires Resend configuration and a running backend worker. Do not activate live payments until sandbox checkout, refund delivery, deployed migration compatibility, and infrastructure checks pass.
