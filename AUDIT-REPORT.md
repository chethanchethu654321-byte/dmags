# TalentOS — Full Product Audit

**Auditor role:** Principal QA / Test Architect / Security Auditor / HRIS Consultant
**Date:** 2026-07-18
**Build audited:** `main` @ Phase 2 (`78387c7`)
**Verdict up front:** Structurally competent codebase, well above typical MVP. **Not production-ready for paying enterprise customers.** Two confirmed critical security holes, one workflow-breaking bug, and large functional gaps (no bulk-limit atomicity, no CSRF protection on cookie auth, no mass-assignment protection, no document management, no exit lifecycle). Details below.

Methodology: every backend controller, model, route, and middleware was read; key frontend flows (auth, billing, recruiter, settings, shell) were read. Findings are code-verified, not speculative. Where I could not exercise a running instance, I say so and mark the finding PLAUSIBLE.

---

## SEVERITY-RANKED ISSUE LOG

---

### TOS-001 — Mass assignment lets a tenant user overwrite `companyId`, `stage`, `aiScore`, `status`, roles
- **Category:** Security / Data Integrity
- **Severity:** CRITICAL
- **Location:** `backend/src/controllers/*` — every `Model.create({ ...req.body, companyId })` and `findOneAndUpdate(..., req.body)`. Concrete: `jobController.createJob` (`{...req.body}`), `jobController.updateJob` (`req.body` as update), `candidateController` (`{...req.body}`), `reimbursementController.createReimbursement` (`{...req.body}`), `holidayController.createHoliday`, `shiftController.assignShift`, `performanceController` (all `{...req.body}`), `interviewController`, `offerController`.
- **Steps to reproduce:**
  1. As any authorized user, `POST /api/candidates` with body including `"stage":"Hired"` and `"aiScore":100`.
  2. Server does `Candidate.create({ ...req.body, ..., companyId })` then overwrites `aiScore` — but `stage` is accepted verbatim.
  3. `PUT /api/jobs/:id` with `{ "companyId": "<other-tenant-id>" }` — `findOneAndUpdate(filter, req.body)` writes attacker-controlled fields. The filter scopes the *match*, but `req.body.companyId` is still applied to the document on update in Mongoose unless stripped.
- **Expected:** Only whitelisted fields per endpoint are writable. System fields (`companyId`, `aiScore`, `status`, `stage`, `role`, timestamps) are never client-settable.
- **Actual:** Whole `req.body` is spread into create/update. `createJob` has zero validation — `status`, `assignedTo` (any ObjectId, unchecked cross-tenant), and arbitrary keys flow straight in.
- **Business impact:** A Recruiter can mark candidates Hired without pipeline rules, set fake AI scores, assign jobs to users in other tenants (via `assignedTo`), or fabricate reimbursement `status: "Paid"`. Silent data corruption in payroll-adjacent records.
- **Technical recommendation:** Introduce an explicit field allowlist per controller (a `pick()` helper or a validation library — Zod/Joi). Never spread `req.body`. Strip `companyId`, `_id`, timestamps, and computed fields server-side.
- **UX recommendation:** None (backend).
- **Suggested fix:** `const { title, description, department, status, assignedTo } = req.body;` then build the object explicitly; validate `assignedTo` belongs to tenant.
- **Estimated complexity:** Medium (touches ~10 controllers).
- **Quick win?** No (but high value).
- **Priority:** P0.
- **Screenshots required?** No.

---

### TOS-002 — Cookie-based auth has no CSRF protection
- **Category:** Security
- **Severity:** CRITICAL
- **Location:** `backend/src/services/authSessions.js` (refresh cookie), `backend/src/app.js` (no CSRF middleware), `POST /api/auth/refresh`, `POST /api/auth/logout`.
- **Steps to reproduce:**
  1. User is logged in; `talentos_rt` httpOnly cookie is set with `SameSite=None; Secure` in production.
  2. Attacker page issues `fetch('https://api.talentos/api/auth/refresh', { method:'POST', credentials:'include' })`.
  3. Because `SameSite=None`, the browser attaches the cookie; the server rotates and returns a new access token.
- **Expected:** Cross-site POSTs that rely on the cookie are rejected (CSRF token, origin check, or `SameSite=Lax/Strict`).
- **Actual:** `SameSite=None` in production (chosen for cross-domain Vercel↔Render) with **no CSRF token and no Origin/Referer validation**. `/auth/refresh` and `/auth/logout` are exploitable cross-site. Refresh returns the access token in the JSON body, so a malicious site that can read the response (if CORS ever misconfigured) escalates; even without that, an attacker can force logout (denial) or trigger refresh-token rotation.
- **Business impact:** Session-riding and forced-logout attacks against a product holding salary/PII. This is a standard enterprise pen-test finding that will fail a SOC 2 / vendor security review.
- **Technical recommendation:** Add a CSRF defense: double-submit token or an `Origin`/`Referer` allowlist check on all cookie-authenticated state-changing routes. Alternatively serve frontend and API from the same site so `SameSite=Lax` suffices. Do not return the access token in the refresh response body if you can store it in a second httpOnly cookie.
- **Suggested fix:** Add `csrf-csrf` (double submit) or a small middleware validating `req.get('origin')` against `CORS_ORIGINS` for `/api/auth/refresh`, `/logout`, and ideally all mutations.
- **Estimated complexity:** Medium.
- **Quick win?** Origin-check middleware is a quick partial win.
- **Priority:** P0.
- **Screenshots required?** No.

---

### TOS-003 — Bulk creation bypasses plan limits (non-atomic check) and can overshoot
- **Category:** Functional / Billing integrity
- **Severity:** HIGH
- **Location:** `backend/src/middlewares/enforcePlanLimit.js` + `candidateController.bulkUploadCandidates`, `employeeController.bulkCreateEmployees`.
- **Steps to reproduce:**
  1. Plan limit users=100, current=99.
  2. Fire two concurrent `POST /api/company/users` (or the bulk employee route). Both read count=99, both pass the check, both insert → 101.
  3. Bulk: the middleware checks `current + batch.length <= limit`, but the bulk handler itself skips duplicates and creates individually with no re-check, and two concurrent bulks race identically.
- **Expected:** Limits are enforced atomically; the tenant cannot exceed the ceiling under concurrency.
- **Actual:** Check-then-act race (TOCTOU). `checkCapacity` does a `countDocuments` then the handler inserts later, with no transaction, unique gate, or reservation.
- **Business impact:** Customers exceed paid seats → direct revenue leakage and unfair enforcement (some tenants slip over, others blocked).
- **Technical recommendation:** Enforce with an atomic counter on the Company doc (`$inc` with a conditional `$lte` guard) or a unique-index-backed seat table, not a count query. At minimum, wrap create+recount in a transaction.
- **Estimated complexity:** Medium.
- **Quick win?** No.
- **Priority:** P1.

---

### TOS-004 — Offer acceptance is disconnected from hiring; no offer→hire→employee integrity
- **Category:** Workflow / HR Domain
- **Severity:** HIGH
- **Location:** `offerController.updateOfferStatus`, `pipelineController.moveCandidateStage`, `employeeController.convertCandidateToEmployee`.
- **Steps to reproduce:**
  1. Create offer for candidate, set status `Accepted`.
  2. Nothing moves the candidate to `Offer`/`Hired`. You can also `convertCandidateToEmployee` for a candidate with **no offer at all**, or whose offer was `Declined`.
  3. Conversely, move a candidate to `Hired` on the Kanban with no offer, no interview, no employee record.
- **Expected:** Coherent lifecycle — an accepted offer advances the candidate; conversion requires the candidate to be at the right stage; declining an offer blocks conversion.
- **Actual:** Offer status, pipeline stage, and employee conversion are three independent writes with no linkage. `updateOfferStatus` accepts any `status` from `req.body` with no validation it's in the enum path, and never touches the candidate. Impossible states are trivially created.
- **Business impact:** Recruiters and HR cannot trust the system of record; duplicate/mis-stated hires; audit gaps. This is the core recruiting workflow — its incoherence is disqualifying for a staffing agency buyer.
- **Technical recommendation:** Model the lifecycle explicitly. Accepting an offer should transition the candidate to Offer/Hired; conversion should assert the candidate is Hired (or Offer-accepted) and that no employee already exists (the latter is checked — good). Validate `status` against the enum.
- **Estimated complexity:** Medium-High.
- **Priority:** P1.

---

### TOS-005 — No exit / offboarding lifecycle at all
- **Category:** HR Domain / Functional
- **Severity:** HIGH
- **Location:** Whole product (no `Termination`/`Exit`/`Separation` model or route).
- **Expected:** Employees can be offboarded: last working day, exit type (resignation/termination), F&F settlement, revoke login, retain record as inactive.
- **Actual:** Employees can be created but never exited. No way to deactivate an employee's login, mark separation, or stop them counting against seats. The lifecycle the prompt diagrams (…→ Employee → Exit) is missing its final third.
- **Business impact:** No HRIS can be adopted without offboarding. Seat counts inflate forever; terminated staff keep working logins (security issue too).
- **Technical recommendation:** Add `Employee.status` (Active/OnNotice/Exited), an offboarding endpoint that revokes the user's sessions and disables login, and exclude exited employees from seat counts and active directory by default.
- **Estimated complexity:** High.
- **Priority:** P1.

---

### TOS-006 — Interview conflict check ignores `Rescheduled`/timezone and only compares `Scheduled`
- **Category:** Functional / Correctness
- **Severity:** MEDIUM
- **Location:** `interviewController.scheduleInterview`.
- **Steps to reproduce:** Book interviewer 10:00–11:00. Book again 10:30 — conflict correctly fires. Now mark first `Completed` erroneously, rebook overlapping — allowed. Also: `durationMinutes` overlap uses server time math but `timezone` is stored, not applied, so a cross-tz double-book is possible.
- **Expected:** Conflict detection robust across statuses and timezones; interviewer must belong to tenant (currently `interviewerId` is unchecked — a cross-tenant or arbitrary ObjectId is accepted).
- **Actual:** Only `status:"Scheduled"` rows considered; `interviewerId` never validated against tenant users; timezone stored but unused.
- **Business impact:** Double-bookings, interviews assigned to non-existent/other-tenant users.
- **Technical recommendation:** Validate `interviewerId` is a tenant `User`; store/compare UTC instants; include relevant statuses.
- **Priority:** P2.

---

### TOS-007 — Leave day calculation counts weekends/holidays; string dates; no overlap check
- **Category:** HR Domain / Data Validation
- **Severity:** MEDIUM
- **Location:** `leaveController.calculateLeaveDays`, `models/Leave.js` (`fromDate`/`toDate` are `String`).
- **Steps to reproduce:** Apply leave Fri→Mon → charged 4 days including the weekend. Apply two overlapping leave requests → both accepted, balance double-deducted on approval.
- **Expected:** Working-day calculation honoring the company holiday calendar (which exists!) and weekend config; overlapping leave rejected.
- **Actual:** Naive `(to-from)/86400000 + 1`. Holidays model is never consulted. `fromDate/toDate` stored as free strings (no date validation at the schema level). Overlap not checked.
- **Business impact:** Wrong leave balances → payroll and compliance disputes. Directly erodes HR trust.
- **Priority:** P2.

---

### TOS-008 — Payroll is not compliant and net-pay guard is naive
- **Category:** HR Domain
- **Severity:** HIGH (as marketed)
- **Location:** `payrollController.runPayroll`.
- **Actual:** `net = earnings − deductions`. No PF/ESI/TDS/professional tax, no tax slabs, no payslip document, no statutory reports, no pay-cycle locking. The only guard is "deductions ≤ earnings." Marketing calls it "Payroll."
- **Business impact:** If a customer pays salaries from these numbers, statutory penalties are your reputational liability. Indian market (Razorpay present) expects PF/ESI/TDS.
- **Technical recommendation:** Either **rescope copy** to "Salary Register / Payroll Inputs" everywhere, or build one country's compliance properly (a quarter of work). Do not ship the word "Payroll" implying statutory correctness.
- **Priority:** P1 (copy fix is P0 and a quick win).

---

### TOS-009 — `createJob` has no validation; `description` required at schema but 500s not 400
- **Category:** Functional / Error handling
- **Severity:** MEDIUM
- **Location:** `jobController.createJob`.
- **Steps:** `POST /api/jobs` with `{}` → Mongoose ValidationError → generic `500 Internal server error` (app.js error handler doesn't special-case ValidationError).
- **Expected:** `400` with field-level messages.
- **Actual:** 500. Same pattern for any schema-required miss across controllers that don't manually validate (holidays, shifts, performance, offers).
- **Business impact:** Every validation failure looks like a server crash to the client; no field guidance; noisy Sentry.
- **Technical recommendation:** Add `ValidationError → 400` mapping in the global error handler and return `err.errors` keys.
- **Quick win?** Yes — one handler branch.
- **Priority:** P1.

---

### TOS-010 — Offer `status` and reimbursement/leave `status` updates accept unvalidated values
- **Category:** Data Validation
- **Severity:** MEDIUM
- **Location:** `offerController.updateOfferStatus` (`status: req.body.status` unchecked), `reimbursementController.updateReimbursementStatus` (unchecked).
- **Actual:** Enum is enforced by Mongoose on save, so an invalid value 500s (see TOS-009) rather than 400; but transitions are unconstrained (Declined→Accepted, Paid→Pending) — no state machine.
- **Business impact:** Financial/offer records can move backward illogically; no audit of who approved a reimbursement.
- **Priority:** P2.

---

### TOS-011 — No audit logging on most mutations; approvals not attributed
- **Category:** Security / Compliance
- **Severity:** MEDIUM
- **Location:** Audit is called only in auth, company profile, platform, export. Leave approval, reimbursement approval, payroll runs, offer changes, candidate hires — **no `recordAudit`**.
- **Business impact:** Enterprise buyers require an audit trail for approvals (who approved this expense/leave/payroll). Currently absent. `ActivityLog` captures method/path but not the business action or actor intent.
- **Priority:** P2.

---

### TOS-012 — Reimbursement/leave "Paid"/approval has no money trail or attachment validation
- **Category:** HR Domain
- **Severity:** LOW-MEDIUM
- **Location:** `reimbursementController`. `receiptUrl` is a free string; no upload, no validation, no virus scan, no linkage to payroll.
- **Priority:** P3.

---

### TOS-013 — Frontend stores access token in `localStorage`
- **Category:** Security
- **Severity:** MEDIUM (partially mitigated by short TTL + CSP added in Phase 1)
- **Location:** `frontend/lib/api.js`, `frontend/lib/auth.js`.
- **Actual:** Access token in `localStorage` → any XSS reads it. CSP now added (good) reduces but doesn't eliminate. Refresh token is correctly httpOnly.
- **Recommendation:** Move access token to memory (JS variable) rather than localStorage; keep refresh in httpOnly cookie. Accept the re-login-on-reload tradeoff or hydrate from refresh on load.
- **Priority:** P2.

---

### TOS-014 — No global error boundary / dead screens on API failure in frontend
- **Category:** UX / Reliability
- **Severity:** MEDIUM
- **Location:** Dashboards catch some errors into `setError`, but `DashboardShell` probing (`getProbePathForHref`) fires a burst of GETs per nav render to decide link visibility — N+1 requests on every dashboard load, and failures silently hide nav items.
- **Business impact:** Slow first paint (many parallel probe calls), and legitimately available features can vanish from the sidebar if a probe transiently fails → looks broken/inconsistent.
- **Technical recommendation:** Replace runtime probing with role-based static nav (role already known) plus server-driven capability flags; add an error boundary.
- **Priority:** P2.

---

### TOS-015 — GlobalSearch does client-side filtering over `?limit=50` — not real search
- **Category:** Functional / Performance
- **Severity:** MEDIUM
- **Location:** `frontend/components/GlobalSearch.js`.
- **Actual:** Fetches first 50 employees/candidates/jobs and filters in JS. Search misses anything past the first 50 rows; fires 3–4 calls per keystroke-debounce.
- **Business impact:** At enterprise scale search is effectively broken (finds only recent 50). Looks amateur in a demo the moment data grows.
- **Technical recommendation:** Server-side search endpoints with text indexes and a unified `/search?q=`.
- **Priority:** P2.

---

### TOS-016 — List endpoints inconsistent response shapes; some omit `total`
- **Category:** Consistency / Functional
- **Severity:** LOW-MEDIUM
- **Location:** `jobController.listJobs` and `candidateController.listCandidates` return `{page, limit, data}` (no `total`); others (`offers`, `interviews`, `reimbursements`) return `{page, limit, total, data}`.
- **Business impact:** Frontend can't render "X of Y" or correct pagination for jobs/candidates; inconsistent contract raises integration cost.
- **Quick win?** Yes.
- **Priority:** P2.

---

### TOS-017 — Attendance/shift `upsert` allows silent overwrite; no bulk attendance; times are free strings
- **Category:** Functional / HR Domain
- **Severity:** LOW-MEDIUM
- **Location:** `attendanceController.markAttendance`, `models/Attendance.js` (`checkIn/checkOut` are `String`).
- **Actual:** Re-marking silently overwrites; no daily bulk marking; check-in/out unvalidated strings (no HH:mm enforcement); no geo/IP; no regularization workflow.
- **Priority:** P3.

---

### TOS-018 — No document management (offer letters, ID proofs, contracts)
- **Category:** HR Domain
- **Severity:** HIGH (enterprise dealbreaker)
- **Actual:** Offer letter `content` is a text blob; no PDF generation for offers, no document vault, no e-signature, no ID/KYC document storage. Resume upload extracts text but **does not store the file**.
- **Business impact:** HR runs on documents. No enterprise buyer adopts an HRIS without a document store and offer-letter PDF/e-sign.
- **Priority:** P1.

---

### TOS-019 — No email verification enforcement; unverified users have full access
- **Category:** Security / Product
- **Severity:** MEDIUM
- **Location:** `authController` sets `emailVerifiedAt` but nothing gates on it.
- **Actual:** Verification email is sent, but an unverified admin can do everything. Verification is cosmetic.
- **Priority:** P2.

---

### TOS-020 — Signup password policy inconsistency; created-user emails not sent credentials
- **Category:** UX / Functional
- **Severity:** LOW-MEDIUM
- **Location:** `companyController.createUserInTenant`, `employeeController`.
- **Actual:** Admin creates a user with a password they type, but there's no invite email — the admin must manually convey credentials. No "invite by email → user sets own password" flow. Generated passwords for converted employees are returned in the API response (shown once) but there's no secure delivery.
- **Priority:** P2.

---

### TOS-021 — No rate limiting on most write endpoints; only auth + a few sensitive ops
- **Category:** Security / Performance
- **Severity:** MEDIUM
- **Location:** `configureSecurity.js` — `authIpLimiter` on auth, `sensitiveOpLimiter` on billing/export only.
- **Actual:** Bulk upload, candidate/job creation, AI endpoints (which may call OpenAI and cost money) have no per-tenant rate limit. A tenant can hammer `/api/ai/*` and run up your OpenAI bill.
- **Priority:** P2.

---

### TOS-022 — AI resume file upload: no MIME sniffing, PDF parse runs untrusted input in-process
- **Category:** Security
- **Severity:** MEDIUM
- **Location:** `resumeExtract.js`, `aiRoutes.js` (multer memory, 5MB).
- **Actual:** Type decided by extension/mimetype from the client (spoofable); `pdf-parse`/`mammoth` parse attacker-controlled binaries in the API process (DoS via malformed files / zip bombs in DOCX). No content sniffing, no sandbox, no per-tenant upload throttle.
- **Recommendation:** Verify magic bytes, cap decompressed size for DOCX, offload parsing to a worker, throttle.
- **Priority:** P2.

---

### TOS-023 — No accessibility work: unaudited contrast, no skip links, forms lack error association
- **Category:** Accessibility
- **Severity:** MEDIUM (legal risk for enterprise/govt buyers — WCAG/Section 508/ADA)
- **Location:** Frontend globally.
- **Actual:** No `aria-invalid`/`aria-describedby` linking inputs to error text; error text is plain `<p>` not associated; `window.prompt()` used in platform console (not accessible, not stylable); no skip-to-content; focus management on route change unverified; color-only status indicators in platform table.
- **Priority:** P2.

---

### TOS-024 — Platform console uses `window.prompt` and stores admin key in sessionStorage
- **Category:** Security / UX
- **Severity:** MEDIUM
- **Location:** `frontend/app/platform/page.js`.
- **Actual:** `extendTrial` uses `window.prompt`. The platform admin key lives in `sessionStorage` and is sent as a header from the browser — meaning the all-tenant master key is handled client-side and exposed to any XSS on that origin. This is a cross-tenant god key in the browser.
- **Recommendation:** Platform ops should be a separate authenticated app/service, not a browser page holding a shared master key. At minimum, make it a real login with its own accounts and short-lived tokens, server-side.
- **Priority:** P1 (for the security posture of the god key).

---

### TOS-025 — No responsive/mobile validation; tables overflow; no empty-state consistency
- **Category:** Responsive / UX
- **Severity:** LOW-MEDIUM
- **Actual:** Tables (`overflow-x-auto` in places, not all), the platform console, and dense dashboards are desktop-first; no verified mobile layout; empty states exist in some lists ("No invoices yet") but not consistently; loading states are ad hoc text ("Loading…") with no skeletons.
- **Priority:** P3.

---

### TOS-026 — `updateJob` allows closing a job with active candidates; no cascade/guard on delete
- **Category:** Data Integrity
- **Severity:** MEDIUM
- **Location:** `jobController.deleteJob`, `candidate`/`interview` refs.
- **Actual:** Deleting a job does not check for candidates/interviews referencing it → orphaned candidates pointing at a non-existent job (candidate list `populate('jobId')` then shows null). No soft delete.
- **Priority:** P2.

---

### TOS-027 — No concurrency control (optimistic locking) anywhere
- **Category:** Data Integrity
- **Severity:** LOW-MEDIUM
- **Actual:** Two admins editing the same company/employee/offer → last write wins, no version check. Mongoose `__v` not used for optimistic concurrency.
- **Priority:** P3.

---

### TOS-028 — Health check is shallow for dependencies beyond Mongo
- **Category:** Reliability
- **Severity:** LOW
- **Location:** `app.js /health`.
- **Actual:** Checks Mongo `readyState` only. Doesn't check Redis (if configured), SMTP, or Stripe reachability. Fine for a liveness probe; insufficient as readiness.
- **Priority:** P3.

---

### TOS-029 — No tests for frontend, and backend coverage still thin on webhooks (Stripe untested)
- **Category:** Test coverage
- **Severity:** MEDIUM
- **Actual:** 41 backend tests (good progress). Stripe webhook path has no tests (only Razorpay). No frontend tests at all; `frontend-build` only compiles.
- **Priority:** P2.

---

### TOS-030 — Terminology/consistency drift ("DMAG's TalentOS" vs "TalentOS"; payroll labels)
- **Category:** Product Consistency
- **Severity:** LOW
- **Actual:** Product name appears as "DMAG TalentOS", "DMAG's TalentOS", and "TalentOS". Nav lists "Salary Structures", "Payroll Runs" as separate links that both point to the same `#payroll` anchor. "Payslips" implies documents that don't exist.
- **Quick win?** Yes.
- **Priority:** P3.

---

## SCORES (/100)

| Dimension | Score | One-line justification |
|---|---:|---|
| **Overall Product** | **52** | Solid engineering skeleton, but critical security holes + missing HR lifecycle block production. |
| UI | 68 | Clean, consistent Tailwind system; desktop-only, no skeletons, some drift. |
| UX | 55 | Coherent shell, but nav-probing, weak search, `window.prompt`, thin guidance. |
| HR Domain | 40 | Recruiting + basic HR ops present; no exit, no documents, non-compliant payroll, naive leave. |
| Enterprise Readiness | 30 | No SSO/MFA, no RBAC granularity, no audit trail on approvals, god-key in browser. |
| Security | 35 | Good bcrypt/rate-limit/tenant-scoping foundation, but CSRF + mass assignment + platform key are critical. |
| Performance | 55 | Indexes are good; but nav N+1 probes, client-side search, no caching, live analytics aggregation. |
| Accessibility | 30 | Essentially unaddressed; legal risk for enterprise. |
| Reliability | 55 | Sentry/pino/health added; no error boundaries, no optimistic locking, shallow readiness. |
| Investor Demo Readiness | 62 | Demos well on happy path with seeded data; breaks under probing/scale. |
| Production Readiness | 38 | Not ready; P0/P1 list must clear first. |
| Technical Debt | 60 | Manageable debt; plain JS (no TS), `{...req.body}` everywhere, no validation layer. |

---

## TOP 25 CRITICAL ISSUES
1. Mass assignment via `{...req.body}` (TOS-001)
2. No CSRF protection on cookie auth (TOS-002)
3. Platform master key handled in browser (TOS-024)
4. Bulk/concurrent plan-limit bypass (TOS-003)
5. Broken offer→hire→employee workflow integrity (TOS-004)
6. No exit/offboarding lifecycle; terminated logins stay active (TOS-005)
7. Non-compliant payroll marketed as "Payroll" (TOS-008)
8. No document management / offer PDF / e-sign / KYC vault (TOS-018)
9. Validation errors return 500 not 400 (TOS-009)
10. Leave day math counts weekends/holidays; no overlap guard (TOS-007)
11. Interviewer not tenant-validated; conflict logic weak (TOS-006)
12. No audit trail on approvals/payroll (TOS-011)
13. AI endpoints unthrottled (cost/DoS) (TOS-021)
14. Resume upload: spoofable type, in-process parse of untrusted binaries (TOS-022)
15. GlobalSearch only searches first 50 rows (TOS-015)
16. Nav probing = N+1 requests and disappearing menu items (TOS-014)
17. Access token in localStorage (TOS-013)
18. Email verification not enforced (TOS-019)
19. Job delete orphans candidates/interviews (TOS-026)
20. Inconsistent list response shapes / missing totals (TOS-016)
21. No invite-by-email flow; credentials hand-delivered (TOS-020)
22. Status transitions unconstrained (offers/reimbursements) (TOS-010)
23. Accessibility essentially absent (TOS-023)
24. No optimistic locking / concurrent edit protection (TOS-027)
25. No frontend tests; Stripe webhook untested (TOS-029)

## TOP 50 IMPROVEMENTS (condensed)
Validation layer (Zod) · field allowlists · CSRF middleware · move platform ops to a real service with its own auth · atomic seat counters · offer/pipeline state machine · offboarding module · document vault + offer PDF + e-sign · statutory payroll or honest relabel · working-day leave engine using Holiday calendar · leave overlap detection · interviewer tenant validation + UTC scheduling · audit every approval · rate-limit AI + writes · magic-byte file validation + worker-based parsing · server-side unified search with text indexes · role-based static nav + capability flags · error boundaries + toast system · skeleton loaders · consistent list envelope with total · invite-by-email + set-password · enforce email verification · soft-delete + cascade guards · optimistic locking (`__v`) · readiness vs liveness probes · frontend test suite (Playwright) · Stripe webhook tests · a11y pass (labels, aria, focus, contrast, skip links) · responsive/mobile pass · empty-state + loading-state design system · notification center · bulk attendance + regularization · asset management · project/timesheet for staffing · client/vendor management for C2H · onboarding checklist with tasks · reporting engine · dashboards per role · data retention/GDPR delete-my-data · export scheduling · webhooks/API keys for integrations · SSO/SAML + SCIM · MFA · granular RBAC/custom roles · IP allowlisting · session device management UI · rate-limit headers surfaced in UI · currency/locale/i18n · timezone per user.

## MISSING ENTERPRISE FEATURES
SSO (SAML/OIDC), SCIM provisioning, MFA/2FA, granular/custom RBAC, IP allowlists, audit-trail export, data residency, GDPR/DPDP data-subject requests, DPA/compliance docs, uptime SLA + status page, sandbox environment, API keys + webhooks, admin delegation, approval chains/workflows, multi-entity/multi-country org, custom fields, bulk operations UI, notification center, in-app support.

## MISSING HR FEATURES
Offboarding/exit + F&F, document vault + e-sign, onboarding task checklists, org chart/reporting hierarchy, confirmation/probation, employee self-service profile edits with approval, benefits/insurance, asset allocation/return, timesheets, expense policy engine, leave accrual/carry-forward/encashment, comp-off, shift swap/roster, geo attendance, regularization, payslip PDFs, Form 16/statutory reports, background verification, referrals, headcount/budget planning.

## MISSING STAFFING FEATURES
Client & vendor master (only a `staffingMeta` blob exists), bench management, margin/markup tracking, C2H conversion tracking, submission/interview tracking per client, timesheets → client invoicing, PO/SOW management, rate cards, redeployment pipeline, compliance docs per client, multi-vendor payout.

## MISSING AI FEATURES
JD→candidate semantic matching (current is keyword overlap), resume ranking with embeddings, duplicate/dedup by fuzzy match, interview summary from notes, bias detection, auto-screening questions scoring, chatbot for employee FAQ, attrition prediction, anomaly detection on payroll/attendance, smart scheduling.

## MISSING ANALYTICS
Time-to-hire, source-of-hire, funnel conversion per stage, offer acceptance rate, recruiter productivity, attrition/retention, headcount trends, diversity metrics, leave/absence trends, payroll cost trends, cohort analysis, custom dashboards, drill-down, scheduled email reports.

## MISSING REPORTS
Statutory (PF/ESI/TDS/Form 16/PT), headcount, attrition, CTC register, leave balance register, attendance muster, reimbursement register, recruitment pipeline report, offer report, cost-to-company, scheduled/exportable report library (current export is 5 raw CSVs).

## MISSING AUTOMATION
Workflow engine (approvals), scheduled jobs (leave accrual, trial reminders, birthday/anniversary), auto-reminders (interview, document expiry, probation end), email templates, event triggers/webhooks, onboarding automation, escalation rules, SLA timers.

## MISSING INTEGRATIONS
Job boards (LinkedIn/Naukri/Indeed), calendar (Google/Outlook) for interviews, Slack/Teams, HRIS/payroll providers, accounting (QuickBooks/Tally/Zoho Books), background-check vendors, e-sign (DocuSign), assessment platforms, SSO IdPs, biometric attendance devices, SCIM directory.

## COMPETITIVE COMPARISON

| Capability | TalentOS today | Workday | SAP SuccessFactors | Darwinbox | Zoho People | BambooHR | Rippling | Freshteam |
|---|---|---|---|---|---|---|---|---|
| ATS/recruiting | Basic ✓ | ✓✓ | ✓✓ | ✓✓ | ✓ | ✓ | ✓ | ✓✓ |
| Core HR | Basic ✓ | ✓✓ | ✓✓ | ✓✓ | ✓✓ | ✓✓ | ✓✓ | ✓ |
| Payroll (statutory) | ✗ | ✓✓ | ✓✓ | ✓✓ (IN) | ✓ (IN) | ✓ (US) | ✓✓ | ✗ |
| Offboarding | ✗ | ✓✓ | ✓✓ | ✓✓ | ✓ | ✓ | ✓ | ✓ |
| Documents/e-sign | ✗ | ✓✓ | ✓✓ | ✓✓ | ✓ | ✓✓ | ✓ | ✓ |
| SSO/SCIM/MFA | ✗ | ✓✓ | ✓✓ | ✓✓ | ✓ | ✓ | ✓✓ | ✓ |
| Analytics/reports | Minimal | ✓✓ | ✓✓ | ✓✓ | ✓ | ✓ | ✓ | ✓ |
| Staffing/C2H | Blob only | partial | partial | partial | ✗ | ✗ | ✗ | ✗ |
| Integrations | ✗ | ✓✓ | ✓✓ | ✓✓ | ✓✓ | ✓✓ | ✓✓ | ✓ |
| Price/simplicity | ✓ (simple) | ✗ (complex) | ✗ | mid | ✓ | ✓✓ | mid | ✓✓ |

**Honest position:** TalentOS today competes with an early Freshteam/Zoho People *demo*, not the shipping products. Its only credible wedge is **staffing/C2H + simplicity + price** — which needs the staffing features actually built.

## WHAT WOULD MAKE TALENTOS STAND OUT
1. **Purpose-built staffing/C2H suite** (client/vendor, bench, margin, timesheet→invoice) — the incumbents treat this as an afterthought.
2. **AI-native recruiting** (embeddings-based matching, interview summarization, bias checks) done well and cheaply.
3. **Radical simplicity + fast onboarding** for SMB/staffing firms priced out of Workday/Darwinbox.
4. **India-first statutory payroll** paired with Razorpay, if you commit to compliance.
5. **Transparent, auditable approvals** as a first-class feature.

## ROADMAPS

### MVP (30 days) — "safe for the first paying customer"
- Clear all P0: mass-assignment allowlists + validation layer; CSRF/origin checks; take the platform god-key out of the browser; ValidationError→400.
- Fix offer→hire→employee workflow integrity + status enums.
- Relabel "Payroll" → "Salary Register" everywhere (copy).
- Atomic seat enforcement.
- Working-day leave calc + overlap guard using the Holiday calendar.
- Audit logging on all approvals; rate-limit AI + writes.
- Consistent list envelopes; ValidationError mapping; error boundary + toasts.

### Beta (90 days) — "credible for a 200-employee company"
- Offboarding module + login revocation + seat reclaim.
- Document vault + offer-letter PDF + e-sign (DocuSign/self-hosted).
- Invite-by-email + enforce email verification + set-own-password.
- Server-side unified search; role-based static nav; skeleton loaders.
- Reporting engine (leave register, attendance muster, CTC, pipeline).
- Notification center + scheduled reminders (trial, interview, probation).
- MFA; granular RBAC; frontend + Stripe webhook tests; a11y pass; responsive pass.
- Calendar + Slack/Teams + one job board integration.

### Enterprise (12 months) — "switch from Zoho/Freshteam/Darwinbox"
- SSO (SAML/OIDC) + SCIM; data residency; DPA; status page + SLA.
- Statutory payroll for target country (PF/ESI/TDS/Form 16) or certified partner.
- Full staffing/C2H suite (client/vendor, bench, margin, timesheet→invoice).
- Workflow/approval-chain engine; custom fields; multi-entity org.
- AI-native matching + attrition/anomaly analytics; custom dashboards.
- API keys + webhooks + public API; sandbox; SOC 2 Type II.

---

## "If I were the CTO preparing TalentOS for its first paying enterprise customer tomorrow, these are the exact changes I would make first"

In order, before I let a customer sign:

1. **Kill mass assignment today.** Add a `pick(allowedFields)` helper and replace every `{...req.body}` create and every `findOneAndUpdate(filter, req.body)` with explicit whitelists. This is a few hours across ~10 controllers and closes the single most dangerous class of bug in the app (TOS-001).
2. **Add an Origin/Referer check middleware on every state-changing route**, since the refresh cookie is `SameSite=None`. Ship a real CSRF token this week, the origin check tonight (TOS-002).
3. **Get the platform master key out of the browser.** Disable the `/platform` page and the shared-key header; move tenant ops behind a separate server-side admin with its own login. A god key in `sessionStorage` is indefensible in a security review (TOS-024).
4. **Map `ValidationError → 400`** in the global handler and add a validation layer. Right now every bad form looks like a 500; that alone will tank the first demo (TOS-009).
5. **Relabel "Payroll" to "Salary Register / Payroll Inputs"** across UI and marketing until statutory compliance exists. This is a one-hour copy change that removes real legal/reputational liability (TOS-008).
6. **Fix the recruiting workflow integrity**: validate offer/reimbursement/leave status enums, make offer-accept advance the candidate, and require Hired state before employee conversion. The core loop must be trustworthy (TOS-004, TOS-010).
7. **Make seat enforcement atomic** so paid limits actually hold — this is your revenue model (TOS-003).
8. **Working-day leave + overlap guard** wired to the existing Holiday calendar — wrong balances destroy HR trust fastest (TOS-007).
9. **Audit-log every approval and payroll run**, and **rate-limit the AI endpoints** before someone runs up your OpenAI bill (TOS-011, TOS-021).
10. **Write down what's NOT ready** (offboarding, documents, statutory payroll, SSO) and say so honestly in the sales conversation. Selling capabilities that don't exist is worse than a smaller honest scope.

Everything above the line in "MVP (30 days)" is the real gate. The codebase is good enough that this is achievable — but shipping it as-is to an enterprise buyer tomorrow would be a mistake.
