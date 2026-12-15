
# Production Engineering Rules

## Architecture
- Frontend: Next.js + TypeScript.
- Backend: NestJS + TypeScript.
- Database: PostgreSQL.
- Payments: Razorpay Standard Checkout.
- All payment business logic belongs in NestJS.
- Keep frontend and backend responsibilities separate.

## Payment Rules
- Never trust client-provided prices.
- Never expose payment secrets.
- Never grant access based on frontend redirects.
- Verify checkout signatures server-side.
- Verify webhooks using the raw request body.
- Use database transactions for payment fulfilment.
- Make webhook handling idempotent.
- Never process the same payment twice.
- Verify payment status before granting access.

## Security Rules
- Follow OWASP application security guidance.
- Validate every incoming request.
- Enforce ownership checks on protected resources.
- Apply rate limiting.
- Protect against IDOR, XSS, CSRF and injection.
- Use secure authentication and session handling.
- Never log secrets, credentials or sensitive payment data.

## Engineering Workflow
- Inspect existing code before making changes.
- Understand dependencies before modifying architecture.
- Write tests for critical business logic.
- Run lint, type-check, tests and builds.
- Review security implications before merging.
- Never silently remove existing security checks.
- Document architectural decisions.

## UI Quality
- No generic AI-generated layouts.
- Maintain a consistent design system.
- Ensure responsive desktop and mobile layouts.
- Verify the actual rendered UI.
- Prioritize usability and accessibility.
