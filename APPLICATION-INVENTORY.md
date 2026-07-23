# TalentOS — Phase 0: Application Discovery & Inventory

**Phase:** 0 — Discovery only. No testing, no fixes.
**Date:** 2026-07-23
**Build:** `main` @ `9f6ce3a`
**Exit criterion:** nothing remains undiscovered.

## Method

Every number here is **derived from the source by script**, not read and summarised by hand. Extractors live in the audit scratchpad and re-run deterministically:

| Extractor | Produces |
|---|---|
| `inv-api.js` | Mount table from `app.js` → every `router.<verb>` with prefix, roles, guards |
| `inv-fe.js` | Pages, layouts, components, libs, import graph |
| `inv-xref3.js` | Every string/template literal in the frontend matched against the route table |
| `inv-orphan.js` | BFS reachability from entry points (`server.js`, `app.js`, pages/layouts) |
| `inv-rest.js` | Models, roles, permissions, cron, services, env vars, navigation |

**Method note that matters.** My first two cross-reference passes were wrong, and I corrected them rather than shipping them:
- v1 assumed API calls come from `apiRequest`/`fetch` only. It missed local wrappers (`safeApi()` in `GlobalSearch`, `call()` in `/platform`) and reported `/api/search` as unused. **Wrong.**
- v2 stripped trailing `${...}` unconditionally, turning `/company/export/${entity}` into `/company/export` and reporting 3 phantom "calls to nonexistent routes." **Wrong.**
- v3 abandons helper-name guessing entirely: it extracts *every* string and template literal in the frontend and tests each against the compiled route table. That is the only method that satisfies "nothing remains undiscovered."

Known residual limitation, stated rather than hidden: fully dynamic paths (`fetch(\`${API_URL}${path}\`)` in `lib/api.js` and `/platform/page.js`) cannot be resolved statically. Their concrete values *are* captured, because the literals passed to those wrappers are themselves scanned.

---

## 1. Headline counts

| Dimension | Count |
|---|---:|
| Frontend pages (routes) | **24** (23 static + 1 dynamic) |
| Next.js API routes (BFF) | 1 |
| Layouts | 7 · Error/404 boundaries | 2 |
| React components | 13 · lib modules | 3 |
| **Backend API endpoints** | **168** |
| Route modules | 34 (all mounted) · mount points | 36 |
| Mongoose models | 45 |
| Backend services | 31 |
| Backend source files | 172 |
| Roles | 4 |
| Permissions defined | 7 (**4 enforced**) |
| Scheduled jobs | 1 cron → 2 tasks |
| External integrations | 8 |
| Orphaned files (frontend + backend) | **0** |
| Duplicate `method + path` routes | **0** |

> **Correction to the record:** my previous audit reported "137 endpoints." That came from a naive grep and undercounted by **31**. The true figure is **168**.

---

## 2. Route & page inventory

| Route | File | Reached via | Notes |
|---|---|---|---|
| `/` | `app/page.js` | direct | Marketing/landing; redirects authenticated users |
| `/login` | `app/login/page.js` | direct / redirect | Has MFA step-up branch |
| `/signup` | `app/signup/page.js` | direct | Posts to the Next BFF route |
| `/forgot-password` | `app/forgot-password/page.js` | link from login | |
| `/reset-password` | `app/reset-password/page.js` | emailed token link | |
| `/verify-email` | `app/verify-email/page.js` | emailed token link | |
| `/onboarding` | `app/onboarding/page.js` | post-signup redirect | Admin-only first-run |
| `/platform` | `app/platform/page.js` | **direct URL only** | Internal operator console; separate auth |
| `/dashboard` | `app/dashboard/page.js` | redirect target | Renders `null`; routes by role |
| `/dashboard/admin` | | sidebar | Admin home |
| `/dashboard/hr` | | sidebar | HR home (largest page, 9.0 kB) |
| `/dashboard/recruiter` | | sidebar | Recruiter home (9.2 kB) |
| `/dashboard/employee` | | sidebar | Employee self-service |
| `/dashboard/approvals` | | sidebar | |
| `/dashboard/billing` | | sidebar | |
| `/dashboard/documents` | | sidebar | |
| `/dashboard/notifications` | | sidebar | |
| `/dashboard/payroll` | | sidebar | Statutory payroll |
| `/dashboard/people` | | sidebar | Onboarding / offboarding |
| `/dashboard/reports` | | sidebar | |
| `/dashboard/security` | | sidebar | |
| `/dashboard/settings` | | sidebar | |
| `/dashboard/staffing` | | sidebar | Staffing / C2H |
| `/dashboard/candidate/[id]` | | **drill-down only** | No nav entry (by design) |

**Pages with no sidebar entry (10):** `/`, `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email`, `/onboarding`, `/dashboard`, `/platform`, `/dashboard/candidate/[id]`.
Nine are correct by design (public / auth-flow / redirect / drill-down). **`/platform` is the exception** — see F-04.

**Nav links pointing at a missing page: 0.**

---

## 3. API inventory

**168 endpoints across 35 mount groups.** Full table with roles, guards and consumer status: **[Appendix A](#appendix-a--full-endpoint-table)**.

| Consumer | Count |
|---|---:|
| ✅ Called by the product UI | 122 |
| ➖ External or infra (SCIM, public API, payment webhooks, probes, banner) | 13 |
| ❌ **No consumer at all** | **33** |

Largest modules: `/api/staffing` (19), `/api/auth` (12), `/api/billing` (8), `/api/company` (8), `/api/employees` (7), `/api/payroll/statutory` (7).

---

## 4. Data model inventory (45)

All 45 models are required by at least one other module — **no orphan models**.

`ActivityLog, ApiKey, AppraisalCycle, ApprovalChain, ApprovalRequest, Attendance, AuditLog, AuthToken, Bonus, Candidate, Client, ClientInvoice, Company, Document, Employee, Holiday, Interview, Invoice, InvoiceCounter, Job, Leave, LeaveBalance, Notification, OKR, OfferLetter, OnboardingTask, Payroll, PayrollComponent, PayrollPolicy, Payslip, PipelineEntry, Placement, PolicyConfig, Rating, RefreshToken, Reimbursement, SalaryRevision, Shift, Submission, Subscription, SubscriptionPlan, Timesheet, User, Vendor, WebhookEndpoint`

Two models are written and wired to endpoints but have **no UI surface whatsoever**: **`Vendor`** and **`Submission`** (see F-01).

---

## 5. Roles & permissions

**Roles (4)** — `User.role` enum: `Admin`, `HR`, `Recruiter`, `Employee`.

Home route per role: Admin → `/dashboard/admin`, HR → `/dashboard/hr`, Recruiter → `/dashboard/recruiter`, Employee → `/dashboard/employee`.

**Permission matrix** (`services/permissions.js`):

| Permission | Roles | Enforced? |
|---|---|---|
| `billing.manage` | Admin | ✅ |
| `company.settings` | Admin | ✅ |
| `audit.read` | Admin | ✅ |
| `integrations.configure` | Admin | ✅ |
| `company.users` | Admin | ❌ **never referenced** |
| `hr.advanced` | Admin, HR | ❌ **never referenced** |
| `recruiting.full` | Admin, HR, Recruiter | ❌ **never referenced** |

Authorisation is therefore **overwhelmingly role-based** (`requireRoles`), with `requirePermission` used at only 4 call sites. See F-02.

---

## 6. Navigation inventory

| Role | Nav groups | Nav items |
|---|---:|---:|
| Admin | 8 | 34 |
| HR | — | 23 |
| Recruiter | — | 8 |
| Employee | — | 9 |

Admin groups: Organization · Recruitment · HR Operations · Payroll · Performance · Analytics · Billing & Subscription · Settings.

**Known defect carried from the previous audit (QA-004):** 8 Admin nav labels resolve to only 3 distinct destinations — `#performance` ×3 ("OKRs", "Appraisals", "Ratings / Reviews"), `#analytics` ×3 ("HR Analytics", "Recruitment Analytics", "Payroll Analytics"), `/dashboard/security` ×2 ("Security & 2FA", "API & Webhooks"). Still open as a product decision.

---

## 7. Workflows

Primary business workflows implemented end-to-end in the backend:

1. **Tenant onboarding** — signup → company + admin → onboarding checklist → workspace ready
2. **Recruiting** — job → candidate → pipeline stage → interview → offer → accept → **convert to employee**
3. **Employee lifecycle** — hire → onboarding tasks → org chart → offboarding/exit → seat reclaim
4. **Leave** — request → (optional approval chain) → balance settlement
5. **Attendance** — mark → bulk mark → regularisation
6. **Payroll (basic)** — run → payslip
7. **Payroll (India statutory)** — policy → salary structure → run → payslip PDF → PF/ESI/PT/TDS registers
8. **Reimbursement** — submit → approve → pay
9. **Staffing / C2H** — client → placement (margin) → timesheet → **client invoice**
10. **Approvals** — configurable multi-step chain (opt-in per tenant)
11. **Billing** — plan → checkout (Stripe/Razorpay) → webhook → subscription state
12. **Security** — MFA enrol/step-up, API keys, outbound webhooks, SCIM provisioning
13. **Compliance** — data-subject export / erasure; audit + activity logs

**Workflows with a broken UI chain** (backend complete, no way to complete the flow in-app): #4 leave *approval*, #9 staffing *submission → timesheet approval → invoice generation*, #13 data-subject requests. See F-01.

---

## 8. Background jobs & scheduled tasks

**One scheduler**, in `src/server.js`:

```
cron.schedule(process.env.CRON_DAILY || "0 2 * * *", runDailyJobs)   // gated by DISABLE_CRON !== "1"
```

`runDailyJobs` (`services/scheduledJobs.js`) performs **two tasks**:

| Task | Behaviour |
|---|---|
| `sendTrialReminders({ withinDays: 5 })` | Notifies tenants whose trial expires within 5 days |
| `accrueMonthlyLeave({ perMonth: 1.5, cap: 24 })` | Iterates **every active company sequentially** and accrues monthly leave |

Observations for later phases (not tested here): the accrual loop is sequential and unbounded — one slow tenant delays all others, and there is no per-tenant failure isolation, no locking against concurrent runs on multiple instances beyond the `DISABLE_CRON` flag, and no run-history record.

---

## 9. Integrations

| Integration | Library | Purpose |
|---|---|---|
| Stripe | `stripe` | Subscriptions + webhook |
| Razorpay | `razorpay` | Subscriptions + webhook |
| OpenAI | `openai` | JD generation, candidate scoring, interview questions, resume matching |
| Twilio | `twilio` | WhatsApp business messaging |
| SMTP | `nodemailer` | Transactional email |
| Redis | `ioredis` + `rate-limit-redis` | Distributed rate-limit store (optional) |
| Sentry | `@sentry/node` | Error monitoring |
| SCIM 2.0 | native | IdP user provisioning |

Document/file handling: `multer`, `pdf-parse`, `mammoth` (DOCX), `pdfkit` (PDF generation), `qrcode` (MFA), `otplib` (TOTP).

**53 environment variables** are referenced across the backend (full list in `inv-rest.json`), spanning DB, JWT, CORS, SMTP, Stripe (8), Razorpay (6), Twilio (3), Redis, Sentry, rate limits (4), cron, and feature flags.

---

## 10. Phase 0 findings

### F-01 · 33 endpoints (20% of the API) have no user interface — **HIGH**
Backend capability exists, is role-guarded, and in most cases is covered by backend tests — but **no screen in the product can reach it**. Grouped by capability:

| Capability | n | Endpoints with no UI |
|---|---:|---|
| **Staffing / C2H** | 9 | `PUT /staffing/clients/:id` · `GET,POST /staffing/vendors` · `GET,POST /staffing/submissions` · `PUT /staffing/submissions/:id/status` · `PUT /staffing/timesheets/:id/status` · `POST /staffing/invoices/from-timesheet/:timesheetId` · `PUT /staffing/invoices/:id/status` |
| **Payroll** | 5 | `POST /payroll-advanced/{components,bonus,salary-revision}` · `GET /payroll-advanced/salary-revision/:employeeId` · `PUT /payroll/:id/paid` |
| **HR operations** | 3 | `PUT /leaves/:id/status` · `POST /attendance/bulk` · `GET /attendance/:employeeId` |
| **Compliance** | 2 | `GET /company/data-subject/:userId/export` · `POST …/erase` |
| **Recruiting** | 2 | `PUT /jobs/:id` · `DELETE /jobs/:id` |
| **Employee / org chart** | 2 | `PATCH /employees/:id/manager` · `GET /employees/:id/reports` |
| **Other** | 10 | `POST /ai/resume-parse` · `GET /approvals` · `POST /auth/resend-verification` · `GET /billing/plans` · `GET /notifications/unread-count` · `GET /pipeline/:candidateId/logs` · `GET /platform/tenants/:id` · `POST /company/users/:userId/reset-password` · `POST /performance/ratings` · `GET /reports/offers` |

The three most commercially serious:
- **Leave approval has no UI.** Employees can request leave; nobody can approve or reject it in the product.
- **Job edit and delete have no UI.** A job posting, once created, cannot be corrected or removed.
- **The staffing revenue chain breaks after timesheet entry.** Submissions, timesheet approval and invoice generation — the money path — are API-only. The `Vendor` and `Submission` models have no UI at all.

Also notable: **GDPR/DPDP data-subject export and erasure is API-only**, despite being a compliance commitment.

### F-02 · 3 of 7 permissions are defined but never enforced — **MEDIUM**
`company.users`, `hr.advanced` and `recruiting.full` exist in `ROLE_MATRIX` but no route references them. They read as intended authorisation that was never wired, which is misleading to anyone auditing the security model. Either enforce them or delete them.

### F-03 · `/dashboard` is a render-`null` client-side redirect — **LOW**
It returns `null` and redirects in `useEffect`, so users see a blank frame before routing. A server-side redirect would remove the flash.

### F-04 · `/platform` operator console is reachable by URL guess and absent from all navigation — **MEDIUM (to verify in a later phase)**
It uses a separate token flow (`POST /api/platform/login` + `PLATFORM_ADMIN_KEY`), so this is *probably* correct by design. Phase 0 records its existence and unlinked status; **whether it is properly protected is a Phase-2 authorization question, not a discovery claim.**

### F-05 · Zero dead code — **PASS**
BFS reachability from entry points: **172/172** backend files and **50/50** frontend files reachable. No orphaned components, libs, services or models. No duplicate `method + path` routes. This is a genuinely clean result.

> An earlier draft of this inventory flagged `services/invoicePdf.js` as an orphan. That was a false positive — it is required as `./invoicePdf` (relative), which the first detector's regex missed. Retracted.

---

## 11. Phase 0 exit statement

Discovery is complete against the stated criterion, with the scope of that claim made explicit:

- **Enumerated:** 24 pages, 168 endpoints, 13 components, 3 libs, 45 models, 31 services, 4 roles, 7 permissions, 74 nav entries, 1 cron with 2 tasks, 8 integrations, 53 env vars, 172 backend + 50 frontend files.
- **Cross-referenced:** every frontend literal against every route; every file for reachability from entry points.
- **Not claimed:** that any of it *works*. Phase 0 asserts existence and wiring only. Correctness, authorization enforcement, data integrity and behaviour are Phase 1+.

**Carry into later phases:** F-01 (33 unreachable endpoints — the largest item), F-02 (unenforced permissions), F-04 (`/platform` exposure — verify), and the still-open QA-004 navigation duplication.

---

## Appendix A — Full endpoint table

Total endpoints: **168** · with a UI consumer: **122** · external/infra consumers: **13** · **no consumer at all: 33**

### `(app-level)` — 5 endpoints  <sub>(app.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/` | — | — | ➖ API banner (root-literal match is a matcher artifact, not a UI call) |
| POST | `/api/billing/webhooks/razorpay` | — | — | ➖ payment provider callback |
| POST | `/api/billing/webhooks/stripe` | — | — | ➖ payment provider callback |
| GET | `/health` | — | — | ➖ probes |
| GET | `/ready` | — | — | ➖ probes |

### `/api/ai` — 6 endpoints  <sub>(aiRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| POST | `/api/ai/candidate-score/:id` | Admin, HR, Recruiter | — | ✅ UI |
| POST | `/api/ai/interview-questions` | Admin, HR, Recruiter | — | ✅ UI |
| POST | `/api/ai/jd-generate` | Admin, HR, Recruiter | — | ✅ UI |
| POST | `/api/ai/resume-match-job` | Admin, HR, Recruiter | — | ✅ UI |
| POST | `/api/ai/resume-parse` | Admin, HR, Recruiter | — | ❌ **none** |
| POST | `/api/ai/resume-parse-file` | Admin, HR, Recruiter | — | ✅ UI |

### `/api/analytics` — 1 endpoint  <sub>(analyticsRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/analytics/dashboard` | Admin, HR, Recruiter | — | ✅ UI |

### `/api/approvals` — 5 endpoints  <sub>(approvalRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/approvals` | Admin, HR, Recruiter | — | ❌ **none** |
| POST | `/api/approvals/:id/act` | Admin, HR, Recruiter | validate | ✅ UI |
| GET | `/api/approvals/chains` | Admin, HR | — | ✅ UI |
| PUT | `/api/approvals/chains/:entityType` | Admin | validate | ✅ UI |
| GET | `/api/approvals/pending` | Admin, HR, Recruiter | — | ✅ UI |

### `/api/attendance` — 3 endpoints  <sub>(attendanceRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| POST | `/api/attendance` | Admin, HR | validate | ✅ UI |
| GET | `/api/attendance/:employeeId` | — | — | ❌ **none** |
| POST | `/api/attendance/bulk` | Admin, HR | validate | ❌ **none** |

### `/api/audit` — 2 endpoints  <sub>(auditRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/audit/activity` | Admin | — | ✅ UI |
| GET | `/api/audit/logs` | Admin | — | ✅ UI |

### `/api/auth` — 12 endpoints  <sub>(authRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| POST | `/api/auth/forgot-password` | — | authIpLimiter | ✅ UI |
| POST | `/api/auth/login` | — | authIpLimiter | ✅ UI |
| POST | `/api/auth/logout` | — | — | ✅ UI |
| POST | `/api/auth/mfa/disable` | — | sensitiveOpLimiter | ✅ UI |
| POST | `/api/auth/mfa/enable` | — | sensitiveOpLimiter | ✅ UI |
| POST | `/api/auth/mfa/setup` | — | sensitiveOpLimiter | ✅ UI |
| POST | `/api/auth/mfa/verify` | — | authIpLimiter | ✅ UI |
| POST | `/api/auth/refresh` | — | authIpLimiter | ✅ UI |
| POST | `/api/auth/register-company-admin` | — | authIpLimiter | ✅ UI |
| POST | `/api/auth/resend-verification` | — | authIpLimiter | ❌ **none** |
| POST | `/api/auth/reset-password` | — | authIpLimiter | ✅ UI |
| POST | `/api/auth/verify-email` | — | authIpLimiter | ✅ UI |

### `/api/billing` — 8 endpoints  <sub>(billingRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| POST | `/api/billing/checkout/razorpay` | Admin | verifiedEmail, sensitiveOpLimiter | ✅ UI |
| POST | `/api/billing/checkout/stripe` | Admin | verifiedEmail, sensitiveOpLimiter | ✅ UI |
| GET | `/api/billing/invoices` | Admin | — | ✅ UI |
| GET | `/api/billing/invoices/:id/pdf` | Admin | — | ✅ UI |
| GET | `/api/billing/plans` | — | — | ❌ **none** |
| POST | `/api/billing/portal/stripe` | Admin | sensitiveOpLimiter | ✅ UI |
| GET | `/api/billing/state` | Admin | — | ✅ UI |
| GET | `/api/billing/usage` | Admin | — | ✅ UI |

### `/api/candidates` — 5 endpoints  <sub>(candidateRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/candidates` | — | — | ✅ UI |
| POST | `/api/candidates` | Admin, HR, Recruiter | planLimit, validate | ✅ UI |
| GET | `/api/candidates/:id` | Admin, HR, Recruiter | — | ✅ UI |
| POST | `/api/candidates/bulk-upload` | Admin, HR, Recruiter | planLimit, validate | ✅ UI |
| POST | `/api/candidates/parse-resumes` | Admin, HR, Recruiter | aiLimiter | ✅ UI |

### `/api/company` — 8 endpoints  <sub>(companyRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| POST | `/api/company/data-subject/:userId/erase` | Admin | sensitiveOpLimiter | ❌ **none** |
| GET | `/api/company/data-subject/:userId/export` | Admin | sensitiveOpLimiter | ❌ **none** |
| GET | `/api/company/export/:entity` | Admin | verifiedEmail, sensitiveOpLimiter | ✅ UI |
| POST | `/api/company/onboarding/complete` | Admin | — | ✅ UI |
| GET | `/api/company/profile` | — | — | ✅ UI |
| PATCH | `/api/company/profile` | Admin | validate | ✅ UI |
| POST | `/api/company/users` | Admin | verifiedEmail, planLimit, validate | ✅ UI |
| POST | `/api/company/users/:userId/reset-password` | Admin | validate | ❌ **none** |

### `/api/developer` — 6 endpoints  <sub>(developerRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/developer/keys` | Admin | — | ✅ UI |
| POST | `/api/developer/keys` | Admin | validate | ✅ UI |
| DELETE | `/api/developer/keys/:id` | Admin | — | ✅ UI |
| GET | `/api/developer/webhooks` | Admin | — | ✅ UI |
| POST | `/api/developer/webhooks` | Admin | validate | ✅ UI |
| DELETE | `/api/developer/webhooks/:id` | Admin | — | ✅ UI |

### `/api/documents` — 4 endpoints  <sub>(documentRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/documents` | — | — | ✅ UI |
| POST | `/api/documents` | Admin, HR | sensitiveOpLimiter, upload | ✅ UI |
| DELETE | `/api/documents/:id` | Admin, HR | — | ✅ UI |
| GET | `/api/documents/:id/download` | — | — | ✅ UI |

### `/api/employees` — 7 endpoints  <sub>(employeeRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/employees` | — | — | ✅ UI |
| POST | `/api/employees` | Admin, HR | planLimit, validate | ✅ UI |
| PATCH | `/api/employees/:id/manager` | Admin, HR | validate | ❌ **none** |
| POST | `/api/employees/:id/offboard` | Admin, HR | validate | ✅ UI |
| GET | `/api/employees/:id/reports` | — | — | ❌ **none** |
| POST | `/api/employees/bulk` | Admin, HR | planLimit, validate | ✅ UI |
| POST | `/api/employees/convert` | Admin, HR | planLimit, validate | ✅ UI |

### `/api/holidays` — 3 endpoints  <sub>(holidayRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/holidays` | — | — | ✅ UI |
| POST | `/api/holidays` | Admin, HR | validate | ✅ UI |
| DELETE | `/api/holidays/:id` | Admin, HR | — | ✅ UI |

### `/api/integrations` — 4 endpoints  <sub>(integrationsRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| POST | `/api/integrations/email/test` | Admin | sensitiveOpLimiter | ✅ UI |
| GET | `/api/integrations/settings` | Admin | — | ✅ UI |
| PATCH | `/api/integrations/settings` | Admin | validate | ✅ UI |
| POST | `/api/integrations/whatsapp/test` | Admin | sensitiveOpLimiter, requireFeature | ✅ UI |

### `/api/interviews` — 3 endpoints  <sub>(interviewRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/interviews` | — | — | ✅ UI |
| POST | `/api/interviews` | Admin, HR, Recruiter | validate | ✅ UI |
| PUT | `/api/interviews/:id/status` | Admin, HR, Recruiter | validate | ✅ UI |

### `/api/jobs` — 4 endpoints  <sub>(jobRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/jobs` | Admin, HR, Recruiter | — | ✅ UI |
| POST | `/api/jobs` | Admin, HR, Recruiter | planLimit, validate | ✅ UI |
| DELETE | `/api/jobs/:id` | Admin, HR | — | ❌ **none** |
| PUT | `/api/jobs/:id` | Admin, HR, Recruiter | validate | ❌ **none** |

### `/api/leaves` — 3 endpoints  <sub>(leaveRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/leaves` | — | — | ✅ UI |
| POST | `/api/leaves` | Employee, Admin, HR | validate | ✅ UI |
| PUT | `/api/leaves/:id/status` | Admin, HR | validate | ❌ **none** |

### `/api/notifications` — 4 endpoints  <sub>(notificationRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/notifications` | — | — | ✅ UI |
| POST | `/api/notifications/:id/read` | — | — | ✅ UI |
| POST | `/api/notifications/read-all` | — | — | ✅ UI |
| GET | `/api/notifications/unread-count` | — | — | ❌ **none** |

### `/api/offers` — 4 endpoints  <sub>(offerRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/offers` | — | — | ✅ UI |
| POST | `/api/offers` | Admin, HR | validate | ✅ UI |
| GET | `/api/offers/:id/pdf` | Admin, HR, Recruiter | — | ✅ UI |
| PUT | `/api/offers/:id/status` | Admin, HR | validate | ✅ UI |

### `/api/onboarding` — 3 endpoints  <sub>(onboardingRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/onboarding/tasks` | — | — | ✅ UI |
| POST | `/api/onboarding/tasks` | Admin, HR | validate | ✅ UI |
| PUT | `/api/onboarding/tasks/:id/status` | Admin, HR | validate | ✅ UI |

### `/api/payroll` — 3 endpoints  <sub>(payrollRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/payroll` | — | — | ✅ UI |
| POST | `/api/payroll` | Admin, HR | validate | ✅ UI |
| PUT | `/api/payroll/:id/paid` | Admin, HR | — | ❌ **none** |

### `/api/payroll-advanced` — 4 endpoints  <sub>(payrollAdvancedRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| POST | `/api/payroll-advanced/bonus` | Admin, HR | — | ❌ **none** |
| POST | `/api/payroll-advanced/components` | Admin, HR | — | ❌ **none** |
| POST | `/api/payroll-advanced/salary-revision` | Admin, HR | — | ❌ **none** |
| GET | `/api/payroll-advanced/salary-revision/:employeeId` | Admin, HR | — | ❌ **none** |

### `/api/payroll/statutory` — 7 endpoints  <sub>(statutoryPayrollRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/payroll/statutory/payslips` | Admin, HR | — | ✅ UI |
| POST | `/api/payroll/statutory/payslips/:id/finalize` | Admin, HR | — | ✅ UI |
| GET | `/api/payroll/statutory/payslips/:id/pdf` | Admin, HR | — | ✅ UI |
| GET | `/api/payroll/statutory/policy` | Admin, HR | — | ✅ UI |
| PUT | `/api/payroll/statutory/policy` | Admin | validate | ✅ UI |
| GET | `/api/payroll/statutory/registers/:type` | Admin, HR | — | ✅ UI |
| POST | `/api/payroll/statutory/run` | Admin, HR | validate | ✅ UI |

### `/api/performance` — 6 endpoints  <sub>(performanceRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/performance/cycles` | — | — | ✅ UI |
| POST | `/api/performance/cycles` | Admin, HR | validate | ✅ UI |
| GET | `/api/performance/okrs` | — | — | ✅ UI |
| POST | `/api/performance/okrs` | Admin, HR | validate | ✅ UI |
| POST | `/api/performance/ratings` | Admin, HR | validate | ❌ **none** |
| GET | `/api/performance/ratings/:cycleId` | — | — | ✅ UI |

### `/api/pipeline` — 3 endpoints  <sub>(pipelineRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/pipeline` | — | — | ✅ UI |
| GET | `/api/pipeline/:candidateId/logs` | — | — | ❌ **none** |
| POST | `/api/pipeline/move` | Admin, HR, Recruiter | validate | ✅ UI |

### `/api/platform` — 5 endpoints  <sub>(platformRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| POST | `/api/platform/login` | — | authIpLimiter | ✅ UI |
| GET | `/api/platform/tenants` | — | — | ✅ UI |
| GET | `/api/platform/tenants/:id` | — | — | ❌ **none** |
| POST | `/api/platform/tenants/:id/active` | — | — | ✅ UI |
| POST | `/api/platform/tenants/:id/extend-trial` | — | — | ✅ UI |

### `/api/policies` — 2 endpoints  <sub>(policyRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/policies` | Admin, HR | — | ✅ UI |
| PUT | `/api/policies` | Admin, HR | — | ✅ UI |

### `/api/reimbursements` — 3 endpoints  <sub>(reimbursementRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/reimbursements` | — | — | ✅ UI |
| POST | `/api/reimbursements` | Employee, Admin, HR | validate | ✅ UI |
| PUT | `/api/reimbursements/:id/status` | Admin, HR | validate | ✅ UI |

### `/api/reports` — 5 endpoints  <sub>(reportsRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/reports/attrition` | Admin, HR, Recruiter | — | ✅ UI |
| GET | `/api/reports/headcount` | Admin, HR, Recruiter | — | ✅ UI |
| GET | `/api/reports/metrics` | Admin, HR, Recruiter | — | ✅ UI |
| GET | `/api/reports/offers` | Admin, HR, Recruiter | — | ❌ **none** |
| GET | `/api/reports/recruitment-funnel` | Admin, HR, Recruiter | — | ✅ UI |

### `/api/search` — 1 endpoint  <sub>(searchRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/search` | Admin, HR, Recruiter | — | ✅ UI |

### `/api/shifts` — 2 endpoints  <sub>(shiftRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/shifts` | — | — | ✅ UI |
| POST | `/api/shifts` | Admin, HR | validate | ✅ UI |

### `/api/staffing` — 19 endpoints  <sub>(staffingRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/staffing/bench` | — | — | ✅ UI |
| GET | `/api/staffing/clients` | — | — | ✅ UI |
| POST | `/api/staffing/clients` | — | validate | ✅ UI |
| PUT | `/api/staffing/clients/:id` | — | validate | ❌ **none** |
| GET | `/api/staffing/invoices` | — | — | ✅ UI |
| PUT | `/api/staffing/invoices/:id/status` | — | validate | ❌ **none** |
| POST | `/api/staffing/invoices/from-timesheet/:timesheetId` | — | — | ❌ **none** |
| GET | `/api/staffing/margin` | — | — | ✅ UI |
| GET | `/api/staffing/placements` | — | — | ✅ UI |
| POST | `/api/staffing/placements` | — | validate | ✅ UI |
| PATCH | `/api/staffing/placements/:id/status` | — | validate | ✅ UI |
| GET | `/api/staffing/submissions` | — | — | ❌ **none** |
| POST | `/api/staffing/submissions` | — | validate | ❌ **none** |
| PUT | `/api/staffing/submissions/:id/status` | — | validate | ❌ **none** |
| GET | `/api/staffing/timesheets` | — | — | ✅ UI |
| POST | `/api/staffing/timesheets` | — | validate | ✅ UI |
| PUT | `/api/staffing/timesheets/:id/status` | — | validate | ❌ **none** |
| GET | `/api/staffing/vendors` | — | — | ❌ **none** |
| POST | `/api/staffing/vendors` | — | validate | ❌ **none** |

### `/api/v1` — 2 endpoints  <sub>(publicApiRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/api/v1/candidates` | — | — | ➖ public API (API-key clients) |
| GET | `/api/v1/employees` | — | — | ➖ public API (API-key clients) |

### `/scim/v2` — 6 endpoints  <sub>(scimRoutes.js)</sub>

| Method | Path | Roles | Guards | UI consumer |
|---|---|---|---|---|
| GET | `/scim/v2/Users` | — | — | ➖ IdP provisioning (SCIM) |
| POST | `/scim/v2/Users` | — | — | ➖ IdP provisioning (SCIM) |
| DELETE | `/scim/v2/Users/:id` | — | — | ➖ IdP provisioning (SCIM) |
| GET | `/scim/v2/Users/:id` | — | — | ➖ IdP provisioning (SCIM) |
| PATCH | `/scim/v2/Users/:id` | — | — | ➖ IdP provisioning (SCIM) |
| PUT | `/scim/v2/Users/:id` | — | — | ➖ IdP provisioning (SCIM) |

