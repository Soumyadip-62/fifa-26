# Immediate audit fixes — 15 December 2026

This change addresses DEP-01, PAY-01, PAY-02 and SEC-01. It also closes the weak UUID-only recovery path and makes new-purchase access stable across retries. It has not been committed, pushed, migrated against the deployed database, or deployed by the agent.

## Behavior and decisions

- **Refunds:** use Razorpay refund entities and `refund.created`, `refund.processed`, `refund.failed`. Each refund ID contributes at most once. Partial refunds retain access; a cumulative full refund revokes downloads and records refunded ledger state in one transaction. Processed state cannot be downgraded by late failed/pending events. A late capture cannot restore refunded access.
- **Delivery/recovery:** generate and persist a random 256-bit capability in the browser before opening checkout. Store only its hash on the backend. Offer a downloadable key before payment and a recovery form in checkout/library. Server-verified capture creates a durable entitlement even if the browser disappears. The key can recover access on another device. Repeated status/verification never renews the original expiry for new purchases. The key is posted in the request body, never embedded in a URL.
- **Asynchronous settlement:** authorized payments return pending. Callback errors lead to payment confirmation/recovery, rather than incorrectly declaring payment failure. A sanitized, persistent webhook inbox survives unmapped events and transaction failures. The minute reconciliation job recovers provider order mapping from the server-created receipt and checks provider payment/refund state. It is bounded to 20 events and 20 orders per run; each order is claimed for five minutes. Status requests also reconcile pending orders. Orders are reconciled within a 30-day window.
- **Schema:** ORM startup and maintenance-script synchronization are off. Four immutable SQL migrations establish the existing baseline, football tables, product tables, and new recovery/refund/inbox fields. A transaction, advisory lock and stored checksums serialize deployment and reject modified migration history. Existing product prices are preserved. Render uses a frozen install and stops before API startup if migrations fail.
- **Dependencies:** Next.js and its ESLint plugin upgraded to 16.5.1; compatible dependency ranges refreshed. Targeted overrides replace vulnerable gRPC, glob and minimatch versions. The final registry audit reports zero known advisories. This is a point-in-time dependency check, not a security certification.

## Deployment order

1. Back up PostgreSQL and confirm the backup can be restored. Test the migration on a disposable clone of the deployed schema, including any manual schema changes. No deployed database was inspected or changed during this task.
2. Review `apps/api/src/db/migrations/*.sql`. Use a direct/session-capable database connection for migrations. Ensure the backend role can access the RLS-protected tables and the migration role can create/alter them.
3. Build the API and run `pnpm --filter api db:migrate:prod` before starting the new API. `render.yaml` includes this gate. For a manually configured Render service, set its start command to `pnpm --filter api db:migrate:prod && pnpm --filter api start:prod`; YAML edits alone do not necessarily update manually configured services.
4. Deploy backend and frontend together. The new create-order contract requires `recoveryToken`; an old frontend cannot create new orders against the new backend. Existing paid download tokens continue to work. Coordinate the rollout or briefly pause new checkout to avoid mixed-version failures.
5. Update Razorpay webhook subscriptions to include the three refund events listed above, retaining capture/failure/order events. Keep the existing secret and raw-body verification. Confirm delivery in Razorpay Test Mode.
6. Verify saved-key recovery after closing checkout, delayed capture, duplicate events, partial/full refunds, and lost callback responses. Check that refunded keys cannot download. Keep live-mode credentials disabled until the remaining audit release gates are addressed.
7. Monitor the oldest unprocessed inbox event and overdue `orders.reconcile_after`. The background job requires a running API process; a sleeping free instance does not provide a continuous worker. Plan a supported always-on worker or existing secure scheduler integration if continuous delivery is required.

## Compatibility and rollback

Schema additions are additive. Do not drop settlement/refund data during application rollback. The old application does not enforce the new refund ledger or recovery semantics; keep checkout paused and roll forward with a correction rather than restoring unsafe payment behavior. Restore a backup only through an explicitly reviewed incident procedure because restoring it can lose subsequent payments.

Recovery keys exist only for new orders. Previously stranded buyers need an authenticated support process; an email address or purchase UUID alone is not authorization. The subsequent Resend integration adds a separate emailed recovery key for newly fulfilled purchases; see [PURCHASE_EMAIL_SETUP.md](PURCHASE_EMAIL_SETUP.md). It requires configuration and migration `005-purchase-email.sql`, and does not backfill existing purchases. Legacy signed callback/code access remains supported, including its pre-existing token rotation behavior; the new stable capability applies to new orders.

The existing database TLS certificate-verification issue, support-donation ledger, admin authentication, rate-limit gaps and other P1/P2 findings remain outside these four fixes. The local checks ran on Node 24.18.0; the API still declares Node 20.x, so deployment runtime parity remains a follow-up gate.

## Verification

- Backend: 199 tests across 36 suites pass, including disposable PostgreSQL (PGlite) SQL/transaction/constraint tests for refunds, rollback, duplicate/concurrent calls, recovery, expiry, missing mapping and migration replay/checksums. PGlite serializes connections; this does not replace multi-process testing against native PostgreSQL.
- Frontend: 48 existing tests plus three recovery tests pass; TypeScript passes. Production build succeeds with an isolated local fixture API. The configured local backend at port 10000 was stopped, so an initial build against it failed at the pre-existing `/competitions` prerender dependency.
- Browser: local production UI verified pending confirmation, recovery after simulated capture, and the recovered library entry. No real checkout/refund, production database mutation or payment-provider write occurred.
- Dependency audit: zero known advisories after updates. Required full lint checks were run; repository-wide lint has existing failures. Changed payment/migration implementation files were formatted and checked separately.
- Screenshots remain excluded from Git. Browser checks did not add screenshot images to the repository.

References: [Razorpay refund events](https://github.com/razorpay/markdown-docs/blob/master/webhooks/refunds.md), [Next.js published security advisories](https://github.com/vercel/next.js/security/advisories?state=published).
