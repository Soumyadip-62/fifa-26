# Purchase emails with Resend

The original checkout stored the buyer's email but never called an email provider. The new NestJS worker sends a receipt for newly fulfilled guide purchases through the official Resend Node SDK and a hosted template. Delivery to the account owner's inbox is verified; the implementation is not deployed or enabled for customers.

## Account setup status — 15 December 2026

- Added the official `resend` MCP connection at `https://mcp.resend.com/mcp` to the user's global Codex configuration. The user completed OAuth authorization successfully. No API key was pasted into chat.
- Installed the official `resend` and `resend-cli` skills globally, outside this repository.
- At initial setup the user reported no domain; they later identified `wccompanion.online` as their site's domain. It is not yet verified in Resend, so customer sending remains disabled. The `onboarding@resend.dev` sender can be used for controlled tests to the account owner's inbox or Resend's documented test addresses; it cannot serve arbitrary customer recipients.
- OAuth-connected MCP tools are working after reload. Created the sending-only key **NinetyPlus local receipt tests** and saved it to ignored `apps/api/.env.local`, without exposing its value. The application does not receive a full-access key. No custom sending domain or DNS record has been configured in Resend yet.
- Published [NinetyPlus purchase receipt](https://resend.com/templates/016f102f-98fe-49a7-9635-0db62114c149), alias `ninetyplus-purchase-receipt`, using `NinetyPlus <onboarding@resend.dev>`. Its required string variables are `GUIDE_TITLE`, `AMOUNT`, `ORDER_REFERENCE`, `EXPIRES_AT`, `LIBRARY_URL`, and `RECOVERY_KEY`.
- Installed `resend` 6.45.0. New receipts reference the hosted template; already-frozen inline receipts remain retryable. Template HTML lives in Resend. Preserve the variable contract when editing and publish changes before sending.
- Local configuration includes the template ID and a generated token secret, with **`PURCHASE_EMAIL_ENABLED=false`**. Development reads `.env.local` before `.env`; production ignores `.env.local`. Deployment environment variables take precedence. The existing `.env` was not changed.
- The user subsequently confirmed the site's domain is `www.wccompanion.online`. Updated the local email-link origin and Render's `APP_BASE_URL`/`FRONTEND_URL` to `https://www.wccompanion.online`; the configuration-only rollout succeeded. The sender-domain verification and production email activation described below are still pending. Earlier test receipts retain the link that was sent at that time.
- One labelled test receipt reached the account owner's email through the actual webhook settlement and email worker using disposable PGlite data. No money was taken and the test recovery key grants no access on the live site. Both original and email keys resolved the isolated entitlement, and duplicate webhooks created one queue row. [Receipt and deliverability insights](https://resend.com/emails/01a279e7-89e3-7b83-a2d3-aeca96307541?tab=insights).
- The live test exposed a JSONB variable-order retry mismatch. Fixed it by sorting template variable keys before every SDK request, and strengthened regression checks to compare raw request bytes. A subsequent entirely synthetic Resend test-inbox send, containing only public dummy text in place of a recovery key, returned the same message ID on both attempts: `01a279e9-2a50-7039-9751-fe2614d65151`. Delivery was confirmed and both emails had all template variables filled.
- Deliverability Insights passed plain text, message size, and DMARC checks for the onboarding sender. The remaining attention item is the mismatch between `resend.dev` and the frontend link domain; use a verified sending subdomain on the site's owned domain for production. The onboarding sender's checks do not verify a future custom domain.

Setup source: [Resend's setup guide](https://resend.com/setup.md).

## Activate on the backend

1. In Resend, add your sending domain and publish the DNS records it requests. Wait for verification. Choose an address on that domain, such as `guides@your-domain.com`. Resend's onboarding sender is for testing, not arbitrary customer recipients.
2. Create a Resend API key with sending access to that domain. Add these values to the **backend service's private environment**, never to `NEXT_PUBLIC_*`, Git, or chat:

   ```dotenv
   PURCHASE_EMAIL_ENABLED=true
   RESEND_API_KEY=<your Resend API key>
   PURCHASE_EMAIL_FROM=NinetyPlus <guides@your-domain.com>
   PURCHASE_EMAIL_TEMPLATE_ID=016f102f-98fe-49a7-9635-0db62114c149
   PURCHASE_EMAIL_TOKEN_SECRET=<at least 32 cryptographically random bytes, hex or base64 encoded>
   APP_BASE_URL=https://www.wccompanion.online
   ```

   Generate the token secret using a password manager or a local cryptographic generator. Keep it stable across deployments and identical across backend instances. Use your actual HTTPS frontend origin with no path, query, or fragment. HTTP localhost is allowed outside production. Leave `RESEND_DEBUG` unset: the worker refuses SDK debug logging to avoid exposing private payloads. Update the template's default sender to the verified address too; the application explicitly supplies its configured sender.
3. Build and deploy the backend with migration `005-purchase-email.sql`. Run `pnpm --filter api db:migrate:prod` before starting it; the updated Render start command already includes this gate. Deploy the accompanying frontend recovery changes too.
4. Make a Razorpay Test Mode purchase using an inbox you control. Confirm one receipt in Resend and the inbox, then paste its private key into **My library → Recover a purchase** on another browser. Check downloading, expiry, duplicate payment events, and full-refund revocation. Resend test credentials in automated tests are mocks; no live email was sent by those tests.

Missing/invalid configuration leaves emails pending without interrupting captured-payment fulfilment. With `PURCHASE_EMAIL_ENABLED=false`, nothing sends. Activating it sends eligible queued purchases created by this implementation, so use a separate database for development/preview or keep their workers disabled. There is no automatic email backfill for older purchases.

## Delivery and access behavior

- Payment capture creates the purchase and one outbox row in the same PostgreSQL transaction. Duplicate callbacks, webhooks and reconciliation cannot enqueue another receipt for that purchase. No email is queued for authorization alone.
- A minute job claims up to five due messages, using database locks and a two-minute lease across backend instances. The backend must stay running; a sleeping service cannot provide prompt emails.
- The receipt contains the guide title, server-recorded amount, order reference, original expiry, and a private recovery key. The library link contains no key. The key is derived using HMAC and stored only as a hash, alongside a frozen message template without the plaintext key. The email provider necessarily receives the key in the message body.
- The email key and original browser key both work. Recovery does not rotate the original key or renew access. Full refunds and expiry deny both keys. A refund racing an in-flight provider request may still allow the receipt to arrive, but does not restore access.
- Timeouts, network errors, HTTP 429 and 5xx responses retry with backoff, respect `Retry-After`, and use identical request bytes and a stable Resend idempotency key. The template ID and variables are frozen before the first attempt, so application configuration changes do not alter a retry. The hosted template's copy remains editable in Resend; avoid changing its variable contract while requests are queued.
- Resend retains idempotency keys for 24 hours. Automatic retries stop after 23 hours from the first attempt and move to `review`, avoiding blind retries outside that window. Other 4xx responses and token-secret changes also require review. Do not reset those rows until you have reconciled provider activity; a previously accepted request may already have sent mail.
- `sent` means Resend accepted the request, **not** inbox delivery. Inspect Resend's delivery, bounce and suppression events for customer reports. Provider delivery webhooks are not implemented here. Neither recipient addresses, provider response bodies nor private keys are logged by the worker.

## Operations

Inspect aggregate queue health with the privileged backend database role:

```sql
SELECT status, count(*), min(created_at) AS oldest
FROM purchase_email_outbox GROUP BY status;

SELECT id, status, attempts, last_error, first_attempt_at, sent_at, provider_message_id
FROM purchase_email_outbox WHERE status = 'review'
ORDER BY created_at;
```

Monitor pending age, overdue `sending` leases, and `review` rows. `last_error` contains safe categories such as `provider_http_403`, `transport_error`, `token_secret_changed`, or `idempotency_window_ended`. A worker database error is logged without its payload. Review Resend logs using the provider message ID when present; reconcile ambiguous responses with Resend before retrying manually. There is no public resend endpoint.

Queued messages cancelled because of a full refund or expired entitlement are not sent. A missing email does not remove the buyer's existing browser access. Protect the token secret as a credential; rotating it pauses attempted unsent messages for review, while previously sent keys remain verifiable by their stored hashes. Keep outbox records while their email keys must remain usable. Account for their recipient/template data in your retention policy.

## Local verification

All 220 backend tests pass, including 31 disposable PostgreSQL settlement tests. These cover queue atomicity, duplicate fulfilment, concurrent worker calls, byte-identical retries after JSONB storage, missing configuration, provider rejection, Retry-After, legacy inline payloads, unsafe debug configuration, ambiguous failures, expired leases, refund/expiry revocation, and recovery-key authorization. PGlite serializes connections; this is not a replacement for multi-process native PostgreSQL validation. The previous frontend verification passed 51 tests; no frontend code changed during the Resend SDK setup.

Backend TypeScript, build, and targeted lint pass. The earlier frontend TypeScript and production build passed using an isolated fixture API; the configured local backend was not running. The recovery instructions were checked in the rendered local production UI. Repository-wide lint still has existing failures; frontend strict lint reports 11 existing test-global warnings. Only the authorized owner test and a synthetic Resend test-inbox message were sent. No customer email, production database mutation, email-code deployment, push, or screenshot file addition occurred. The later Render URL configuration change was deployed separately; an empty invalid callback returned HTTP 303 to the custom domain's failure page, and its success page returned HTTP 200. No real payment was made during verification.

References: [Resend send-email API](https://resend.com/docs/api-reference/emails/send-email), [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys), [Resend domains](https://resend.com/docs/dashboard/domains/introduction).
