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
- `backend/tests/phase2-limits-platform.test.js` — numeric plan limits, platform operator console, CSV export, resume file parsing
- `backend/tests/phase3-security.test.js` — mass-assignment stripping, validation 400s, status state machines, atomic plan enforcement, CSRF/origin defense, email-verification gate, platform token login, resume magic-byte checks
- `backend/tests/phase4-recruiting.test.js` — bulk resume parsing, offer→hire workflow integrity, interviewer validation, job lifecycle guard, unified search
- `backend/tests/phase5-hr-lifecycle.test.js` — offboarding, working-day leave engine, document vault, offer PDF, onboarding checklist, bulk attendance, org chart
- `backend/tests/statutory-payroll.unit.test.js` — statutory calculation engine (PF/ESI/PT/TDS), hand-verified against FY2025-26 rules
- `backend/tests/phase6-statutory-payroll.test.js` — policy config, statutory run, pay-cycle lock, payslip PDF, statutory registers
- `backend/tests/phase7-staffing.test.js` — client→placement→timesheet→client-invoice loop, bench + margin, submissions, C2H conversion, tenant isolation
- `backend/tests/phase8-analytics.test.js` — reports (funnel/attrition/headcount/metrics), notifications (emit + read), scheduled jobs (leave accrual idempotency, trial reminders)
- `backend/tests/phase9-integrations.test.js` — MFA enroll/enable/login step-up + backup codes, API keys + v1 API, HMAC webhooks, SCIM provisioning
- `backend/tests/phase10-hardening.test.js` — liveness/readiness probes, optimistic-concurrency 409, GDPR/DPDP export + erasure
- `backend/tests/approvals.test.js` — multi-step approval chain (HR→Admin), rejection short-circuit, backward-compatible no-chain path

Run locally: `cd backend && npm test` · typecheck: `npm run typecheck`

### Frontend E2E (Playwright)

- `frontend/e2e/a11y.spec.js` — axe-core WCAG 2.1 A/AA gate over 5 public + 11 authenticated pages; fails on any violation.

- `frontend/e2e/smoke.spec.js` — public pages render, signup creates a workspace, session rehydrates from the refresh cookie on a hard reload (TOS-013), login authenticates a returning user, and protected routes redirect when signed out.

Run locally: `cd frontend && npm run test:e2e`. Playwright's `webServer` boots the API against an in-memory MongoDB replica set (`backend/scripts/e2e-server.js`) and the Next dev server, runs the specs in its own headless Chromium, then tears both down — no external services or seeded data required. First run needs the browser: `npx playwright install chromium`. CI runs it as the `frontend-e2e` job.

## Approval-chain engine

Configurable multi-step approvals, **opt-in per tenant** (no chain configured → the existing direct approve/reject flow is unchanged).

- **Configure:** `PUT /api/approvals/chains/:entityType` (Admin) with ordered steps, each satisfied by a role (`leave`, `reimbursement`, `offer`, `payroll`).
- **Route:** creating a leave with a chain configured spawns an `ApprovalRequest`; the leave stays Pending until every step approves. `GET /api/approvals/pending` lists what your role can act on; `POST /api/approvals/:id/act` records Approved/Rejected with an optional comment.
- **Finalize:** the last approval fires the entity's finalizer — for leave, it settles the balance and sets the status (a rejection ends the request and leaves the balance untouched). UI at `/dashboard/approvals`.

## TypeScript adoption (incremental)

Type-checking is enabled without a runtime/build change: `tsconfig.json` has `checkJs: false`, so files opt in with `// @ts-check` + JSDoc. `npm run typecheck` runs `tsc --noEmit` and is wired into CI. Core services (`statutoryPayroll`, `leaveCalc`, `csv`, `passwordPolicy`, `approvalEngine`, `leaveApproval`) are typed and pass clean; new files add `// @ts-check` and the set grows over time toward full `.ts`.

## Enterprise hardening (Phase 10)

- **Probes:** `/health` is liveness (cheap, always 200 if the process is up); `/ready` is readiness (503 when the DB is down, reports optional Redis/SMTP) so a load balancer can drain an instance without restarting it.
- **Graceful degradation (frontend):** an App Router error boundary (`app/error.js`) and `app/not-found.js` replace blank-page failures with recoverable fallbacks.
- **Optimistic concurrency:** send `expectedVersion` (the record's `__v`) with a company-profile update; a stale version returns `409 VERSION_CONFLICT` instead of silently clobbering a newer edit. Backward compatible (omit to keep last-write-wins).
- **Accessibility:** skip-to-content link, `#main-content` landmark, and `window.prompt` replaced with an accessible inline flow (2FA disable). Responsive layout verified at mobile/tablet/desktop (off-canvas drawer → persistent sidebar; no horizontal overflow; tables wrapped).
- **Data-subject requests (GDPR/DPDP):** `GET /api/company/data-subject/:userId/export` returns everything held about a user; `POST …/erase` anonymizes PII, disables login, and revokes sessions while retaining rows for audit integrity.
- **Line endings:** `.gitattributes` normalizes to LF (run `git add --renormalize .` once to apply to existing files).

**Deferred (need external accounts / larger scope):** full SAML/OIDC SSO login and SaaS connectors (Phase 9), the configurable workflow/approval-chain engine (Phase 8), and the incremental TypeScript migration.

## Integrations & platform (Phase 9)

- **MFA / 2FA (TOTP):** enroll at `/dashboard/security` (secret + otpauth URI), confirm a code to enable, get 10 single-use backup codes. Login then returns an MFA challenge; the second factor is verified at `POST /api/auth/mfa/verify`. Endpoints: `/api/auth/mfa/{setup,enable,disable,verify}`.
- **API keys:** `/api/developer/keys` (Admin) mint per-tenant keys (`read` or `read_write`), shown once, hashed at rest. Programmatic read API at **`/api/v1`** (candidates, employees) authenticated by `X-API-Key`/Bearer.
- **Outbound webhooks:** `/api/developer/webhooks` register endpoints; deliveries are HMAC-SHA256 signed (`X-TalentOS-Signature`) on events (`candidate.created`, `offer.accepted`, …). Choose **Slack/Teams** kind for an incoming-webhook message.
- **SCIM 2.0:** point an IdP at **`/scim/v2/Users`** (create/list/get/patch/deactivate) authenticated by a `read_write` API key — auto-provision and deprovision (disable) users.
- **Deferred (need your external accounts to verify):** full **SAML/OIDC SSO login**, and the specific SaaS connectors (Google/Outlook Calendar, DocuSign e-sign, QuickBooks/Tally). The webhook + API-key + SCIM foundation is what those integrations build on.

## Analytics, reports & automation (Phase 8)

- **Reports** (`/api/reports`, behind the `analytics` plan feature): `recruitment-funnel`, `offers`, `attrition`, `headcount` — each JSON or `?format=csv` — plus a `metrics` summary (time-to-hire from pipeline logs, offer acceptance rate, attrition rate). Surfaced at **`/dashboard/reports`**.
- **In-app notifications** (`/api/notifications`): per-user list, unread count, mark read/all-read; emitted on new leave requests (to HR) and leave decisions (to the applicant). Surfaced at **`/dashboard/notifications`** (auto-expire after 90 days).
- **Scheduled jobs** (`src/services/scheduledJobs.js`, run daily via node-cron in `server.js`, disable with `DISABLE_CRON=1`): monthly leave accrual (idempotent per month) and trial-ending reminders (deduped). Job functions are pure and unit-tested; `CRON_DAILY` overrides the schedule.
- **Deferred:** the configurable workflow/approval-chain engine (most invasive, least testable) — planned as its own focused pass.

## Staffing / C2H (Phase 7)

The staffing suite (the differentiator vs. generic HRIS) — surfaced at **`/dashboard/staffing`** for Admin/HR/Recruiter, verified end-to-end in a browser:

- **Clients & vendors:** masters with contacts, net terms (`/api/staffing/clients`, `/vendors`).
- **Placements:** deploy a consultant at a client with bill/pay rates; **margin** (bill − pay) and margin % computed; status lifecycle Active → Ended/Converted with C2H conversion date (`/api/staffing/placements`).
- **Bench:** consultants (C2H/Contract/Consultant) with no active placement (`/api/staffing/bench`).
- **Margin summary:** active placements, bench count, aggregate margin, margin-by-client (`/api/staffing/margin`).
- **Submissions:** pitch a candidate/consultant to a client through the interview funnel (`/api/staffing/submissions`).
- **Timesheets → client invoicing:** log hours per placement, approve, then generate a client invoice at the bill rate with captured margin; double-invoicing prevented (`/api/staffing/timesheets`, `/api/staffing/invoices/from-timesheet/:id`).

## Statutory payroll — India (Phase 6)

> ⚠️ **Compliance disclaimer.** The statutory engine ships with configurable **FY 2025-26 India defaults** (PF/EPS/EDLI, ESI, Professional Tax, TDS). These are **not tax or legal advice**. Rates, ceilings, and Professional Tax slabs change and vary by state; **TDS is a provisional monthly estimate**, not a final computation. A qualified payroll professional / Chartered Accountant must validate the configuration and outputs before real salaries or statutory filings rely on them. Every rate is overridable per company via the policy endpoint.

- **Calculation engine:** `src/services/statutoryPayroll.js` (pure, unit-tested) computes PF (employee/employer with EPS/EPF split, EDLI, admin), ESI (with the ₹21,000 gross ceiling), Professional Tax (configurable slabs), and provisional TDS (new-regime slabs, ₹75,000 standard deduction, §87A rebate, 4% cess), returning net pay and full employer cost.
- **Policy config:** `GET/PUT /api/payroll/statutory/policy` (behind the `payrollAdvanced` plan feature).
- **Run:** `POST /api/payroll/statutory/run` with an explicit monthly `structure` or a `monthlyCtc` (derived via a configurable Basic/HRA split); stores a `Payslip` snapshot.
- **Finalize / lock:** `POST /api/payroll/statutory/payslips/:id/finalize` freezes the pay cycle.
- **Payslip PDF:** `GET /api/payroll/statutory/payslips/:id/pdf`.
- **Statutory registers:** `GET /api/payroll/statutory/registers/{pf|esi|pt|tds}?month=YYYY-MM` (CSV).

## Dashboard pages (Admin/HR)

The Phase 5/6 backends are surfaced in the dashboards (linked from the sidebar):

- **`/dashboard/payroll`** — run statutory payroll (CTC auto-split or explicit structure), review the breakdown, finalize/lock payslips, download payslip PDFs, and export PF/ESI/PT/TDS registers.
- **`/dashboard/people`** — per-employee onboarding checklists and offboarding (with the login-disable + seat-reclaim confirmation).
- **`/dashboard/documents`** — upload/list/download/delete employee documents.

All three were verified end-to-end in a browser against a live API.

## HR lifecycle (Phase 5)

- **Offboarding:** `POST /api/employees/:id/offboard` marks the employee `Exited`, disables the login, revokes their sessions, and reclaims the plan seat; exited staff are hidden from the directory (pass `?includeExited=true` to see them). Disabled accounts cannot log in.
- **Leave engine v2:** working-day counting that excludes weekends and the company holiday calendar, with overlap rejection; `Leave` dates are now real `Date` values.
- **Document vault:** `POST/GET/DELETE /api/documents` — upload (≤10 MB, magic-byte checked), list (binary never included), download; tenant-scoped, employees see only their own linked documents.
- **Offer-letter PDF:** `GET /api/offers/:id/pdf` renders a branded offer letter (download button on the recruiter offers list). E-sign is deferred to Phase 9.
- **Onboarding checklist:** `POST/GET/PUT /api/onboarding/tasks` — trackable per-employee tasks with assignee/due date, replacing the single onboarding timestamp.
- **Attendance v2:** `POST /api/attendance/bulk` marks many employees for one date in a single request.
- **Org chart:** `PATCH /api/employees/:id/manager` and `GET /api/employees/:id/reports`.

## Recruiting (Phase 4)

- **Add candidates three ways:** a manual form, **bulk resume upload** (drag/drop up to 20 PDF/DOCX/TXT files → parsed drafts → review → create), and the advanced JSON bulk import — all on the recruiter dashboard.
- **Resume parsing:** `POST /api/candidates/parse-resumes` extracts + parses files into drafts without writing to the DB or consuming plan seats; uses the local deterministic parser so it works on every plan.
- **Workflow integrity:** accepting an offer advances the candidate to the Offer stage; converting a candidate whose latest offer was **declined** is blocked; offers can't be created for rejected/hired candidates.
- **Interview correctness:** `interviewerId` and `jobId` are validated as tenant records; conflict detection compares UTC instants.
- **Job lifecycle:** deleting a job with candidates is blocked (`409 JOB_HAS_REFERENCES`) unless `?force=true`; a deleted job releases its plan slot.
- **Unified search:** `GET /api/search?q=` searches candidates/jobs/employees server-side across the whole tenant (replaces the old client-side 50-row filter).
- **Candidate profile:** `GET /api/candidates/:id` returns the candidate plus its full timeline (stage history, interviews, offers); the `/dashboard/candidate/[id]` page renders it.

## Session security

- The access token is held **in memory only** (never localStorage) and re-hydrated from the httpOnly refresh cookie on load (`AuthGuard` → `refreshSession()`), so an XSS payload cannot read it from persistent storage (TOS-013).

## Security (Phase 3)

- **Input validation:** every mutation route validates its body with a Zod schema (`src/validation/`); unknown keys are stripped, so clients cannot set system/computed fields (mass-assignment defense). Bad input returns `400` with field errors, never `500`.
- **CSRF/origin:** cookie-authenticated mutations require an allowlisted `Origin`/`Referer` when `CORS_ORIGINS` is set (`src/middlewares/verifyOrigin.js`). Pure Bearer requests (no cookie) are exempt.
- **Status state machines:** offer/reimbursement/leave transitions are enforced (`src/services/statusTransitions.js`); illegal moves return `409`.
- **Atomic plan limits:** seat/job/candidate caps use an atomic reserve-and-release counter (`company.usage`), closing the concurrency race; billing still displays live counts.
- **Rate limiting:** per-tenant limiters on AI endpoints (`RATE_LIMIT_AI_PER_USER`) and all writes (`RATE_LIMIT_WRITE_PER_USER`).
- **Email verification:** set `REQUIRE_EMAIL_VERIFICATION=1` to gate checkout, user creation, and export behind a verified email.
- **Platform console auth:** the master key is exchanged once at `POST /api/platform/login` for a short-lived token; the browser never stores the key.
- **Audit trail:** offer/reimbursement/leave status changes and payroll runs are recorded in the audit log.

## Operations

- **Plan limits:** numeric ceilings (users/jobs/candidates) are seeded per plan and enforced at the API (`403 PLAN_LIMIT_REACHED`); usage is shown on the Billing page.
- **Platform console:** set `PLATFORM_ADMIN_KEY` on the API, then open `/platform` on the frontend to list tenants, suspend/reactivate, and extend trials.
- **Data export:** Admins can download employees/candidates/payroll/leaves/attendance as CSV from Settings.
- **Scaling:** set `REDIS_URL` to share rate-limit counters across API instances; activity/audit logs auto-expire via TTL (`ACTIVITY_LOG_RETENTION_DAYS`, `AUDIT_LOG_RETENTION_DAYS`).
- **Load testing:** `k6 run loadtest/k6-smoke.js -e BASE_URL=... -e EMAIL=... -e PASSWORD=...` (staging only).
