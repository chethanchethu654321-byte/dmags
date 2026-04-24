# TalentOS — Product & Developer Handbook

---

## PART 1 — PRODUCT HANDBOOK

*(Plain language for users, buyers, and evaluators.)*

### Product overview

**TalentOS** is a web-based **HR and recruiting workspace** for organizations. Each company gets its own isolated **workspace** (tenant) with its own people, jobs, candidates, payroll records, and settings.

**Who it is for:** Small and mid-sized teams that want one place to post roles, track applicants through a hiring pipeline, onboard hires into employee records, and run day-to-day HR tasks (attendance, leave, shifts, reimbursements, policies, performance basics, and simple payroll).

**Problem it solves:** Hiring and employee operations are often scattered across spreadsheets and separate tools. TalentOS brings **recruiting** and **core HR** into one product with **role-based access** so admins, HR, recruiters, and employees each see what they are allowed to see.

---

### All features (what the product does)

- **Company signup and login:** Create a new company workspace with an admin user, or sign in with email and password. If the same email exists in more than one company, the user can pick the workspace using a **workspace slug** (or company id).
- **Onboarding checklist:** Mark onboarding complete when the company is ready (stored as a timestamp on the company).
- **User management:** Admins can add more users to the workspace with a chosen role.
- **Company profile:** View and update workspace details; billing-related fields are only fully visible to admins.
- **Subscription and billing:** Browse paid plans, see billing state, pay via **Stripe** (checkout and customer portal) or **Razorpay** (subscription link), and view or download **invoices** (PDF when generated).
- **Trial and payment states:** New workspaces start on a **trial**; the product can restrict usage when the trial ends without a subscription, when payment is past due, or when a subscription is canceled (with clear messages directing people to billing).
- **Plans and feature gates:** Paid tiers unlock or lock groups of capabilities (for example AI-style helpers, advanced payroll tools, performance module, analytics, WhatsApp test messaging).
- **Jobs:** Create and maintain job postings (title, description, department, status, optional assignee). Listing jobs is limited to hiring roles.
- **Candidates:** Add candidates to jobs, detect duplicates, optional **bulk upload**, and a simple automatic **fit score** based on skills and experience (not a human recruiter).
- **Hiring pipeline (Kanban):** Move candidates through stages (Applied → Screening → Interview → Offer → Hired / Rejected) with rules for valid moves and a history of moves. Boards can be filtered by job and paginated per stage.
- **Interviews:** Schedule interviews with conflict checks for the interviewer and candidate; list and update status; optional stored AI-style question suggestions.
- **Offers:** Create offer letters for candidates and track status (draft through accepted/declined).
- **Hire / convert to employee:** Turn a hired candidate into an **employee** record and optionally create an **employee login** (with a strong password policy when a password is chosen or auto-generated).
- **Employees directory:** List employees (everyone sees at least themselves when they have an employee record; HR/admin see the wider list).
- **Attendance:** HR/admin can mark attendance; employees can **view only their own** attendance history.
- **Leave:** Employees (and others allowed) can apply for leave; HR/admin approve or reject with **leave balance** updates when approved.
- **Shifts:** HR/admin assign shifts; employees and HR see relevant shift lists (recruiters do not).
- **Holidays:** Maintain a company holiday calendar (list is paginated; all authenticated roles in the tenant can list holidays).
- **Policies:** Configure leave, attendance, and reimbursement policy numbers (defaults provided if none saved).
- **Payroll (basic):** Run payroll for a month per employee, incorporate variable components and bonuses where configured, mark runs as paid, and list payroll (HR/admin only for listing).
- **Payroll (advanced):** Variable components, one-off bonuses, salary revisions, and history (gated by plan).
- **Reimbursements:** Submit expenses; employees only see and create **their own**; HR/admin approve or reject.
- **Performance:** OKRs, appraisal cycles, and ratings (gated by plan; employees see their own OKRs/ratings where applicable; recruiters blocked from most of this).
- **Analytics dashboard:** Summary charts for pipeline, payroll totals, attendance, leave, reimbursements, and headcount; optional **date range** filter when both start and end dates are supplied.
- **AI-style helpers (plan-gated):** Resume text parsing (extract name, email, phone, keywords), candidate scoring against a job description, interview question ideas, job description drafting — implemented as **deterministic rules**, not a live large language model API.
- **Integrations:** Configure notification preferences and integration-related settings; send **test email** and **test WhatsApp** (WhatsApp tests require the messaging feature on the plan and Twilio configuration).
- **Audit and activity:** Admins can review structured **audit events** (important actions) and **API activity** logs for mutating requests (where the request carried a valid token).

---

### How to use the product (step-by-step by area)

**1. Create a workspace (company admin)**  
1) Open the **Sign up** page.  
2) Enter company name, your name, work email, and password.  
3) Submit. If the deployment uses a **signup secret**, your administrator must configure the app so the signup request includes that secret (the reference app does this via a server-side proxy).  
4) You receive a **token** and land in the product as **Admin** with a **14-day trial** (unless your deployment changed trial logic).

**2. Sign in**  
1) Open **Login**.  
2) Enter email and password.  
3) If prompted for a **workspace slug**, enter the slug you were given (for example after signup or from an admin).  
4) Use the dashboard links for your role (Admin, HR, Recruiter, Employee).

**3. Finish onboarding**  
1) As Admin, open **Onboarding** from the shell.  
2) Complete the steps your organization cares about (the backend mainly records **onboarding completed** when you confirm).

**4. Add teammates**  
1) As Admin, go to **Admin** (or settings area that calls “create user”).  
2) Enter name, email, password, and role (Admin, HR, Recruiter, Employee).  
3) Share credentials securely with the new user.

**5. Jobs and candidates**  
1) As Admin/HR/Recruiter, create **jobs** under the recruiter dashboard.  
2) Add **candidates** to a job (or use bulk upload where supported).  
3) Open the **pipeline** board, move cards between allowed stages, and open **history** for a candidate if you need the audit of moves.

**6. Interviews and offers**  
1) Schedule interviews from the recruiter flow; avoid double-booking the same interviewer or candidate for overlapping times.  
2) Create **offer letters** when you are ready; update status as the candidate responds.

**7. Hiring into HR**  
1) When a candidate reaches the right stage in your process, use **convert to employee** from the HR area.  
2) Provide employee code, join date, and salary details as required.  
3) If no password is supplied, the system can generate one — communicate it securely to the new employee.

**8. Day-to-day HR**  
1) **Attendance:** HR/admin records daily status; employees open their own attendance timeline.  
2) **Leave:** Employees submit requests; HR/admin approves or rejects.  
3) **Shifts:** HR assigns; employees view their schedule.  
4) **Holidays:** HR maintains the calendar.  
5) **Policies:** HR sets numeric policies (leave allowances, attendance rules, reimbursement caps).

**9. Payroll and reimbursements**  
1) HR runs **payroll** per employee per month, then marks paid when finance confirms.  
2) Employees submit **reimbursements**; HR/admin changes status.

**10. Performance**  
1) HR defines **cycles** and **OKRs** where your plan allows.  
2) During an active cycle, reviewers submit **ratings**; employees can view their own ratings for a cycle.

**11. Analytics**  
1) Open **Analytics** (roles: Admin, HR, Recruiter).  
2) Optionally set a **from** and **to** date in ISO form on the query if your UI exposes it, so charts respect a time window.

**12. Billing**  
1) As Admin, open **Billing**.  
2) Compare plans, start **Stripe checkout** or **Razorpay** subscription depending on what your company enabled.  
3) Use **Stripe customer portal** to update cards where Stripe is used.  
4) Download invoice PDFs from the invoice list when available.

**13. Integrations**  
1) As Admin, open **Settings** / integrations.  
2) Toggle digest and alert preferences; run **test email** or **test WhatsApp** if your plan and SMTP/Twilio are configured.

---

### Pricing and plans

Plans are **defined in the product database** and seeded with default values (USD list prices shown below are **defaults in code**; your deployer can change Stripe/Razorpay price IDs independently).

| Plan (slug) | Public catalog | Typical monthly list price (default seed) | What it is meant to include |
|-------------|------------------|---------------------------------------------|-----------------------------|
| **trial** | No (internal) | $0 | Full feature flags for evaluation for **14 days** from signup (and backfill logic can set trial end dates on older records). |
| **starter** | Yes | **$49** | Core HR and recruiting; **no** AI routes, **no** advanced payroll routes, **no** WhatsApp integration tests (messaging feature off). Analytics and performance modules remain on per seed defaults. |
| **growth** | Yes | **$149** | AI-style endpoints, analytics, advanced payroll, performance, messaging integration feature. |
| **enterprise** | Yes | **$399** | Same feature flags as Growth in the current seed (positioned as “everything in Growth” in copy); messaging also on. |
| **suspended** | No | $0 | Applied when a subscription is canceled: **analytics on**, other premium feature flags **off** in seed data. |

**Important limits (as implemented today):**

- **Feature limits** are boolean flags on the company (`planFeatures`), not per-seat counts: the codebase does **not** enforce maximum users, jobs, or candidates by number.
- **Pipeline board:** Each stage returns up to **200** candidates per request by default, with pagination via `pagePerStage` and `limitPerStage`.
- **Lists:** Many list APIs use **page** and **limit** with a typical ceiling of **100** items per page (some use **20** as default).
- **Paid checkout:** Stripe checkout requires the matching **`STRIPE_PRICE_*`** env configuration; Razorpay requires **`RAZORPAY_PLAN_*`**. Without those, checkout responds with an error explaining configuration is incomplete.

---

### FAQs (user and investor oriented)

1. **What is TalentOS in one sentence?**  
   A multi-tenant web app that combines applicant tracking and core HR operations for one company workspace at a time.

2. **Is my data mixed with other companies?**  
   No. Records are scoped by **company** on the server; users only ever see their own workspace when authenticated correctly.

3. **What happens when our trial ends?**  
   If no paid subscription is recorded and the trial date has passed, the API returns a **payment required** style response for most actions, while **login**, **billing**, and **read-only company profile** stay available so you can subscribe.

4. **Does it use “real AI”?**  
   The “AI” features use **rules, keywords, and heuristics** in code. They do **not** call an external generative AI provider in the repository as shipped.

5. **Which payments are supported?**  
   **Stripe** subscriptions with checkout and billing portal, and **Razorpay** subscriptions via plan id, plus webhooks that sync status and invoices when configured.

6. **Can employees see everyone’s salary?**  
   No. Payroll listing is **Admin and HR only**. Employees have narrower visibility on attendance, leave, shifts, reimbursements, and performance as coded.

7. **Can recruiters do everything?**  
   No. Recruiters are focused on hiring. They are blocked from several HR-only areas (examples: employee list, leave lists, shifts, performance OKRs, reimbursements).

8. **How do we handle one person in two companies?**  
   The same email can exist in two workspaces. At login they must identify the workspace using **slug** or **company id** when the system detects multiple matches.

9. **Is there a mobile app?**  
   Not in this codebase. It is a **browser** experience built with Next.js.

10. **What compliance certifications does the product claim?**  
    The repository does not implement or document SOC2, ISO, or GDPR tooling by itself. Treat compliance as **your** deployment and process responsibility.

11. **Can we export all data easily?**  
    There is no single “export tenant” button described in the API. Data access is through **individual APIs** or direct database access on self-hosted deployments.

---

### Known limitations (honest product boundaries)

- **No native mobile apps**; responsive web only.  
- **JWT sessions** are short-lived (default **4 hours**) with **no refresh-token flow** in the shipped code.  
- **AI** features are **not** powered by a hosted LLM; quality is limited to heuristics.  
- **No built-in document storage** for resumes (parsing expects pasted **text**).  
- **Payroll** is simplified (not a full statutory payroll engine for every country).  
- **Policy configuration** stores numbers but not every rule may be enforced automatically across all modules — check each workflow.  
- **Headcount in analytics** is defined as **employee record count**, not filtered by the optional date range.  
- **Public plan catalog** excludes non-public plans like **trial** and **suspended** even though they exist in the database.  
- **Production signup** can be disabled until **`COMPANY_SIGNUP_SECRET`** is set, by design for safer public deploys.

---

## PART 2 — DEVELOPER REFERENCE

*(Technical, actionable.)*

### Tech stack and versions

**Backend (`backend/package.json`, ranges as declared)**  
- **Runtime:** Node.js (ESM not used; CommonJS `require`).  
- **express** `^4.19.2`  
- **mongoose** `^8.6.2` (MongoDB ODM)  
- **jsonwebtoken** `^9.0.2`  
- **bcryptjs** `^2.4.3`  
- **dotenv** `^16.4.5`  
- **cors** `^2.8.5`  
- **helmet** `^8.0.0`  
- **morgan** `^1.10.0`  
- **express-rate-limit** `^7.5.0`  
- **nodemailer** `^6.9.16`  
- **stripe** `^17.4.0`  
- **razorpay** `^2.9.5`  
- **twilio** `^5.4.0`  
- **pdfkit** `^0.15.0`  

**Backend dev / test**  
- **jest** `^29.7.0`  
- **supertest** `^7.1.1`  
- **mongodb-memory-server** `^10.1.4`  
- **nodemon** `^3.1.4`  

**Frontend (`frontend/package.json`)**  
- **next** `^14.2.5` (App Router)  
- **react** `^18.3.1` / **react-dom** `^18.3.1`  
- **tailwindcss** `^3.4.7`  
- **postcss** `^8.4.39` / **autoprefixer** `^10.4.19`  

**Data store:** MongoDB (URI-driven; no SQL schema).

---

### Project folder structure

**`backend/`**  
- **`package.json`** — Scripts: `dev` (nodemon), `start`, `test`, `qa:test`.  
- **`.env.example`** — Template for server environment variables.  
- **`src/server.js`** — Loads env, `assertProductionEnv`, connects DB, seeds plans/slug backfill/trial defaults, listens on `PORT`.  
- **`src/app.js`** — Express app: security middleware, raw webhook routes, JSON parser, optional JWT, activity logger, route mounting, 404, error handler.  
- **`src/config/`** — `db.js` (Mongo connect), `assertProductionEnv.js` (production env validation).  
- **`src/controllers/`** — HTTP handlers per domain (auth, billing, jobs, candidates, …).  
- **`src/middlewares/`** — `auth` (JWT + tenant company + subscription gate), `requireRoles`, `requirePermission`, `requireFeature`, `optionalJwt`, `activityLogger`, `asyncHandler`, `configureSecurity` (CORS, helmet, rate limits).  
- **`src/models/`** — Mongoose schemas (collections).  
- **`src/routes/`** — Routers mounted under `/api/...`.  
- **`src/services/`** — Business helpers: `seedPlans`, `slug`, `aiEngine` / `aiScoring`, `billingSync`, `invoiceService`, `emailService`, `whatsappService`, `auditService`, `notificationEvents`, `pipelineTransitions`, `interviewConflicts`, `accessScope`, etc.  
- **`src/utils/`** — e.g. `listPagination.js`.  
- **`tests/`** — Jest tests (including `qa.e2e.test.js`).  
- **`scripts/`** — e.g. `write-qa-summary.js` for QA JSON output.

**`frontend/`**  
- **`package.json`** — `next dev`, `next build`, `next start`.  
- **`.env.local.example`** — `NEXT_PUBLIC_API_URL`, `COMPANY_SIGNUP_SECRET` for the signup proxy.  
- **`app/`** — Next.js routes: `page.js` files for marketing home, signup, login, onboarding, dashboard and role dashboards, billing, settings; **`app/api/auth/register-company-admin/route.js`** — server-side signup proxy.  
- **`components/`** — `AuthGuard`, `DashboardShell`, `Navbar`, `KanbanBoard`, `DashboardAnalytics`, lists, forms, banners, etc.  
- **`lib/`** — Shared client helpers (e.g. API paths).  
- **`tailwind.config.js`**, **`postcss.config.js`**, **`next.config.mjs`** — Tooling config as present.

---

### Local setup from scratch

**Prerequisites:** Node.js (LTS recommended), MongoDB running locally or remote, optional Stripe/Razorpay/SMTP/Twilio accounts for full feature testing.

**Backend**  
1) `cd backend`  
2) Copy `backend/.env.example` → `.env` and set at least `MONGO_URI`, `JWT_SECRET`, `CORS_ORIGINS` (comma-separated origins matching your Next dev URL).  
3) `npm install`  
4) `npm run dev` — API on `PORT` (default **5000**).

**Frontend**  
1) `cd frontend`  
2) Copy `frontend/.env.local.example` → `.env.local`; set `NEXT_PUBLIC_API_URL` to your API root (e.g. `http://localhost:5000/api`). Optionally set `COMPANY_SIGNUP_SECRET` to match backend if gating signup.  
3) `npm install`  
4) `npm run dev` — Next.js default **3000**.

**Smoke checks**  
- `GET http://localhost:5000/health` → `{ "status": "ok" }`.  
- Register via UI or `POST /api/auth/register-company-admin` then login with `POST /api/auth/login`.

**Tests**  
- From `backend/`: `npm test` or `npm run qa:test` (writes JSON under `backend/reports/` per scripts).

---

### Environment variables

**Backend (from `.env.example` + code usage)**

| Variable | Purpose | Where to obtain |
|----------|---------|-----------------|
| `PORT` | HTTP port (default 5000). | Your hosting / local choice. |
| `MONGO_URI` | MongoDB connection string. | MongoDB Atlas or local `mongod`. **Required in production** (`assertProductionEnv`). |
| `JWT_SECRET` | HMAC secret for access tokens. | Generate a long random string. **Required in production**. |
| `JWT_EXPIRES_IN` | JWT lifetime (e.g. `4h`). Optional; default `4h` in code. | Operational choice. |
| `COMPANY_SIGNUP_SECRET` | If set, required on signup (`x-company-signup-secret` or `signupSecret`). In **production**, if unset, public registration is disabled. | You generate; share with whoever runs controlled signup. |
| `APP_PUBLIC_URL` | Base URL for Stripe/Razorpay return URLs (e.g. `https://app.example.com`). | Your deployed frontend URL. |
| `CORS_ORIGINS` | Comma-separated browser origins for credentialed CORS. **Required non-empty in production** validation. | Your frontend origin(s). |
| `RATE_LIMIT_AUTH_PER_IP` | Cap on auth routes per IP (default 80). | Tuning. |
| `RATE_LIMIT_SENSITIVE_PER_USER` | Cap on sensitive ops per authenticated user (default 30). | Tuning. |
| `TRUST_PROXY_HOPS` | Express `trust proxy` hop count for correct client IP behind proxies. | From infra (often `1` behind one load balancer). |
| `STRIPE_SECRET_KEY` | Stripe API secret. | Stripe Dashboard → Developers → API keys. |
| `STRIPE_WEBHOOK_SECRET` | Verifies Stripe webhook signatures. | Stripe Dashboard → Webhooks → signing secret. |
| `STRIPE_PRICE_STARTER` / `_GROWTH` / `_ENTERPRISE` | Price IDs for checkout line items. | Stripe Products/Prices. |
| `STRIPE_PRODUCT_STARTER` / `_GROWTH` / `_ENTERPRISE` | Stored on plan documents via seed (metadata / linkage). | Stripe Products (optional depending on ops). |
| `STRIPE_PRICE_TRIAL` / `STRIPE_PRODUCT_TRIAL` | Optional; used by `seedPlans` for trial plan rows if you bill trials. | Stripe (usually unused for $0 trial). |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | Razorpay API credentials. | Razorpay Dashboard. |
| `RAZORPAY_WEBHOOK_SECRET` | HMAC for `x-razorpay-signature`. | Razorpay Webhooks. |
| `RAZORPAY_PLAN_STARTER` / `_GROWTH` / `_ENTERPRISE` (+ `_TRIAL` in seed) | Razorpay **plan_id** strings linked to `SubscriptionPlan`. | Razorpay Plans. |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | Outbound email. | Your SMTP provider. |
| `EMAIL_FROM` | From header (falls back to `SMTP_USER`). | Your mail policy. |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_WHATSAPP_FROM` | WhatsApp send via Twilio sandbox or approved sender. | Twilio Console. |
| `NODE_ENV` | `production` | `test` | development. | Standard Node. |
| `DISABLE_RATE_LIMIT` | When `1` with `NODE_ENV=test`, skips rate limiters (tests). | Test only. |

**Frontend**

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_API_URL` | Browser-facing API prefix (must end with `/api` as used in code). |
| `COMPANY_SIGNUP_SECRET` | If set, appended as `x-company-signup-secret` by the Next **route handler** proxying signup. |

---

### Database structure (MongoDB / Mongoose)

All tenant-owned documents include **`companyId`**. Key models:

- **`Company`** — `name`, `slug` (unique workspace key), `domain`, `isActive`, `billingEmail`, `onboardingCompletedAt`, `subscriptionStatus` (`trialing`|`active`|`past_due`|`canceled`|`incomplete`), `planSlug`, `planFeatures` (`ai`, `analytics`, `payrollAdvanced`, `performance`, `integrationsMessaging`), `trialEndsAt`, `paymentGraceUntil`, `paymentProvider`, Stripe/Razorpay customer and subscription ids, `notificationSettings`, `whatsappBusinessNumber`, timestamps.  
- **`User`** — `companyId`, `name`, `email`, `password` (hash), `role` enum `Admin|HR|Recruiter|Employee`; unique index on `(companyId, email)`.  
- **`SubscriptionPlan`** — Catalog row: `slug`, `name`, `description`, `priceMonthly`, `currency`, `isPublic`, `features` (same keys as `planFeatures`), Stripe/Razorpay ids, `sortOrder`.  
- **`Subscription`** — Mirror/history: `companyId`, `planSlug`, `provider`, `status`, external ids, period dates, `cancelAtPeriodEnd`.  
- **`Invoice`** — `companyId`, `number`, currency, amounts, `status`, `provider`, `lineItems`, `paidAt`, `billingEmail`, `pdfBuffer`.  
- **`InvoiceCounter`** — Per-company sequence for invoice numbers.  
- **`Job`** — `companyId`, `title`, `description`, `department`, `status`, `assignedTo`.  
- **`Candidate`** — `companyId`, `jobId`, `fullName`, `email`, `phone`, `skills[]`, `experienceYears`, `aiScore`, `stage` enum; unique `(companyId, jobId, email)`; sparse phone index.  
- **`PipelineEntry`** — `companyId`, `candidateId`, `fromStage`, `toStage`, `note`, `movedBy`.  
- **`Employee`** — `companyId`, `userId` (unique), optional `candidateId`, `employeeCode`, `designation`, `department`, `joinDate`, `salary`; unique `(companyId, employeeCode)`.  
- **`Attendance`** — `companyId`, `employeeId`, `date`, `status`, optional `checkIn`/`checkOut`; unique `(companyId, employeeId, date)`.  
- **`Leave`** — `companyId`, `employeeId`, `leaveType`, `fromDate`/`toDate` strings, `days`, `reason`, `status`.  
- **`LeaveBalance`** — `companyId`, `employeeId`, `leaveType`, `year`, `allocated`, `used`; unique compound.  
- **`Shift`** — `companyId`, `employeeId`, `shiftDate`, `startTime`, `endTime`, `shiftType`; unique `(companyId, employeeId, shiftDate)`.  
- **`Holiday`** — `companyId`, `name`, `date`, `type`, `description`; unique `(companyId, date)`.  
- **`PolicyConfig`** — One per company: nested `leavePolicy`, `attendancePolicy`, `reimbursementPolicy` numbers.  
- **`Payroll`** — `companyId`, `employeeId`, `month` (`YYYY-MM`), amounts, `breakdown` mixed, `status`.  
- **`PayrollComponent`** — Variable line per employee/month (`Earning`/`Deduction`).  
- **`Bonus`** — One-off bonus per employee/month.  
- **`SalaryRevision`** — History of salary changes.  
- **`Interview`** — Scheduling, `aiQuestions[]`, `status`, links to `candidateId`, `jobId`, `interviewerId`.  
- **`OfferLetter`** — Offer content and economics for `candidateId`.  
- **`Reimbursement`** — Employee expense claims.  
- **`OKR`**, **`AppraisalCycle`**, **`Rating`** — Performance data; rating unique per reviewer/cycle/employee.  
- **`AuditLog`** — Security-oriented events (`action`, `resourceType`, `resourceId`, `metadata`, `ip`, `userAgent`).  
- **`ActivityLog`** — Mutating API calls with JWT payload (`method`, `path`, `statusCode`, `durationMs`).

---

### API endpoints

Base URL: **`/api`** on the API host. Unless noted, routes expect **`Authorization: Bearer <jwt>`**.

**Auth (no auth)**  
- `POST /api/auth/register-company-admin` — Body: `companyName`, `adminName`, `email`, `password`; optional `signupSecret` in body; header `x-company-signup-secret` when configured. Returns `token`, `user`, `company`.  
- `POST /api/auth/login` — Body: `email`, `password`; optional `companyId` or `workspaceSlug`. Returns `token`, `user`, `company`.

**Health**  
- `GET /health` — No auth. `{ status: "ok" }`.

**Billing**  
- `GET /api/billing/plans` — Public. List `SubscriptionPlan` where `isPublic: true`.  
- `GET /api/billing/state` — Admin. Full billing snapshot + plans + meta (`paymentGraceActive`, hints).  
- `POST /api/billing/checkout/stripe` — Admin + `billing.manage`. Body: `{ planSlug }`. Returns Stripe Checkout `url`, `sessionId`, `paymentGraceUntil`.  
- `POST /api/billing/portal/stripe` — Admin + `billing.manage`. Returns portal `url`.  
- `POST /api/billing/checkout/razorpay` — Admin + `billing.manage`. Body: `{ planSlug }`. Returns Razorpay subscription ids/URLs and `keyId` for client.  
- `GET /api/billing/invoices` — Admin + `billing.manage`. Query `page`, `limit`.  
- `GET /api/billing/invoices/:id/pdf` — Admin + `billing.manage`. Binary PDF.

**Webhooks (raw JSON body, no JWT)**  
- `POST /api/billing/webhooks/stripe` — Stripe-Signature verification.  
- `POST /api/billing/webhooks/razorpay` — `x-razorpay-signature` HMAC over raw body.

**Company**  
- `GET /api/company/profile` — Auth; non-admins get billing/provider fields stripped.  
- `PATCH /api/company/profile` — Admin + `company.settings`. Partial updates: `name`, `billingEmail`, `whatsappBusinessNumber`, `notificationSettings`.  
- `POST /api/company/onboarding/complete` — Admin. Sets `onboardingCompletedAt`.  
- `POST /api/company/users` — Admin. Body: `name`, `email`, `password`, `role`. Returns safe user object.

**Audit**  
- `GET /api/audit/logs` — Admin + `audit.read`.  
- `GET /api/activity` — Admin + `audit.read`.

**Integrations**  
- `GET /api/integrations/settings` — Admin.  
- `PATCH /api/integrations/settings` — Admin + `integrations.configure`.  
- `POST /api/integrations/email/test` — Admin + `integrations.configure` + sensitive rate limit.  
- `POST /api/integrations/whatsapp/test` — Admin + `integrations.configure` + **`integrationsMessaging` feature** + sensitive rate limit.

**Jobs** — Admin, HR, Recruiter for `GET`/`POST`/`PUT`; delete also requires Admin or HR.  
- `GET/POST /api/jobs`, `PUT/DELETE /api/jobs/:id`

**Candidates**  
- `GET /api/candidates` — Admin/HR/Recruiter; pagination `page`,`limit`; populates job.  
- `POST /api/candidates` — Creates candidate; duplicate detection.  
- `POST /api/candidates/bulk-upload` — Body `{ candidates: [...] }`.

**Pipeline**  
- `GET /api/pipeline` — Admin/HR/Recruiter; query `jobId`, `limitPerStage` (1–200), `pagePerStage`.  
- `POST /api/pipeline/move` — Body `candidateId`, `toStage`, optional `note`.  
- `GET /api/pipeline/:candidateId/logs` — Admin/HR/Recruiter.

**Employees**  
- `GET /api/employees` — Admin/HR see all; Employee sees self only; Recruiter forbidden.  
- `POST /api/employees/convert` — Admin/HR; hire flow with optional password generation.

**Attendance**  
- `POST /api/attendance` — Admin/HR.  
- `GET /api/attendance/:employeeId` — Self or Admin/HR for others; pagination.

**Leaves**  
- `GET /api/leaves` — Employee self-filtered; Admin/HR all; Recruiter forbidden.  
- `POST /api/leaves` — Employee/Admin/HR with self-check for employees.  
- `PUT /api/leaves/:id/status` — Admin/HR.

**Payroll**  
- `GET /api/payroll` — Admin/HR only.  
- `POST /api/payroll` — Admin/HR run payroll.  
- `PUT /api/payroll/:id/paid` — Admin/HR.

**Payroll advanced** — Router uses **`requireFeature("payrollAdvanced")`**.  
- `POST /api/payroll-advanced/components`, `POST .../bonus`, `POST .../salary-revision`, `GET .../salary-revision/:employeeId`

**AI** — Router uses **`requireFeature("ai")`**.  
- `POST /api/ai/resume-parse` — Body `{ rawText }`.  
- `POST /api/ai/candidate-score/:id` — Updates `aiScore`.  
- `POST /api/ai/interview-questions` — Body role/skills etc.  
- `POST /api/ai/jd-generate` — Body fields for JD template.

**Interviews / Offers / Reimbursements** — As routed; offers/candidates follow role matrix in controllers.

**Holidays / Shifts / Policies** — See route files for verbs; holidays list is paginated for all auth roles.

**Performance** — Router uses **`requireFeature("performance")`**. OKR list filters for employees; cycles list Admin/HR; ratings rules in controller.

**Analytics** — Router uses **`requireFeature("analytics")`**.  
- `GET /api/analytics/dashboard` — Admin, HR, Recruiter; optional `from` & `to` ISO query params.

**Common HTTP codes** — `401` missing/invalid JWT; `403` role or permission or inactive company; `402` subscription gate from `subscriptionGate.js`; `404` not found; `409` duplicates/conflicts; `422` misconfigured billing price/plan ids; `503` missing third-party secrets.

---

### Third-party integrations

| Service | Connection | Why |
|---------|------------|-----|
| **MongoDB** | `mongoose.connect(MONGO_URI)` | Primary data store. |
| **Stripe** | `stripe` SDK with `STRIPE_SECRET_KEY`; webhooks with `STRIPE_WEBHOOK_SECRET` | Subscriptions, checkout, portal, invoice sync in webhooks. |
| **Razorpay** | REST via official SDK + webhooks with HMAC | Alternative subscription billing for Indian/international stacks using Razorpay plans. |
| **SMTP (Nodemailer)** | Env-driven transport | Welcome mail on signup (if configured), integration tests, notification hooks. |
| **Twilio** | Account SID + token + `TWILIO_WHATSAPP_FROM` | WhatsApp test messages and optional alert path. |

---

### How to add a new feature (onboarding for devs)

1. **Model** — Add or extend a schema in `backend/src/models/`, with `companyId` and indexes for list queries.  
2. **Service** — Put reusable logic in `backend/src/services/`.  
3. **Controller** — Add handler in `backend/src/controllers/`, enforce **tenant** with `req.user.companyId`, add **role checks** consistent with `permissions.js` if introducing sensitive actions.  
4. **Routes** — Wire `router` in `backend/src/routes/`, mount in `app.js`. Apply **`auth`**, **`requireRoles`**, **`requirePermission`** (fine-grained), and **`requireFeature`** (plan) as appropriate.  
5. **Subscription** — If the feature should be blocked when billing is bad, rely on global `auth` middleware (no extra work unless you need a new **exempt** path in `subscriptionGate.js`).  
6. **Frontend** — Add a page under `frontend/app/`, reuse `AuthGuard` / `DashboardShell`, call API with bearer token from client storage pattern already used.  
7. **Tests** — Extend `backend/tests/` (see `qa.e2e.test.js` for patterns with supertest + in-memory Mongo).

---

### Deployment (step-by-step outline)

1. **Provision MongoDB** and note connection string.  
2. **Set production env** on the API: `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET`, `CORS_ORIGINS` (non-empty), `APP_PUBLIC_URL`, payment keys as needed, SMTP/Twilio optional, `COMPANY_SIGNUP_SECRET` if you want gated or disabled-open signup (remember production disables open signup when secret unset).  
3. **Run API** with `node src/server.js` (or process manager). Ensure Stripe/Razorpay **webhook URLs** point to `/api/billing/webhooks/...` and that the raw body is preserved (no extra JSON parser in front of these routes — Express app already registers raw parser first for those paths only).  
4. **Build frontend** `next build` and run `next start` (or host on Vercel/Netlify with env). Set `NEXT_PUBLIC_API_URL` to the public API `/api` base.  
5. **TLS** — Terminate HTTPS at your edge; set `TRUST_PROXY_HOPS` if client IP must be accurate for rate limits.  
6. **Post-deploy** — Hit `/health`, complete one signup in a staging clone first, verify webhooks with provider dashboards.

---

### Common bugs and fixes

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| Browser calls fail with CORS error | `CORS_ORIGINS` missing or wrong origin | Add exact scheme+host+port to comma list; redeploy API. |
| `Production configuration error` on boot | `assertProductionEnv` failures | Set `CORS_ORIGINS`, `JWT_SECRET`, `MONGO_URI` in production. |
| Stripe checkout `422` “not purchasable” | `stripePriceId` empty on plan | Set `STRIPE_PRICE_*` in env; restart so `seedSubscriptionPlans` upserts ids. |
| Razorpay `422` for plan | Missing `razorpayPlanId` on plan | Set `RAZORPAY_PLAN_*` env vars. |
| Webhook signature failures | Wrong secret or body altered | Use provider signing secret; ensure reverse proxy does not parse body into JSON before Express raw handler. |
| `402` on normal APIs after trial | Expected subscription gate | Complete billing; ensure webhooks update `Company` or use grace period after checkout. |
| Login “multiple workspaces” | Same email in two `User` rows | User must pass `workspaceSlug` or `companyId`. |
| Rate limit `429` in dev tests | Default limits | Tests can set `NODE_ENV=test` and `DISABLE_RATE_LIMIT=1` (see `configureSecurity.js`). |

---

### Future upgrade suggestions (from codebase review)

- Replace heuristic **AI** with optional **LLM provider** abstraction (keys, prompt templates, rate limits, audit of prompts/outputs).  
- **Refresh tokens** or httpOnly cookie sessions to reduce XSS impact vs `localStorage` JWTs.  
- **Per-tenant quotas** (seats, jobs, storage) enforced in middleware from `SubscriptionPlan` or `Company`.  
- **File uploads** for resumes and receipts (object storage + virus scan).  
- **Background jobs** queue (BullMQ, etc.) for emails, webhooks side effects, and heavy analytics.  
- **OpenAPI** spec generated from routes for frontend SDK and partner integrations.  
- **E2E** tests (Playwright) against Next + API for critical flows beyond Jest supertest.  
- **i18n** and locale-aware dates (many fields mix `String` dates and `Date`).  
- **Stricter password policy** on **admin self-signup** to match employee conversion rules, if product requires parity.

---

*This handbook reflects the TalentOS codebase (`backend/` + `frontend/`) as documented from the repository structure and implementation.*
