# DMAG TalentOS

[![Backend QA](https://github.com/darshanmd1716-maker/DMAGS-TalentOS-Cursor/actions/workflows/backend-qa.yml/badge.svg)](https://github.com/darshanmd1716-maker/DMAGS-TalentOS-Cursor/actions/workflows/backend-qa.yml)

Multi-tenant HR + recruiting workspace: applicant tracking, employee operations, payroll records, billing (Stripe/Razorpay), and role-based dashboards. See [PRODUCT-HANDBOOK.md](PRODUCT-HANDBOOK.md) for the full product and developer guide, and [DEPLOYMENT.md](DEPLOYMENT.md) for step-by-step deployment.

## CI Quality Gate

- Workflow: `Backend QA` (`backend-qa` job runs the Jest suite; `frontend-build` verifies the Next.js production build)
- Job names to require in branch protection: `backend-qa`, `frontend-build`
- Generated artifacts:
  - `backend/reports/qa-test-report.json`
  - `backend/reports/qa-pass-fail-summary.json`

## Test suites

- `backend/tests/qa.e2e.test.js` — end-to-end product flows and tenant isolation
- `backend/tests/auth-security.test.js` — password reset, email verification, refresh-token rotation/revocation, admin password reset
- `backend/tests/payroll-leave.test.js` — payroll math, input validation, leave balance lifecycle
- `backend/tests/billing-webhooks.test.js` — Razorpay webhook signature verification and subscription state transitions

Run locally: `cd backend && npm test`
