# Production Readiness Audit — NinetyPlus

Audit date: **15 December 2026 (Asia/Kolkata)**. Scope: the complete available Next.js/NestJS workspace, including the uncommitted digital-products implementation. Initial branch: `pre-poduction`; initial HEAD: `2c73819109de796daf37b0916b78e1b5682b6e9b`.

**Audit only. No application code, dependency versions, schema, or infrastructure was fixed or deployed.** This report and browser/audit evidence are the intended new artifacts. Existing work was initially unstaged/untracked and became staged during the audit through concurrent activity; the auditors did not stage or discard it. Findings describe inspected working-tree content, not just HEAD.

## A. Executive summary

**Verdict: NOT READY FOR PRODUCTION.**

The application has a substantial working football product, useful automated tests, and a recognizable dark sports-dashboard identity. The newer football modules are considerably stronger than the legacy endpoints: they include input validation, ownership credentials, bounded caches, provider request budgeting, transaction locks, and job deduplication. Digital-product prices, signatures, captured-payment checks, and purchase uniqueness have sound foundations.

Those strengths do not make the whole website ready to accept real-money purchases. Official refund events are ignored; asynchronous payment success can strand a buyer without access; recovery ownership and access-token rotation need correction; and the store deliberately rejects live Razorpay credentials. PostgreSQL schema synchronization is enabled at startup and certificate authentication is disabled. The lockfile has a substantial advisory backlog, including a Next.js critical advisory applicable to Windows-hosted deployments of this configuration. No exploit was attempted.

Both applications type-check and compile. The backend's 187 tests and the frontend's 48 tests pass. Both lint gates fail. The production frontend build passes with the configured local API, but the actual 2,149,461-byte football snapshot cannot enter the Next.js data cache. A controlled unavailable-API build fails during `/competitions` prerendering. Existing unit tests do not prove real PostgreSQL payment concurrency, live Razorpay configuration, storage privacy, or disaster recovery.

Rendered desktop, tablet, and mobile checks show coherent responsive layouts. Material UI defects remain: extremely low contrast on guide links, loss of favourites after a settings change during a failed directory load, a stuck search loading state, incorrect checkout breadcrumbs, and incomplete accessibility/SEO semantics. No Lighthouse score, field Core Web Vitals, production load capacity, or payment-security certification is claimed.

### Evidence and confidence conventions

- **Confirmed:** directly observed in source, command output, rendered browser state, or an isolated reproduction using the real service with inert dependencies.
- **Missing implementation:** a required release capability is absent or intentionally disabled.
- **Conditional risk:** an unsafe boundary exists, but exploitation requires a stated prerequisite or deployment condition that was not demonstrated.
- **Unverified:** the environment or safe scope did not permit a necessary check. This is not a pass.
- Severity describes impact; priority describes remediation order. Advisory severity is not the same as proven application exploitability.

### Skills and instructions used

Read root `AGENTS.md`, `apps/web/AGENTS.md`, and `apps/web/CAVEMAN.md`. Discovered the installed skill catalog supplied in this session and used `code-reviewer`, `nestjs-code-audit` and its semantic review/collector, `nestjs-architecture-principles`, `security-compliance`, `react-best-practices`, `frontend-design`, and `playwright`. Read `test-driven-development`; used its behavioral-regression guidance only, because writing fixes/tests into the application would violate audit-only scope. Read the computer-use skill while assessing browser availability; actual browser work used the already-installed Playwright CLI. No dependency or skill installation was necessary.

No dedicated Razorpay audit skill was present in the available catalog. Official Razorpay documentation was consulted directly. Other installed skills were not all invoked merely because they existed. The user's request for a full audit team was divided into backend/security, frontend, and payment reviews, with independent root verification and browser checks.

## B. Production readiness scores

These are **subjective engineering assessments out of 100**, not measured service-level scores or a formula derived from test pass counts. Unknown production evidence lowers confidence; a high UI score cannot offset a payment blocker.

| Area | Score | Basis |
|---|---:|---|
| Frontend engineering | 65 | Structured feature/API layers, type-check/build pass and useful unit tests; settings/search bugs, metadata errors, and large shared data dependency. |
| Backend engineering | 63 | Stronger modern football subsystem and 187 passing tests; inconsistent legacy boundaries, validation, cache, and failed lint. |
| Payment security | 42 | Server prices, HMAC, capture checks, locks and uniqueness are present; refunds, recovery, live mode and real concurrency evidence are insufficient. |
| Application security | 36 | Several verified access controls; vulnerable dependency versions, persistent admin secret, TLS configuration, uneven rate limiting and sensitive logging. |
| Database integrity | 55 | Useful foreign keys, constraints and transactional settlement; automatic schema mutation, mixed manual schema management, untested rollback/concurrency/restore. |
| Testing and QA | 56 | 235 existing tests pass and browser defects reproduced; no isolated DB/payment E2E gate, lint failure, missing CI/test integration. |
| Performance | 49 | Provider budgets and bounded backend cache help; measured cache-entry overflow, large snapshots, disabled image optimization and global third-party loading. Field performance unverified. |
| UI/UX design | 66 | Coherent brand and responsive layouts; poor CTA contrast, dense small metadata, lengthy commerce flow, recovery/support gaps and accessibility defects. |
| Deployment readiness | 38 | Production compilation works; live payments disabled, advisory backlog, schema synchronization, non-frozen install and operational acceptance gaps. |

## Application architecture and audit coverage

### Workspace map

```mermaid
flowchart LR
  U[Browser: Next.js App Router] --> W[Next.js server components and API helpers]
  U --> N[NestJS API]
  W --> N
  N --> D[(PostgreSQL / TypeORM)]
  N --> F[football-data.org / SportsDB / Currents]
  N --> R[Razorpay orders and payment fetch]
  R --> H[NestJS raw-body webhook]
  H --> D
  N --> S[Private Supabase PDF storage]
  J[Football timers / cron / scheduler hook] --> N
  N --> P[Firebase Cloud Messaging]
```

| Location | Responsibility |
|---|---|
| Root `package.json`, `pnpm-workspace.yaml`, `turbo.json` | pnpm workspace and Turbo build/lint/type orchestration; no root test task. |
| `apps/web` | Next.js 16.2.0, React 19.2, TypeScript, Tailwind 4, Base UI/Vaul, React Query, Firebase browser SDK, Vercel analytics. |
| `apps/api` | NestJS 11 modular monolith, TypeORM/PostgreSQL, scheduled football data/notifications, external providers, Razorpay, private PDF delivery. |
| `packages/ui`, `eslint-config`, `typescript-config` | Shared UI example components and toolchain configuration. No current frontend import of `@repo/ui` was found; removal requires separate usage verification. |
| `packages/football-contracts/index.d.ts` | Shared football contract definitions, tracked by Turbo as a global dependency. |
| `apps/api/src/football`, `tournaments`, `football-data` | Current football data model, stored fixtures, cache, provider budget and jobs. |
| Legacy matches/teams/players/venues/history/notification modules | Older public API and provider adapters coexist with newer football endpoints. |
| `apps/api/src/payments` | Two payment flows: support donations and digital-product purchase/delivery. |

All **28 route entry files** were inventoried/read. Major feature components, API adapters, shell/navigation, preferences, onboarding, common states, controllers/services/entities/schema/jobs/configuration were reviewed. Smaller presentation components were inventory/search reviewed rather than all receiving exhaustive line-by-line review. This is a broad code and runtime audit, not a claim of complete formal verification.

### Frontend route inventory

| Route family | Responsibility / observed coverage |
|---|---|
| `/` | Dashboard; desktop 1440×1000, tablet 768×1024, mobile 390×844 screenshots inspected. |
| `/matches`, `/matches/[matchId]`, `/live` | Filters, match centre, live lists; rendered representative routes. |
| `/competitions`, `/competitions/[competitionId]` | Four competition directory and shared league detail; Premier League rendered, shared implementations source reviewed. |
| `/teams`, `/teams/[teamId]` | Team directory/profile; Crystal Palace profile rendered. |
| `/players`, `/players/[playerId]` | Directory/profile; directory and profile source reviewed; browser detail check recorded with evidence below. |
| `/statistics`, `/standings` | Leaderboards and standings; mobile rendered. |
| `/stadiums`, `/stadiums/[stadiumId]` | Venue directory/detail; source reviewed and browser checks recorded below. |
| `/news`, `/news/[slug]` | News directory/detail; listing rendered; external publisher links not followed as customer journeys. |
| `/search`, `/favourites` | Search and browser preferences; search cancellation reproduced. |
| `/settings/notifications`, `/admin` | Notification preferences and operations UI; rendered without enabling notifications or sending admin operations. |
| `/learn`, `/learn/[slug]` | Four guide products and product detail; desktop/mobile rendered. |
| `/my-library`, `/checkout/success`, `/checkout/failed` | Browser-token library and return states; empty/direct-entry states rendered; no real purchase. |
| `/history`, `/points-table`, `/matches/knockout-matches` | Intentionally call `notFound()`. Rendered not-found state; not treated as unfinished linked features solely because files exist. |

### Backend endpoint inventory

Paths in the Football row are under `/football`; paths in the Tournaments row are under `/tournaments` unless stated otherwise.

| Module | Read operations | Write/security boundary |
|---|---|---|
| App / health | `GET /`, `/health` | Public; readiness defect SEC-07. |
| Football | `/snapshot`, `/competitions`, `/competitions/:id/{seasons,standings,scorers,bracket}`, `/matches`, `/matches/:id`, `/matches/:id/news`, `/teams`, `/teams/:id`, `/teams/:id/news`, `/players`, `/players/:id`, `/stadiums`, `/stadiums/:id`, `/news`, `/articles/:id`, `/search`, `/history`, `/history/:year` | `POST /devices` public; `PATCH /devices/:id` requires device credential; `/admin/status`, `/admin/import`, `/admin/backfill` require admin secret; `/jobs/:job` requires scheduler secret. |
| Tournaments | Root list, `/matches/:matchId`, `/:id`, `/:id/{teams,matches,standings,scorers}` | Cache/provider access; maintenance CLI sync. |
| Legacy matches | `/matches`, `/matches/qualifier-matches`, `/matches/:matchId` | `POST /matches/sync` requires admin secret. |
| Legacy teams/players/venues | `/teams`, `/teams/:id`, `/teams/:id/players`, `/players/:id`, `/venues/search`, `/venues/:id` | Public SportsDB adapters. |
| News/search/history | `/news`, `/news/competitions/:competitionId`, `/news/:keywords`, `/search/matches`, `/history/finals` | Provider/cache reads. |
| Points table | `/points-table/standings`, `/points-table/qualified-teams` | Qualified-team sync requires admin secret. |
| Notifications | No ordinary read API | Public `/notification/subscribe`; test/today-matches/device test endpoints require admin secret. |
| User | Empty controller/service | No registration/login/logout lifecycle. |
| Support payments | — | `POST /api/create-order`, `/api/verify-payment`; HMAC order proof but no captured-payment ledger. |
| Store | `GET /products`, `/products/:slug` | `POST /payments/{create-order,verify,webhook,callback,exchange-code}`; `/purchases/{library,recover-access,download}`. Capability tokens protect purchase reads/downloads. |

### Data, identity and infrastructure

- ORM persistence includes teams, matches, historical matches/tournaments, qualified teams, legacy subscribed tokens, tournament seasons/fixtures/resource cache. Football SQL adds catalog, aliases, memberships, history, devices, deliveries and jobs.
- Store tables are `digital_products`, `orders`, `order_items`, `payments`, `purchases`, `checkout_codes`, `payment_rate_limits`. Product/order/purchase foreign keys and provider-ID/purchase uniqueness are declared. Schema inspection does not establish that the live database has applied them.
- There is no conventional customer account/session model. Preferences use browser storage plus random device credentials; purchases use random bearer tokens stored in browser storage and hashed in PostgreSQL. Email is collected but not verified or used for durable email delivery.
- Administrative mutations check a shared `x-admin-secret` server-side; scheduler hooks check their own secret. Public `/admin` HTML is not itself an authorization bypass. Device update checks are present.
- Jobs include startup catch-up, persisted football cadence with timers, minute reminders under a push flag, optional Supabase cron hook, and manual import/backfill/sync CLIs. Existing legacy cron decorators are commented out.
- Deployment manifest: Render Node service for the API; frontend uses Next/Vercel integrations but no complete frontend deployment/rollback runbook was found. External edge, dashboard, DNS, monitoring and backup settings were not inspected.
- Environment families: `DATABASE_URL`; `PORT`, `NODE_ENV`; `ADMIN_SECRET`; `FRONTEND_URL`, `APP_BASE_URL`; `FOOTBALL_DATA_*`, scheduler/push variables; Firebase project/client/private key; news/SportsMonk/SportsDB provider URLs/tokens; Razorpay key ID/API secret/webhook secret; Supabase URL/service credential; public backend/site/Firebase variables. Only names/presence were inspected for sensitive `.env` values; no secret values appear here.
- Local API `.env` contains test-mode Razorpay configuration but **no `RAZORPAY_WEBHOOK_SECRET` assignment**. Local frontend `.env` lacks `NEXT_PUBLIC_SITE_URL`. Process/deployment secret injection may differ; this is not proof of missing deployed values. Both actual `.env` files are untracked/ignored. Example files contain placeholders.

## Quality gates and safe test results

Commands below used installed binaries where the package-manager launcher was blocked. No `--fix`, migration, seed, upload, refund, payment, or production write command was run.

| Check | Exact invocation / context | Result |
|---|---|---|
| Frontend units | Root: `node --test apps/web/tests/*.test.mjs` | **PASS: 48/48**, ~1.72 s. Source-transpilation/mocked unit tests, not E2E. |
| Backend units | API: `node_modules/.bin/jest.cmd --runInBand` | **PASS: 34 suites, 187/187**, 37.883 s. |
| Frontend types | Web: `node node_modules/next/dist/bin/next typegen`, then `node node_modules/typescript/bin/tsc --noEmit --incremental false` | **PASS** when run sequentially. An earlier simultaneous build/type-check attempt hit a transient missing generated `.next/types/cache-life.d.ts`; the isolated rerun passed. |
| Backend types | API: `node_modules/.bin/tsc.cmd --noEmit --incremental false` | **PASS**. |
| Frontend lint | Web: `node node_modules/eslint/bin/eslint.js --max-warnings 0` | **FAIL: 0 errors, 11 warnings**, exceeding the declared zero-warning gate. Mostly test globals such as Buffer/process/localStorage. |
| Backend lint | API: local `eslint.cmd 'src/**/*.ts' 'test/**/*.ts' --format json` | **FAIL: 772 errors, 25 warnings**, 116 files scanned. Many formatting/unsafe-any diagnostics; not 772 separate vulnerabilities. Normal package lint includes `--fix`, intentionally bypassed. |
| Backend build | API: `node_modules/.bin/nest.cmd build` | **PASS**; no API startup. The package's extra Unix `ls -la` wrapper was not the compiled-code check. |
| Frontend production build | Web: `node node_modules/next/dist/bin/next build`, existing configuration | **PASS**. Repeated Next data-cache rejection for a 2,149,461-byte `/football/snapshot?` response. |
| Controlled unavailable-backend build | Same frontend build, `NEXT_PUBLIC_BACKEND_URL=http://127.0.0.1:14999` | **FAIL as fault-injection evidence** at `/competitions`: `ECONNREFUSED`/prerender failure. Does not mean normal configured build fails. |
| Dependency audit | Root: `node C:/nvm4w/nodejs/node_modules/pnpm/bin/pnpm.mjs --config.pmOnFail=ignore audit --json` | **FAIL (advisories)**: 154 advisory records: 10 critical, 82 high, 51 moderate, 11 low. 102 have a non-dev dependency path; 52 are dev-only. Full result: `output/playwright/audit-dependencies.json`. No packages updated. |
| Secret heuristics | Read-only scan of 425 tracked/untracked candidate text files; private-key/AWS/GitHub/Razorpay-secret assignment patterns | No matches for these limited patterns. Not a complete secret-history scan or proof of absence. `.env` contents were not printed. |
| Browser | Installed Playwright CLI, isolated session, non-GET/HEAD browser requests aborted | Responsive screenshots, route states, SEO/landmark checks, search and settings reproductions; see UI section. |
| Backend HTTP E2E | Existing `test/app.e2e-spec.ts` imports real AppModule | **NOT RUN**: would connect to configured DB, synchronize schema and initialize jobs; no disposable database established. |
| Razorpay/storage/DB integration | Real checkout, refunds, webhook registration, storage ACL, database rollback/race/restore | **NOT RUN**: no isolated end-to-end environment established; no financial or destructive mutations authorized. |

Initial `pnpm.ps1` failed PowerShell execution policy; standard pnpm launcher attempts then failed registry signature lookup/network access. Those errors were environmental and **not evidence of lockfile tampering**. Direct binaries worked; an approved read-only network audit later succeeded. Runtime was Node **24.18.0**, while the API declares **20.x** and root declares **>=18**; exact deployment-runtime parity remains unverified.

## C. Findings

Every finding below identifies severity, classification/category, affected source, evidence, impact, safe reproduction, recommended fix and a regression check. No recommendation is marked implemented.

**Finding count: 33 — 1 CRITICAL, 8 HIGH, 20 MEDIUM, 4 LOW.** By primary review area: payment 7; security/database 8; dependency/deployment 2; runtime reliability 2; QA 1; performance 3; frontend correctness/SEO 5; UI/accessibility 5. Conditional candidates in the separate verification table are not counted as confirmed additional findings. The 154 package advisory records are grouped under DEP-01, not added to this count.

### DEP-01 — CRITICAL — Vulnerable dependency versions require release-blocking triage

**Classification/category:** confirmed advisory version matches; deployment-dependent exploitation / supply-chain security.

**Affected:** `apps/web/package.json:25`; `pnpm-lock.yaml:4146` (Next 16.2.0), `:4676` (sharp 0.34.5), `:4446` (proxy-addr 2.0.7), `:2670` (cross-spawn 7.0.6), `:5290` (websocket-driver 0.7.5).

**Evidence/impact:** live advisory scan reports 154 records, including 10 critical. The Next.js Windows-filesystem RCE advisory covers 16.2.0 and App/Pages Router without Cache Components; the inspected Windows environment and config meet those stated platform/configuration conditions. Production hosting exposure was not established and no exploit was run. [Next.js Windows advisory](https://github.com/advisories/GHSA-p293-qw3h-jr36).

Other critical matches require separate reachability analysis: image-optimization RCE paths are mitigated here by `images.unoptimized: true`; no `next/og` ImageResponse or `use cache` implementation was found; the proxy-addr issue requires a particular malformed trusted-subnet configuration not present in inspected startup code. Dev-only Handlebars advisories do not automatically expose a public HTTP attack. Do not count every advisory as an exploitable application bug. [Image advisory](https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw), [ImageResponse advisory](https://github.com/vercel/next.js/security/advisories/GHSA-vcvr-r3jv-pc5j), [proxy-addr conditions](https://github.com/advisories/GHSA-jqcg-44mw-7w3h).

**Safe reproduction:** repeat the lockfile audit and compare installed versions/configuration to maintainer advisories; no exploit payload needed. **Fix:** update affected direct/transitive dependencies in a separate approved change, pin reproducible versions, triage all production paths and rebuild/retest. Retain a documented exception only where reachability is demonstrated absent. **Regression:** clean frozen install, zero unaccepted critical/high production advisories, build and security-boundary tests on the intended OS/runtime. **Priority: P0.**

### PAY-01 — HIGH — Official refund events do not revoke purchases

**Classification/category:** confirmed payment correctness/security defect. **Affected:** `apps/api/src/payments/store.service.ts:141`, `:151`; `DIGITAL_PRODUCTS_SETUP.md:29`.

**Evidence:** implementation recognizes `payment.refunded`; official refund events include `refund.processed`. A correctly signed synthetic `refund.processed` payload passed to the actual service with a fake database returned `{ok:true}` with **zero database calls**. The implemented branch also never changes the payment row away from captured. [Razorpay refund events](https://razorpay.com/docs/webhooks/refunds).

**Impact:** a refunded customer can retain downloads, and accounting remains inconsistent. **Safe reproduction:** actual service + official synthetic refund fixture + inert DataSource; never issue a real refund. **Fix:** consume official refund entities/events; persist refund ID, amount and status; define partial/full refund policy; atomically update ledger/order/access and preserve monotonic state. **Regression:** full/partial/failed/duplicate refunds and refund-before-capture with disposable PostgreSQL. **Priority: P0.**

### PAY-02 — HIGH — Delayed capture or lost callbacks can strand paid buyers

**Classification/category:** confirmed missing recovery/delivery workflow. **Affected:** `apps/api/src/payments/store.service.ts:78`, `:105`, `:135`; `store.controller.ts:34`; `apps/web/src/features/learn/BuyButton.tsx:30`; `CheckoutSuccess.tsx:30`.

**Evidence:** verification rejects authorized-but-not-captured payment immediately; callback errors all redirect to failed. Later captured webhook settlement creates a purchase but issues no buyer access/email. Browser only saves proof after successful verify/code exchange. No pending-order polling/reconciliation or verified-email recovery exists. A callback represents authorization and still requires status verification; it need not imply capture has already completed. [Razorpay Standard Checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps).

**Impact:** charged users can have no usable download after delayed capture, browser closure, callback failure, expired code or lost response. **Safe reproduction:** mocked authorized callback followed by captured webhook; inspect purchase and absence of retrievable buyer proof. **Fix:** create buyer-bound recovery proof before checkout, pending/status flow, durable delivery and reconciler; distinguish pending confirmation from failed payment. **Regression:** lost callback/response, delayed capture, DB outage, expired code, cleared storage and retry scenarios. **Priority: P0.**

### PAY-03 — HIGH — Digital products deliberately cannot run in live mode

**Classification/category:** missing production capability, not a bypass. **Affected:** `apps/api/src/payments/store.service.ts:25`; `apps/web/src/app/learn/[slug]/page.tsx:57`.

**Evidence/impact:** credentials must start with `rzp_test_`; live key IDs fail order creation/verification. Rendered product copy says Test Mode. **Safe reproduction:** mock environment with a dummy live-prefixed ID; credentials reject before network. **Fix:** retain guard until sandbox acceptance, then add explicit validated test/live configuration and reviewed rollout. **Regression:** correct mode accepted; cross-mode misconfiguration fails closed. **Priority: P1.**

### PAY-04 — MEDIUM — Unmapped captured events are acknowledged and discarded

**Classification/category:** confirmed loss path; timing/provider failure prerequisite. **Affected:** `apps/api/src/payments/store.service.ts:63`, `:68`, `:136`, `:151`.

**Evidence:** local order, external order, and provider-ID attachment are separate operations. Signed captured webhook with unknown mapping returned `{ok:true}`, one SELECT, zero writes in an isolated actual-service reproduction. No durable inbox or reconciliation exists. **Impact:** mapping failure or delivery timing can lose settlement information permanently. **Safe reproduction:** fake DataSource returns no matching order for signed captured fixture. **Fix:** durable verified-event inbox, unique event ID, unresolved-reference reconciliation using provider receipt; acknowledge after durable acceptance. **Regression:** event before mapping, failed mapping update, retry and replay. Missing event-ID deduplication is not itself proof of duplicate purchases; DB uniqueness already helps. [Razorpay duplicates/order guidance](https://razorpay.com/docs/webhooks/validate-test). **Priority: P1.**

### PAY-05 — MEDIUM — Retried completion invalidates existing access and renews expiry

**Classification/category:** confirmed token-lifecycle defect. **Affected:** `apps/api/src/payments/store.service.ts:114`, `:119`, `:154`; `apps/web/src/lib/api/store.ts:55`.

**Evidence:** each valid verify/code exchange unconditionally replaces the purchase token hash and sets expiry to now + 30 days. Two actual `issueAccess` invocations with fake DB issued different tokens and two unconditional updates. **Impact:** concurrent success responses can leave one tab with an invalid token; replayed valid checkout proof renews access indefinitely while payment remains captured. **Safe reproduction:** repeated actual-service invocation with inert manager. **Fix:** idempotent completion, durable entitlements separate from session tokens, explicit renewal/expiry policy. **Regression:** concurrent verifies/exchanges, two tabs, response loss, replay after expiry. **Priority: P1.**

### PAY-06 — MEDIUM — Recovery authenticates only by an unclaimed purchase UUID

**Classification/category:** confirmed weak ownership check; conditional IDOR risk. **Affected:** `apps/api/src/payments/store.service.ts:172`, `:177`; `store.service.spec.ts:95`.

**Evidence:** caller supplies any syntactically valid 43-character token, whose hash is installed when purchase ID is paid, recent and token-null. No prior-secret/account/email ownership comparison occurs. Actual method accepted an arbitrary candidate token with fake DB. **Impact:** a party knowing an eligible purchase UUID can claim it. Random UUID entropy and absence of a discovered disclosure/enumeration path constrain exploitation; unrestricted IDOR was **not** demonstrated. **Safe reproduction:** isolated eligible purchase + unrelated token must currently succeed. **Fix:** authenticated owner or independently issued one-time recovery secret bound before payment. **Regression:** correct UUID plus arbitrary token rejected; legitimate recovery consumes owner-bound proof. **Priority: P1.**

### PAY-07 — MEDIUM — Support-payment verification does not confirm capture or maintain a ledger

**Classification/category:** confirmed payment implementation gap. **Affected:** `apps/api/src/payments/payments.service.ts:70`, `:104`; `apps/web/src/components/common/SupportCheckout.tsx:71`; `components/layout/Footer.tsx:23`.

**Evidence:** active footer support flow verifies HMAC/order token and returns success without provider payment fetch or DB persistence. Actual method accepted a correctly signed synthetic tuple with no provider/database dependency. **Impact:** UI payment confirmation proves authenticity rather than captured settlement; accounting and refund/retry recovery are missing. The client chooses a donation amount intentionally; this is **not** a digital-product price bypass and grants no product access. **Safe reproduction:** fake signed tuple only. **Fix:** common persisted settlement flow with amount/currency/order/capture checks. **Regression:** authorized-only, refunded, amount mismatch, lost callback and repeated verify. **Priority: P1.**

### SEC-01 — HIGH — Unconditional production schema synchronization

**Classification/category:** confirmed unsafe database/deployment configuration. **Affected:** `apps/api/src/app.module.ts:44`, `:55`.

**Evidence/impact:** `synchronize:true` with auto-loaded entities allows startup schema changes without reviewed migrations, risking data loss during evolution; no actual data loss observed. **Safe reproduction:** inspect configuration, never start against production to demonstrate it. **Fix:** production synchronization off, versioned migrations and restricted runtime DB permissions. **Regression:** assert production flag false and test migrations on a populated disposable DB. [TypeORM options](https://typeorm.io/docs/data-source/data-source-options/). **Priority: P0.**

### SEC-02 — HIGH — Database TLS does not authenticate the server certificate

**Classification/category:** confirmed configuration weakness, interception not attempted. **Affected:** `apps/api/src/app.module.ts:57`; `football/migrate.ts:11`; `tournaments/sync.ts:32` and maintenance scripts.

**Evidence/impact:** `rejectUnauthorized:false` weakens database credential/data protection against network interception. **Safe reproduction:** inspect config. **Fix:** correct provider CA/trust chain with verification enabled. **Regression:** trusted test DB connects; untrusted certificate fails. **Priority: P1.**

### SEC-03 — HIGH — Public write/provider endpoints lack consistent abuse limits

**Classification/category:** confirmed missing application control; edge protection unverified. **Affected:** `apps/api/src/main.ts:41`; `football/football.controller.ts:149`; `football/football.devices.ts:75`; `notification/notification.controller.ts:9`; `payments/payments.controller.ts:8`; `payments/store.controller.ts:34`.

**Evidence/impact:** no global inbound throttler; valid anonymous device registrations can insert token-null devices; legacy subscribe/proxy/support-order endpoints are unbounded by app-level request quotas. Store callback has no limiter. Provider request budgeting does not limit inbound rows or requests. Store create/verify/library/download do have DB-backed IP limits and must not be described as unprotected. **Safe reproduction:** static call-path inspection; no flood or DB writes attempted. **Fix:** distributed endpoint quotas, device lifecycle/expiry, donation bounds, trusted-proxy configuration and documented edge controls. **Regression:** isolated bursts return 429 before DB/provider work, including multiple instances and proxy clients. **Priority: P1.**

### SEC-04 — HIGH — Shared administrator credential persists in localStorage

**Classification/category:** confirmed insecure credential storage, no XSS theft demonstrated. **Affected:** `apps/web/src/features/admin/AdminPage.tsx:34`, `:40`, `:48`; `FootballOperations.tsx:30`.

**Evidence/impact:** shared privileged secret is restored/stored in localStorage and sent as `x-admin-secret`; every origin script and subsequent browser-profile user can read persistent credentials. **Safe reproduction:** dummy secret in an isolated browser and reload; never inspect a user's real stored value. **Fix:** authenticated short-lived server-managed admin sessions, removal of persistent shared secret; temporary memory-only entry is a limited interim control. **Regression:** logout/reload/session expiry and unauthorized API tests; no privileged value in localStorage. **Priority: P1.**

### SEC-05 — MEDIUM — Legacy subscription input reaches string operations without validation

**Classification/category:** confirmed invalid-input failure. **Affected:** `apps/api/src/notification/notification.controller.ts:11`; `notification.service.ts:75`, `:549`.

**Evidence:** actual service with inert dependencies throws `token.trim is not a function` for numeric token and `team.trim is not a function` for numeric favourite element, before repository use. **Impact:** anonymous malformed input becomes 500 instead of 400; token length is also unbounded at this boundary. New device service has validation and is a separate path. **Safe reproduction:** numeric/object/oversized values against isolated service. **Fix:** runtime DTO/schema checks for types, lengths and arrays; whitelist fields. **Regression:** HTTP invalid inputs return 400 without repository access. **Priority: P1.**

### SEC-06 — MEDIUM — Full FCM registration token is logged

**Classification/category:** confirmed sensitive identifier disclosure to logs. **Affected:** `apps/api/src/notification/notification.service.ts:584`.

**Evidence/impact:** subscription log interpolates complete token. Token exposure widens access to a legacy identifier used for preference updates; it is not a Firebase server secret by itself. **Safe reproduction:** inspect source or capture logger with sentinel token. **Fix:** remove token or log a nonreversible short correlation hash; review log access/retention. **Regression:** sentinel never occurs in captured logs. **Priority: P1.**

### SEC-07 — MEDIUM — Health endpoint returns success on DB failure and exposes raw errors

**Classification/category:** confirmed operations/error-disclosure defect. **Affected:** `apps/api/src/health/health.controller.ts:8`; `health.service.ts:16`, `:26`.

**Evidence/impact:** caught database exception is returned in a plain JSON object, so HTTP status remains 200 and raw `error.message` can disclose infrastructure details. Status-only monitors can keep a broken API healthy. **Safe reproduction:** mock query rejection in isolated controller test. **Fix:** distinct liveness/readiness, dependency failure 503, generic public codes with redacted internal detail. **Regression:** outage → 503 without raw message; recovery → 200. **Priority: P1.**

### RUN-01 — MEDIUM — Legacy match detail cache ignores expiration

**Classification/category:** confirmed correctness defect. **Affected:** `apps/api/src/matches/matches.service.ts:376`; TTL comparison at `:345`; `matches.controller.ts:26`.

**Evidence:** actual prototype with expired cache returned `old-status` and zero fake database reads; `findOne` refreshes only when the array is empty. **Impact:** detail-only clients can receive stale scores indefinitely until another list request refreshes cache. Current football pages mainly use a different API. **Safe reproduction:** expired timestamp and changed fake DB fixture. **Fix:** TTL-aware detail lookup. **Regression:** detail-only request after expiry returns fresh fixture. **Priority: P2.**

### RUN-02 — MEDIUM — External fetches lack explicit deadlines and bounded delivery

**Classification/category:** confirmed missing resource safeguards; exhaustion not load-tested. **Affected:** `apps/api/src/venues/venues.service.ts:12`, `:22`; `players/players.service.ts:20`, `:27`; `teams/teams.service.ts:124`; `payments/store.service.ts:203`, `:210`, `:214`.

**Evidence/impact:** legacy proxy fetches have no explicit timeout; player null payload can be dereferenced. PDF fetches have no abort timeout and buffer the complete body before enforcing actual 25 MB size (only declared Content-Length is checked first). Slow/oversized upstream responses can hold connections/memory. Storage hosts are configured, not shown attacker-controlled. **Safe reproduction:** inert stalled/malformed provider fixtures; no load attack. **Fix:** bounded shared adapters, timeouts, schema/error handling; streaming byte cap for PDF delivery. **Regression:** stalls terminate predictably, missing player returns 404, oversized stream stops before full allocation. **Priority: P1 for download; P2 for legacy reads.**

### QA-01 — MEDIUM — Required lint and integration gates are incomplete

**Classification/category:** confirmed failed/missing verification controls. **Affected:** `apps/api/package.json:18`; `apps/web/package.json:6`; `apps/api/test/app.e2e-spec.ts:13`; `apps/api/src/payments/store.service.spec.ts:26`.

**Evidence/impact:** lint counts above fail; API lint mutates by default; frontend tests have no package test script; root Turbo has no test task/CI workflow found. Payment transaction mocks directly run callbacks and cannot prove SQL rollback/locks/constraints. Existing E2E uses the real application configuration. **Safe reproduction:** non-fixing commands above and test inspection. **Fix:** non-mutating CI lint/types/build/test gates, disposable PostgreSQL integration fixture, sandbox payment acceptance suite, browser regression coverage. **Regression:** CI rejects lint failures and payment race/refund/recovery failures without production credentials. **Priority: P1.**

### DEP-02 — MEDIUM — Deployment permits lockfile reconciliation and has incomplete configuration evidence

**Classification/category:** confirmed reproducibility gap; live settings unverified. **Affected:** `render.yaml:6`; `apps/api/package.json:76`; root `package.json:18`; `apps/api/src/firebase/firebase.service.ts:9`; `apps/api/.env.example:6`.

**Evidence/impact:** `--frozen-lockfile=false` can resolve manifest drift at deploy. Runtime declarations differ. Manifest lacks the new payment/storage and Firebase credential declarations despite required initialization; these could be manually configured. No migration gate, restore rehearsal or complete rollback/monitoring evidence was available. **Safe reproduction:** inspect manifests; do not deploy. **Fix:** frozen install, consistent supported runtime/package manager, validated environment schema, versioned migration/rollback and operational checklist. **Regression:** drift fails disposable CI install; missing required production variables fail explicitly; restore rehearsal documented. **Priority: P1.**

### PERF-01 — MEDIUM — Actual football snapshot exceeds the Next.js data-cache entry limit

**Classification/category:** measured cache failure and confirmed overfetch. **Affected:** `apps/web/src/lib/api/football.ts:24`, `:38`, `:80`; `lib/api/fixtures.ts:5`; `apps/api/src/football/football.service.ts:362`.

**Evidence:** successful production build repeatedly reports `items over 2MB can not be cached (2149461 bytes)` for `/football/snapshot?`. Many pages fetch the whole catalog/snapshot and extra news, then filter or discard fields. **Impact:** the intended per-fetch cache is ineffective for that object; request/serialization cost and availability coupling increase. Other backend/full-route caches still exist; this is not a claim that all caching fails. **Safe reproduction:** normal production build with current data; inspect logged size. **Fix:** smaller endpoint projections/pagination and route-specific data, avoid redundant news fetching; explicitly test caching with representative growth. **Regression:** cacheable payload budget, warm/cold request counts and production page timings. **Priority: P1.**

### PERF-02 — MEDIUM — Global image optimization is disabled

**Classification/category:** confirmed transfer inefficiency, CWV impact not inferred. **Affected:** `apps/web/next.config.js:10`; `components/layout/Header.tsx:87`; `features/competitions/PremierLeaguePage.tsx:56`.

**Evidence/impact:** unoptimized images bypass responsive resizing; both logo variants are priority. Measured files: logos 30,763/44,881 bytes, UCL JPEG 388,179 vs existing WebP 18,882, PL PNG 216,981. Mobile users can download originals. **Safe reproduction:** production image requests and disk size inspection. **Fix:** after dependency security fixes, safe image allowlist/optimization or pre-sized assets; prioritize visible logo only. **Regression:** mobile transfer/responsive-source trace. **Priority: P2.**

### FE-01 — MEDIUM — Alert toggles erase favourites when team data is unavailable

**Classification/category:** confirmed browser-reproduced data loss. **Affected:** `apps/web/src/components/layout/ProfileDrawer.tsx:59`, `:84`, `:103`.

**Evidence:** fresh browser fixture contained one known team ID; blocked client snapshot fetch, opened settings and toggled “30 min kickoff”; saved IDs changed from one to `[]`. Update reconstructs IDs only from currently fetched teams. **Impact:** network errors or partial directories erase preferences during unrelated changes. **Safe reproduction:** `output/playwright/audit-settings-repro.js`, synthetic browser data only, all server writes blocked. **Fix:** update notification fields independently and preserve unknown IDs. **Regression:** pending/failed/partial team fetch plus each toggle leaves favourites unchanged. **Priority: P1.**

### FE-02 — MEDIUM — Clearing pending search leaves a permanent loading indicator

**Classification/category:** confirmed browser-reproduced state bug. **Affected:** `apps/web/src/features/search/SearchPage.tsx:50`, `:118`.

**Evidence:** type Arsenal, delay synthetic search response, clear after debounce; “Searching…” remains alongside empty-query instructions. Short-query branch does not reset loading; cancelled request's finally skips it. **Impact:** confusing stuck state and potentially stale errors. **Safe reproduction:** `output/playwright/audit-search-repro.js`. **Fix:** clear loading/error for short input with request-generation-safe state. **Regression:** cancel to empty/one-character query before resolution. **Priority: P2.**

### FE-03 — MEDIUM — Live-list pages do not poll at their apparent freshness interval

**Classification/category:** source-confirmed missing live refresh, no timed live-game test. **Affected:** `apps/web/src/app/live/page.tsx:5`; `components/football/FootballRuntime.tsx:13`; `features/matches/MatchesExplorer.tsx:49`.

**Evidence/impact:** shell refresh is 15 minutes; matches query has staleTime but no refetchInterval and disables focus refresh. Build revalidate=1m refreshes server cache on requests, not an idle mounted browser. Home/match centre have separate faster refresh, creating inconsistent score freshness. **Safe reproduction:** controlled changing live fixture and fake timers. **Fix:** visibility-aware bounded polling/query refresh. **Regression:** fixture score changes appear without interaction, hidden tabs stay bounded. **Priority: P1 for live-score release.**

### FE-04 — MEDIUM — Canonicals and profile metadata are incorrect

**Classification/category:** confirmed rendered SEO defects. **Affected:** `apps/web/src/app/layout.tsx:20`; `app/learn/page.tsx:8`; `app/teams/[teamId]/page.tsx:15`; `lib/seo/metadata.ts:3`.

**Evidence:** browser found canonical `https://fifa26-platform.com/` on learn/detail/library/checkout/live/competitions/players/statistics/standings/stadiums/search/favourites/notification routes. Team profile title derives its name from UUID, visibly yielding a UUID-based title for Crystal Palace. Transactional pages lack explicit noindex metadata. Site URL uses fallback if unset locally. **Impact:** misleading search/share identity and duplicate canonical signals. **Safe reproduction:** inspect page head/title for named routes. **Fix:** route-specific canonical/metadata from actual entity; noindex private/transactional pages; validated actual site origin. **Regression:** static/dynamic metadata assertions. **Priority: P2.**

### UI-01 — HIGH — Guide CTA text contrast fails badly in the rendered UI

**Classification/category:** measured accessibility defect. **Affected:** `apps/web/src/app/globals.css:80`; `app/learn/page.tsx:28`; `features/learn/ProductCard.tsx:21`.

**Evidence:** computed text on lime links is white/light despite dark text utilities. Unlayered global `a { color: inherit; }` outranks Tailwind-layer utilities. Browser sRGB luminance calculation: Explore guides **1.30:1**, View guide **1.20:1**, at 14 px. See `audit-contrast.js` and guide screenshots. **Impact:** primary shopping actions are hard to read; normal text requires 4.5:1 under WCAG AA. [W3C contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html).

**Safe reproduction:** inspect computed styles and run saved contrast measurement. **Fix:** correct CSS layer/reset precedence and apply semantic dark-on-lime CTA tokens; inspect all colored links. **Regression:** rendered contrast >=4.5:1 for normal CTA text and visual regression in both themes. **Priority: P1.**

### UI-02 — MEDIUM — Settings switches expose no checked state

**Classification/category:** confirmed browser/source accessibility defect. **Affected:** `apps/web/src/components/layout/ProfileDrawer.tsx:200`, `:213`, `:426`.

**Evidence:** visual switches are buttons; browser observed null `role`, `aria-checked`, `aria-pressed`. **Impact:** assistive technology cannot determine state. Component declared within parent may also remount on state changes; keyboard focus loss remains a follow-up, not proven here. **Safe reproduction:** accessibility tree and saved settings repro. **Fix:** stable component with native checkbox or switch role/state/focus. **Regression:** accessible role/state and keyboard-focus tests. **Priority: P1.**

### UI-03 — LOW — Commerce routes nest main landmarks

**Classification/category:** confirmed rendered semantic defect. **Affected:** `apps/web/src/components/layout/AppShell.tsx:22`; `app/learn/page.tsx:16`; `app/learn/[slug]/page.tsx:27`; `features/learn/Library.tsx:22`; `CheckoutSuccess.tsx:39`; `app/checkout/failed/page.tsx:2`.

**Evidence/impact:** browser counted two main elements on five commerce routes; inner main is inside shell main, complicating landmark navigation. **Safe reproduction:** DOM main count/ancestry. **Fix:** one shell main, route content sections/divs. **Regression:** no nested/main-duplicate landmarks. **Priority: P2.**

### UI-04 — MEDIUM — Checkout return pages mislabel the route and provide no support destination

**Classification/category:** confirmed rendered trust/recovery UX defect. **Affected:** `apps/web/src/components/layout/PageContext.tsx:8`, `:78`; `app/checkout/failed/page.tsx:2`; `features/learn/CheckoutSuccess.tsx:26`; `components/layout/Footer.tsx:12`.

**Evidence:** both success and failed URLs show “Page Not Found” breadcrumb. Failure copy instructs charged users to contact support but no contact action/address is provided in the page/footer. **Impact:** users cannot distinguish a valid payment return from routing failure or act on recovery instructions. **Safe reproduction:** visit return routes without payment; screenshot `audit-checkout-failed-390.png`. **Fix:** explicit checkout breadcrumb/return-state labels, reachable support contact and safe order reference, pending messaging aligned with PAY-02. **Regression:** direct/expired/pending/failed/success states show correct labels and actionable support. **Priority: P1.**

### UI-05 — LOW — Storefront form and product terms are incomplete

**Classification/category:** confirmed source/UX implementation gaps. **Affected:** `apps/web/src/features/learn/BuyButton.tsx:19`, `:27`, `:48`; `CheckoutSuccess.tsx:40`; `lib/api/store.ts:55`.

**Evidence/impact:** email input is outside a submitted form and buy checks only non-empty; native email validity/Enter submission is not invoked, though backend format validation exists. Checkout brand is WCCompanion while site is NinetyPlus. Browser-only access, 30-day expiry and 20-token retention are not clearly disclosed at the point of purchase; users may lose access after clearing storage. **Safe reproduction:** inspect form and UI; do not submit a nonempty email to provider. **Fix:** form/inline validation, coherent brand and clear access/recovery terms before purchase. **Regression:** invalid email/Enter handling, purchase terms visible, storage-unavailable path. **Priority: P2; recovery remains P0 under PAY-02.**

### PERF-03 — LOW — Checkout and messaging code are loaded globally

**Classification/category:** confirmed unnecessary dependency loading; timing impact unmeasured. **Affected:** `apps/web/src/components/layout/Footer.tsx:25`; `components/common/SupportCheckout.tsx:103`; `components/providers/PushNotificationListener.tsx:3`.

**Evidence/impact:** footer loads Razorpay afterInteractive on every route; global push listener statically imports messaging SDK even when alerts disabled. **Safe reproduction:** non-commerce page network/import inspection. **Fix:** intent-based checkout loading and conditional notification SDK import without breaking permission gesture timing. **Regression:** no checkout request before intent; permission and payment UI still work. **Priority: P2.**

### SEC-08 — MEDIUM — Production frontend lacks explicit browser security headers

**Classification/category:** confirmed local production response; deployed edge unknown. **Affected:** `apps/web/next.config.js:2`; `apps/api/src/main.ts:41`.

**Evidence:** local `next start` homepage response had no Content-Security-Policy, X-Frame-Options, X-Content-Type-Options or Referrer-Policy. No corresponding app middleware/config was found. **Impact:** missing defense against framing, injected scripts and referrer leakage; this is not proof of XSS or CSRF. HSTS was absent on local HTTP, where it would not establish production TLS policy. **Safe reproduction:** inspect response headers only. **Fix:** tested origin/edge header policy including payment/analytics requirements, report-only CSP rollout followed by enforcement; HTTPS/HSTS on actual host. **Regression:** production-host headers, checkout embedding and permitted scripts verified. **Priority: P1.**

### FE-05 — LOW — Player fixtures show the farthest future games first

**Classification/category:** confirmed source/rendered ordering issue. **Affected:** `apps/web/src/lib/api/football.ts:298`; `features/players/PlayerProfilePage.tsx:124`.

**Evidence:** profile fixture selector sorts all kickoffs descending and takes four. On 15 December 2026 the inspected player page presented May 2027 fixtures rather than the next match. **Impact:** the small fixture preview omits nearer games and is less useful for following a player. **Safe reproduction:** future fixture dates spanning the season; inspect selected four. **Fix:** explicitly separate upcoming ascending and recent completed descending, reuse the shared ordering helper. **Regression:** overdue, live, future and completed fixture cases for profile selection. **Priority: P2.**

## D. Dedicated Razorpay payment audit

### Payment flow

```mermaid
flowchart TD
  A[Guide plus buyer email] --> B[POST payments/create-order]
  B --> C[Read DB price and create local order/items transaction]
  C --> D[Create Razorpay order server-side]
  D --> E[Attach provider order ID]
  E --> F[Standard Checkout]
  F --> G[Browser handler or callback POST]
  G --> H[HMAC check and independent provider payment fetch]
  H --> I{Captured with correct order amount currency?}
  I -- Yes --> J[Lock order and transact payment/purchase/paid state]
  I -- No --> K[Failure page; pending recovery absent]
  J --> L[Issue access token or five-minute return code]
  L --> M[Save bearer access in browser storage]
  M --> N[Library/download: token hash expiry and paid-order checks]
  N --> O[Private Supabase PDF proxied by API]
  P[Signed raw-body provider webhook] --> Q[HMAC validation]
  Q -- captured --> J
  Q -- refund.processed --> R[Acknowledged without revocation: PAY-01]
  Q -- unknown order --> S[Acknowledged without durable record: PAY-04]
```

### Controls verified and their limits

| Requirement | Assessment | Evidence / limitation |
|---|---|---|
| Product prices trusted only from backend | **Present** | `store.service.ts:59` reads active product and DB price; posted price is unused. Donation amount is a different voluntary-support flow. |
| Server-created provider orders | **Present** | `store.service.ts:67`; no private key passed to browser. Provider key ID is public by design. |
| Checkout signature | **Present** | `:105–114`: HMAC-SHA256 over order/payment IDs, 64-hex format and constant-time comparison. |
| Server order binding | **Present with design caveat** | HMAC initially uses submitted ID, but DB lookup and provider order/amount/currency checks follow. No substitution bypass found. Prefer first loading the server-bound checkout reference. |
| Independent payment status | **Present for store immediate verification** | Provider `payments.fetch` then captured/order/amount/currency checks. Support payments lack this, PAY-07. |
| Raw webhook verification | **Present** | `main.ts:41` has `rawBody:true`; service hashes the original Buffer with separate webhook secret. Missing/invalid secret/signature fails closed. |
| Captured-only fulfilment | **Present on recognized settlement paths** | Authorized, failed and cancelled states cannot pass `settle`'s captured test. A redirect alone grants no access. |
| Atomic settlement | **Present in implementation** | Transaction and `FOR UPDATE` protect payment/order/purchase writes. Actual PostgreSQL transaction behavior not integration-tested here. |
| Duplicate payment/purchase protection | **Present in schema/SQL** | Unique provider payment/order IDs and `(order_id,product_id)` plus conflict handling. No duplicate-purchase exploit shown. |
| Webhook delivery reliability | **Incomplete** | No durable inbox/reconciler; unmatched event dropped; event-ID dedup absent but business dedup exists. |
| Refund/reversal lifecycle | **Broken/incomplete** | Official refunds ignored; partial refunds/disputes/reversals not modeled. No refund initiation workflow implemented. |
| Entitlement access | **Present with weaknesses** | Hash/expiry/paid checks on library/download; weak null-token recovery and rotating completion tokens, PAY-05/06. |
| Digital files private | **Designed private, live state unverified** | Backend signs storage access then proxies bytes; no public PDF found in web assets. Bucket setup rejects existing public bucket. Actual bucket ACL/role grants not queried. |
| Browser return code | **Partly strong** | Random, hashed, five-minute expiry, locked single-use exchange; lost response after consumption still lacks robust recovery. |
| Secrets/logging | **No payment secret leak found in inspected source** | Backend env only; limited secret heuristic clean. Full git history/log store not audited. |
| Production mode | **Missing** | Live key IDs deliberately rejected. Local webhook secret assignment absent; dashboard/process settings unverified. |

### State machine and concurrency

Declared order states are `created`, `paid`, `failed`, `refunded`. Captured settlement can move `created` or `failed` to paid. Failed webhook only changes a created order, so delayed failure does not downgrade paid. Settlement rejects refunded orders, but actual refund events currently never reach that state. There is no pending/authorized/cancelled/partial-refund/dispute state. Closing checkout only releases frontend busy state; it is not a financial cancellation guarantee.

Callback and webhook share an order lock for settlement, and purchase/payment uniqueness is useful. However, token issuance occurs after settlement in direct verification and overwrites the single stored token, so financial idempotency does not imply response/access idempotency. Separate create-order requests produce independent chargeable orders; a disabled frontend button is not a server idempotency key. No multi-request PostgreSQL stress test was performed.

### Failure/scenario coverage

| Scenario requested | Result / evidence |
|---|---|
| Price tampering, invalid signatures | Source and existing mocked tests cover server price and signature rejection. |
| Successful/failed/cancelled real checkout | Not executed; test-mode credentials alone do not make the configured DB/storage disposable. |
| Authorized payment | Existing unit test rejects it; later captured recovery is missing. |
| Duplicate webhook | Constraints/locking reviewed; real concurrent duplicate-delivery test missing. |
| Out-of-order failed webhook | Conditional UPDATE preserves paid state in source. |
| Refund webhook | Actual-service, signed synthetic fixture confirmed ignored; no real refund. |
| Unmatched captured webhook | Actual-service fixture confirmed successful acknowledgement without durable storage. |
| Delayed webhook or closed checkout | Can settle in DB, but no reliable buyer delivery/recovery, PAY-02. |
| Captured payment with DB update failure | Transaction should roll back and error permit provider retry; real rollback and eventual recovery unverified. |
| Network timeout/provider order mapping failure | Local failed state possible after external order exists; durable reconciliation absent. |
| Concurrent verify/callback/exchange | Settlement lock present; token rotation race identified; real DB contention not tested. |
| Unauthorized/expired product download | Token/expiry/paid predicates reviewed; actual HTTP/DB/storage authorization test not run. |
| Return page without payment | Browser shows no recent purchase, does not unlock content. |
| Registration/login/logout/expired account session | Not applicable to implemented account model; customer accounts do not exist. Token expiry still requires isolated integration coverage. |

Minimum acceptance before live mode: official sandbox refund fixtures; isolated PostgreSQL migrations/constraints/rollback tests; concurrent settlement and access tests; real sandbox captured/failed/cancelled checkout; delayed/lost callback recovery; private-storage ACL and another buyer's download denial; verified webhook subscriptions/capture settings; operational reconciliation and support process.

## E. UI/UX and accessibility audit

### Observed visual quality

The rendered product has an identifiable football dashboard style: dark teal surfaces, green accents, club crests, compact fixtures and sensible mobile navigation. It is not a generic undifferentiated landing page. Desktop hierarchy is clear and tablet/mobile layouts adapt without document-level horizontal overflow in the measured routes. The guide covers give the store a distinct identity that should be retained.

The main weaknesses are usability and consistency: 9–11 px metadata can be hard to read; storefront lime CTA colors diverge from the dashboard and currently lose their intended text color; guide product pages are very long on mobile with repeated rounded outcome/chapter cards; checkout/recovery states are much less considered than the marketing pages. Decorative blur, badge repetition and stacked containers appear in commerce, but aesthetic preference alone is not treated as a security or release-critical defect.

Full-page screenshots capture fixed navigation at its viewport position and may show below-fold lazy images before scrolling; those artifacts are **not** independently classified as permanent overlaps or broken images.

| Page/component | Specific recommendation |
|---|---|
| Home | Preserve three-column desktop/dashboard identity. Enlarge important date/status metadata; keep competition ribbons secondary. On mobile keep clear horizontal-scroll affordance for competition cards. |
| Matches/live | Add consistent refresh status and visible-tab updates; translate raw stage names such as `LEAGUE_STAGE`/`REGULAR_SEASON` into product language. |
| Competitions | Maintain competition-specific imagery; normalize duplicate season labels and ensure stale/partial data explanations remain visible. |
| Guides listing | Fix lime-link contrast first. Reduce oversized hero height and repeated badges if they delay product discovery, while retaining illustrated covers. |
| Guide detail | Place price/email/purchase action earlier on mobile or provide a clear persistent jump action; tighten repeated outcome/chapter cards. Explain access duration and recovery before purchase. |
| Library/checkout | Correct breadcrumb/metadata; design pending, expired, empty, unavailable-storage and charged-without-access states with actual support actions. |
| Profile settings | Fix data loss and accessible switch state. Show directory loading/error separately; avoid rebuilding unrelated preferences. |
| Search | Cancel loading correctly, avoid showing “no results” while still searching, preserve meaningful error/empty distinction. |
| Player detail | Use nearest upcoming/recent fixtures rather than season-end fixtures. The empty statistics copy is truthful; use an unmistakable empty-state visual rather than a spinner-like symbol. |
| Stadium detail | Inspected PreZero Arena showed “Matches at this venue” with an empty area. Add explicit no-fixtures/unavailable distinction (`app/stadiums/[stadiumId]/page.tsx:66`). Missing capacity should remain honest rather than invented. |
| Admin | Session security before polish. Public shell is acceptable only while all backend actions continue enforcing authorization. |

### Browser evidence and limits

Browser used the existing local dev site at `http://localhost:14000` and configured local API at port 10000. Auditors did not start the NestJS backend. A separate audited production frontend ran at `http://127.0.0.1:14002` for measurement. All non-GET/HEAD requests from the isolated browser were aborted before navigation, preventing device registration, admin actions, purchase creation and analytics writes. Synthetic search delay and client snapshot failure were added only for explicit reproductions.

- Home inspected at 1440×1000, 768×1024 and 390×844. Commerce, matches/live and competition directory also captured at desktop/mobile. Remaining major routes captured at mobile; not every detail variant was exercised at every viewport.
- Home and 25-route primary sweep rendered; the unknown path returned 404. Disabled history/points-table/knockout pages rendered not-found content with streamed dev responses of 200; they call framework `notFound()` and are not described as authorization bypasses.
- Additional player and stadium profiles rendered (Gian-Luca Waldschmidt and PreZero Arena), with screenshots. Missing news article was visited in the final script before an unrelated checkout-button wait timed out; no status assertion from that interrupted script is claimed.
- Across the primary measured pages, document scrollWidth equaled viewport width (390 or 1440). This does not replace 320 px, zoom, RTL, keyboard, screen-reader or touch-device testing.
- Browser search cancellation and favourite loss reproduced as described; accessible switch attributes and nested main counts directly inspected.
- Local dev Buy button was disabled during one late interaction attempt; that check timed out. Production-mode recheck showed Razorpay loaded and both purchase/support buttons enabled. Do not classify the transient dev state as a proven production checkout failure.
- After dismissing the first-visit tour in the production browser, clicking Buy with an empty email displayed **“Enter your email address.”** No order was created. The mobile navigation menu opened successfully and was captured in `output/playwright/audit-mobile-menu.png`. A first interaction was blocked by the tour as expected; avoid presenting the general onboarding tour over payment-return workflows.
- No complete screen-reader session, automated axe sweep, exhaustive keyboard/focus test, payment modal journey, actual push registration, or all-browser compatibility matrix was run.

Representative artifacts: [desktop home](output/playwright/audit-home-desktop.png), [tablet home](output/playwright/audit-home-768.png), [mobile home](output/playwright/audit-home-390.png), [guide listing](output/playwright/audit-learn-1440.png), [mobile guide](output/playwright/audit-learn-formation-decoder-390.png), [checkout failure](output/playwright/audit-checkout-failed-390.png), [search reproduction](output/playwright/audit-search-cleared.png), [settings reproduction](output/playwright/audit-settings-data-loss.png), [player](output/playwright/audit-players-detail-390.png), [stadium](output/playwright/audit-stadiums-detail-390.png). The `audit-*.js` scripts in this directory are audit harness artifacts, not application source edits.

## Performance measurements and limitations

One **local production-build** navigation at 390×844, no CPU/network throttle, existing local API, warm/prerendered route and possible browser resource cache. This is a diagnostic sample, **not** Lighthouse, CrUX, a percentile, an SLA, or representative mobile-network performance. The first-visit tour was present on this new origin and can affect LCP selection. CLS was observed only through about two seconds after network idle; INP was not measured.

| Measurement | Observed |
|---|---:|
| Homepage HTTP status / Next route cache | 200 / STALE |
| Navigation TTFB | 44 ms |
| DOMContentLoaded | 246 ms |
| Load event | 294 ms |
| Observed LCP | 284 ms |
| Observed cumulative layout shift | 0.001087 |
| Next static JS resources loaded | 18 |
| Encoded / decoded JS resource bodies | 261,650 / 867,904 bytes |
| JS transfer size including resource overhead | 267,050 bytes |
| All resource entries | 78 |
| All production static JS files on disk | 38 files; 1,104,873 uncompressed bytes (not one-route bundle size) |
| Football snapshot reported by Next build | 2,149,461 bytes; rejected by 2 MB data-cache entry limit |

Vercel analytics/speed-insights script endpoints return 404 on plain local `next start`; hosting-dependent integration must be checked on the actual frontend host. This local result does not prove they fail on Vercel. Security header observations are in SEC-08. No real DB query plan/latency, connection-pool saturation, provider load, regional TTFB, p75 CWV or sustained memory measurements were available.

Performance follow-up should use a production-like host, realistic data volume, cold and warm cache, throttled mobile network, a tour-dismissed repeat visit, multiple samples, and trace attribution. Start with PERF-01's measured cache failure before micro-optimizing React renders. Request-count/source evidence also shows `NewsPage.tsx:9` waits for full football data before fetching its dedicated feed; it should not depend on a healthy global snapshot to display healthy news.

## Security, database and operations assessment

The audit maps to [OWASP Top 10:2025](https://top10.owasp.org/2025/), including access control, misconfiguration, supply chain, cryptography, injection, insecure design, authentication, integrity, logging, and exceptional conditions. It is not a penetration-test certification.

### Trust-boundary threat model

| Abuse/failure case | Current control | Remaining risk/action |
|---|---|---|
| Browser forges price/payment success | DB pricing, checkout HMAC, provider capture check, no redirect fulfilment | Preserve these controls; repair recovery/refund state and prove races in PostgreSQL. |
| Caller claims another purchase | Random bearer token, hash/expiry/paid checks | Null-token recovery needs independent ownership proof; UUID disclosure prerequisite documented. |
| Anonymous caller exhausts registration/provider capacity | Some payment IP quotas; outbound football budget | Distributed inbound limits, device expiry and bounded external operations needed. |
| Privileged browser credential stolen | Server checks admin secret | Persistent localStorage and weak browser header defense widen impact; adopt short-lived admin session. |
| Startup/provider failure corrupts data or hides outage | Transactions and job locks in modern subsystem | Disable schema sync, authenticate DB TLS, readiness 503, durable payment recovery and restore proof. |

### Control coverage

- **Access control:** admin writes and scheduler hooks fail closed on missing/invalid configured secret. Device updates use random ownership secret/hash. Purchase download/library predicates are present. Recovery defect and shared admin credential limitations remain.
- **Injection/XSS:** inspected SQL uses parameters/repository criteria; no confirmed SQL injection found. No frontend `dangerouslySetInnerHTML` sink found. These searches are not exhaustive fuzzing. React rendering, checked news HTTP(S) URLs and same-origin notification click checks are positive controls.
- **CSRF/session:** no cookie-based customer session was found, so missing CSRF token is not automatically a demonstrated exploit. Browser capabilities/shared header secret drive current protected operations. CORS has explicit origins, not wildcard, but includes localhost in all environments and enables credentials; deployed origin policy should be reviewed.
- **SSRF/redirects/file handling:** ordinary provider URLs are configured, not arbitrary user URLs. No confirmed arbitrary SSRF or unsafe frontend redirect was established. Private PDF path comes from DB and is encoded, filename sanitized, PDF signature/size checked, response no-store/nosniff; timeout/stream cap remain missing. Actual storage grants unverified.
- **Authentication:** customer account/password/cookie flags and logout cannot be verified because the account lifecycle is absent. Admin secret and purchase/device capability storage require explicit threat acceptance or replacement.
- **Configuration/supply chain:** DEP-01, SEC-01/02/08 and deployment gaps are substantial. No secret value printed; public Firebase configuration/key ID is not equivalent to server secret leakage.
- **Logging/monitoring:** FCM token leak confirmed. Payment event metrics, durable failure queue, alerting and reconciliation not found. Provider-managed dashboards/log policies were not inspected.

### Database integrity

Healthy schema features include positive paise checks, INR restriction, product slug/path uniqueness, order/payment provider ID uniqueness, purchase composite uniqueness, foreign keys, hashed unique access tokens, primary keys on return codes/rate-limit scopes, and RLS enable statements without public policies for store tables. Order lock plus transactional settlement is a strong foundation. Football schema also has provider aliases, device-token uniqueness, deterministic delivery IDs, due-delivery indexes and backend-owned RLS tables.

Outstanding checks: applied migration/schema parity, actual DB roles/RLS bypass grants, unique-constraint race behavior, foreign-key orphan counts, amount reconciliation, production indices/query plans, backup encryption/retention, point-in-time restore and a timed restore rehearsal. None were tested on the configured database. Sensitive purchase email remains stored as PII; retention/access policy is not documented. Expired return codes/rate-limit keys have no evidenced cleanup policy. Avoid claiming that encryption at rest or provider backup defaults are configured merely from the use of Supabase/PostgreSQL.

Manual `CREATE TABLE IF NOT EXISTS` SQL and ORM synchronization coexist; this is not a versioned migration strategy. `payments.payment_status` lacks a constrained enum/check, and refund accounting is not modeled. Indexes should be selected from actual query plans rather than added speculatively; the primary blocker is controlled migrations and financial correctness, not an invented benchmark.

### Needs verification — conditional risks, not additional proven exploits

| Candidate | Evidence / prerequisite | Smallest safe next check |
|---|---|---|
| Tournament cache-miss pool starvation | `tournaments.service.ts:301` holds transaction connection while provider budget can need another transaction (`football-data.client.ts:49`); parallel cold keys required. | Disposable PostgreSQL pool/concurrency test; do not claim measured deadlock. |
| Legacy duplicate subscriptions | `notification.service.ts:558` read-then-insert; legacy token column lacks unique constraint. | Concurrent isolated inserts and migration/data-duplication inspection. |
| Duplicate external push after crash | `football.jobs.ts:549` sends FCM before transaction commit; crash can replay external side effect. | Fault-injection fake FCM test; define at-least-once semantics and client event dedup. |
| Shared-proxy rate-limit bucket | Store keys on request IP, main has no explicit proxy policy. | Inspect actual ingress topology and controlled multi-client quota test. |
| Production dependency exploitability | Advisory matches confirmed; host, feature use and edge controls differ. | Deployed artifact/config reachability inventory; no exploit required for upgrade decision. |
| Missing profile HTTP semantics | Team/player/stadium absence returns EmptyState instead of `notFound()` (`TeamDetailsPage.tsx:21`, `PlayerProfilePage.tsx:12`, stadium page `:11`). | Production missing-record status/robots test; distinguish stream status from UI. |
| Paid PDF bucket privacy/DB role isolation | Schema/setup intent is private; actual ACL/role state not inspected. | Isolated anonymous-versus-authorized storage/DB checks with nonproduction fixture. |
| Shutdown cleanup | Main lacks `enableShutdownHooks`, while jobs define cleanup. | Staging SIGTERM/drain test without payment interruption. |

## F. Technical debt

1. **Two payment implementations with different guarantees.** Donation and store signatures, capture checks, persistence and limits diverge. Consolidate settlement policy after tests establish behavior; do not move business logic into Next.js.
2. **New and legacy football APIs coexist.** New device/provider/cache paths are well guarded; older notification/proxy/match paths retain validation, timeout and cache defects. Deprecate based on caller inventory instead of broad rewrites.
3. **Broad snapshot coupling.** Search, players, venues, statistics and news often load fields they do not render. This is now supported by an actual cache-size failure, not just architectural taste.
4. **Schema management lacks one owner.** ORM sync, football SQL, digital-products SQL and maintenance CLIs need versioned migration sequencing and documented rollback/compatibility decisions.
5. **Global CSS precedence undermines component tokens.** Existing Tailwind utilities cannot reliably override unlayered global anchor styles; the observed CTA contrast is the concrete cost. Retain the established theme but normalize layer ownership.
6. **Tests are valuable but not a delivery gate.** Unit/source-transformation tests do not cover DB concurrency or browser lifecycle; frontend has no test script, lint fails, CI evidence absent. Existing screenshots from earlier work are not current acceptance evidence.
7. **Dependency/runtime drift.** Lockfile advisories, `latest` Base UI declaration, non-frozen deployment and inconsistent Node declarations require controlled upgrades, not audit-time installs.
8. **Operational contracts missing.** Durable financial recovery, buyer support, refund policy, retention, restore testing, readiness/alerts, credential rotation and mode configuration need explicit documented ownership.

## G. Recommended fix priority

### P0 — Immediate blockers

- DEP-01: triage/upgrade vulnerable runtime dependencies, especially affected Windows-hosted Next.js; establish deployed reachability.
- PAY-01: correct official refund processing and entitlement/ledger revocation.
- PAY-02: durable pending-payment delivery/recovery and reconciliation.
- SEC-01: disable production schema synchronization and establish reviewed migrations before deployment.

### P1 — Must fix or establish acceptance evidence before production

- PAY-03–07: explicit validated live-mode rollout only after sandbox acceptance; durable webhook intake, idempotent access, owner-bound recovery, support-payment capture ledger.
- SEC-02–08: database certificate verification, inbound quotas, short-lived admin auth, boundary validation, token-safe logging, readiness semantics and browser security-header policy.
- RUN-02: bound private-download fetch time/size; retain current access checks.
- QA-01 / DEP-02: green non-mutating lint/types/build/tests, frozen deploy, environment/runtime parity, isolated PostgreSQL and payment E2E, migration/restore/rollback and monitoring evidence.
- PERF-01: split or project oversized snapshot so intended caching works with production data.
- FE-01 / FE-03: prevent preference loss and meet live-score freshness behavior.
- UI-01 / UI-02 / UI-04: readable purchasing actions, accessible preference controls and truthful/actionable payment-return UI.
- Verify real webhook subscriptions/capture mode, storage privacy and deployment secrets; local `.env` presence is not that verification.

### P2 — Important improvements

- RUN-01 and legacy RUN-02: TTL-aware detail cache and bounded provider adapters.
- FE-02 / FE-04 / FE-05: cancellation state, accurate canonical/entity metadata, useful fixture ordering.
- PERF-02/03: image transfer and conditional third-party loading after security upgrades.
- UI-03/05: landmarks, form behavior, product terms, consistent brand and focused mobile storefront.
- Add explicit stadium/profile empty states, test missing-resource semantics, cleanup expired capability/rate-limit records and document notification delivery semantics.

### P3 — Future enhancements

- Broader browser/assistive-technology matrix, field-performance dashboards and representative load testing.
- Carefully remove verified unused UI/legacy adapters after caller telemetry and ownership decisions.
- More granular personalization/account recovery if required by product goals; do not add customer accounts merely to satisfy an assumed architecture.

## H. Final production verdict

**NOT READY FOR PRODUCTION.**

Release is blocked by confirmed refund and buyer-recovery failures, intentional test-only commerce, unresolved runtime dependency advisories, unsafe database startup/TLS configuration, inconsistent abuse/privileged-credential controls, failed lint and absent critical integration evidence. Rendered accessibility and preference-loss defects also need correction before a general release.

The passing 235 unit tests, builds, and responsive smoke checks demonstrate useful engineering progress. They do not establish safe real-money fulfilment, deployed security, production performance or recovery readiness. The outstanding P0/P1 items above, sandbox/database acceptance matrix, live infrastructure configuration and restore/monitoring evidence must be closed in a separate implementation and verification phase. **No issue in this report has been fixed by this audit.**

Final workspace hygiene: the isolated audit browser and separately started production frontend were stopped; the existing dev/backend processes were left alone. pnpm audit removed two tracked SQLite cache sidecars as a cache-maintenance side effect; their original index contents were restored without changing the index. Final tracked worktree diff against the user's staged state was empty. Report, screenshots, browser traces and audit harnesses remain as new audit artifacts.
