# TalentOS — Phase 1: Functional Certification

**Phase:** 1 — Prove every feature works by execution.
**Date:** 2026-07-23
**Basis:** [APPLICATION-INVENTORY.md](APPLICATION-INVENTORY.md) (Phase 0)
**Exit criterion:** no broken functionality.

## Method

Three execution tracks against a live stack (Express + in-memory MongoDB replica set + Next.js). Nothing was accepted as working without a request/response or a browser interaction proving it.

| Track | What it did | Assertions |
|---|---:|---:|
| **1A — Workflows (API)** | Every business workflow start-to-finish, using paths and payloads taken from the Phase 0 route table and the actual Zod schemas | 86 |
| **1B — UI sweep** | 14 pages: clicked 53 of 78 buttons, exercised 15 selects, filled every visible input, uploaded 4 file types | per-page error capture |
| **1C — Resilience** | Refresh ×13 pages, back/forward chains, triple-click, API abort, offline, 1.5 s-latency, session expiry, signed-out deep links, downloads | 30 |

**Discipline applied.** The first workflow run reported **21 failures**. On investigation **20 were my harness's fault** — wrong paths (`GET /jobs/:id` and `GET /employees/:id` do not exist; the funnel report is `recruitment-funnel`, not `funnel`), wrong payload keys, and invalid state transitions that the product was right to reject. Those were corrected against the real route table and re-run rather than reported. Only defects that survived a corrected, repeatable test appear below.

---

## Findings — all fixed and verified

### P1-003 · Every report CSV export was broken · **HIGH** · FIXED
- **Proven by:** clicking all 3 "Export CSV" buttons on `/dashboard/reports` — `401` on every request, **0 downloads**, "Export failed" shown to the user.
  ```
  401 /api/reports/recruitment-funnel?format=csv
  401 /api/reports/headcount?format=csv
  401 /api/reports/attrition?format=csv
  ```
- **Root cause:** `reports/page.js` read `localStorage.getItem("token")` — a leftover from before the access token moved into memory (TOS-013). That returns `null`, so every export went out with no `Authorization` header. The `auth` middleware accepts **only** `Bearer` (no cookie fallback), so all three 401'd. This was the **only** remaining `localStorage.getItem("token")` in the codebase.
- **Fix:** use the existing `apiDownloadBlob()` helper, which attaches the in-memory token and retries once after a silent refresh.
- **Verified:** 3/3 → `200`, 3 downloads, no error banner.

### P1-005 · Form errors failed silently on 10 handlers · **HIGH** · FIXED
- **Proven by:** the UI sweep raised uncaught `Error: Validation failed` page errors on `/dashboard/hr` and `/dashboard/recruiter` when forms were submitted with data the API rejected.
- **Root cause:** 10 mutation handlers (`createReimbursement`, `updateReimbursementStatus`, `createHoliday`, `deleteHoliday`, `assignShift`, `createJob`, `createInterview`, `markInterviewStatus`, `createOffer`, `markOfferStatus`) called `apiRequest` with **no `try`/`catch`**. On any 4xx the promise rejected unhandled: the user clicked Save, **nothing happened, and no message was ever shown**.
- **Fix:** each handler body wrapped in `try`/`catch` that routes the API message into the existing `setFeedback` banner.
- **Verified:** page errors across all 14 pages went **from 3 to 0**; a deliberately invalid holiday submission now shows an error instead of failing silently.

### P1-004 · A brief API outage logged users out · **MEDIUM** · FIXED
- **Proven by:** aborting all `/api/**` requests — the app redirected to `/login` and showed the sign-in form, indistinguishable from session expiry.
- **Root cause:** `refreshSession()` returned `null` both for a genuine `401` and for a thrown `fetch` (offline / connection refused). `AuthGuard` treated both identically: `clearSession()` + redirect. A transient blip therefore **discarded a still-valid refresh cookie** and stranded the user.
- **Fix:** `lib/api.js` now records whether the last refresh failed for network reasons (`lastRefreshFailedFromNetwork()`), leaving `refreshSession`'s `token|null` contract untouched for every other caller. `AuthGuard` shows a "Can't reach the server — you are still signed in" panel with a **Retry** button instead of destroying the session.
- **Verified:** outage keeps the user on the page, shows the message and Retry; clicking Retry restores the dashboard.

### P1-001 · `/reports/metrics?format=csv` returned JSON · **MEDIUM** · FIXED
- **Proven by:** all five reports requested with `?format=csv` — four returned `text/csv`, `metrics` returned `application/json`.
- **Root cause:** `metricsSummary` called `res.json()` directly instead of the shared `sendReport()` helper the other four use, so the query parameter was silently ignored.
- **Fix:** CSV branch emitting Metric/Value pairs. The **flat JSON shape was deliberately preserved** — the reports dashboard reads `metrics.avgTimeToHireDays` and friends directly, so wrapping it in `{report, rows}` would have broken the page. A regression test pins that shape.
- **Verified:** 5/5 reports return `text/csv`; JSON shape unchanged.

---

## Certified working (proved, not assumed)

**Workflows — 86 assertions, all passing after harness correction:**

| Workflow | Evidence |
|---|---|
| Tenant onboarding | signup → 201, profile readable, onboarding completes, admin re-login works |
| Recruiting | job → candidate → pipeline `Applied→Screening→Interview→Offer→Hired` → interview → offer → **offer PDF** → convert to employee |
| **State machines** | Skipping a pipeline stage is rejected; a backward move `Hired→Applied` is rejected; `Draft→Accepted` is rejected while `Draft→Sent→Accepted` succeeds |
| Employee lifecycle | create → manager assignment → direct reports → onboarding task → complete → offboard |
| Leave | request → approve → balance |
| Attendance | single mark, bulk mark, per-employee read |
| Reimbursement | submit → approve |
| Payroll | basic run → mark paid; statutory run → payslip → **finalize → PDF**; **PF/ESI/PT/TDS registers all download** |
| Payroll (advanced) | components, bonus, salary revision, revision history |
| Staffing / C2H | client → submission → placement (**margin = 5000−3500 = 1500 verified**) → timesheet → approve → **invoice generated from timesheet** → invoice status |
| **Approval chain** | 2-step HR→Admin chain: leave stays Pending; **HR sees step 1 and Admin does not**; after HR approves, Admin sees step 2; after both, the leave finalises to Approved |
| Reports | 5 reports, JSON + CSV |
| Exports | employees, candidates, payroll, leaves CSV |
| Compliance | audit logs, activity logs, GDPR export, GDPR erase, admin password reset |
| Security | MFA setup, API key issue → **public API v1 authenticates with it**, webhook registration, billing state/usage |

**Resilience — 30 assertions:**

- Hard refresh survives on **all 13** dashboard pages
- Back and forward navigate correctly across a 4-page chain
- Triple-clicking "Add client" fires **exactly 1** POST
- API abort no longer white-screens *or* logs out
- Offline reload does not hang; the app recovers when the network returns
- A 1.5 s-latency API still renders a loading cue
- Expired session redirects to `/login`; signed-out deep links to `/payroll`, `/security`, `/staffing` all redirect
- **Session durability measured directly:** 15 sequential hard reloads + 12 navigations = **27 `/auth/refresh` calls, all 200, never logged out**

**Uploads:** PDF, TXT and PNG accepted (`201`, "Document uploaded.", visible in the list); `.exe` correctly rejected (`400`).

**UI sweep:** 53 buttons clicked and 15 selects exercised across 14 pages — **0 crashes, 0 logouts, 0 unexpected 5xx**.

---

## Reported as *not* defects

| Observation | Why it is not a defect |
|---|---|
| `503` on `/billing/checkout/{stripe,razorpay}` and `/billing/portal/stripe` | Deliberate and correctly messaged: *"Stripe is not configured (STRIPE_SECRET_KEY missing)"*. No payment keys exist in the test environment. |
| "Repeated refresh logs users out" (first resilience run) | **Disproven.** The isolation test above showed 27/27 refreshes returning 200. The original run had a fixed 800 ms wait racing Next dev's first-route compile. Spec hardened to poll for a settled state. |
| "Document uploads fire no request" (first upload run) | **Disproven.** My selector `/upload/i` matched the wrong control. With `/^upload$/i` every supported type uploads correctly. |
| `GET /jobs/:id`, `GET /employees/:id` returning 404 | Those endpoints **do not exist** in the route table — a design gap noted in Phase 0, not a regression. Nothing in the UI needs them. |

---

## Observation carried to Phase 2 (security)

`payrollAdvancedRoutes.js` has **no `validate()` middleware on any of its 4 routes**, and the controller does `PayrollComponent.create({ ...req.body, companyId })` / `Bonus.create({ ...req.body, ... })`. The spread is the same mass-assignment shape TOS-001 removed elsewhere. Direct probing showed `companyId` **cannot** be overridden (the controller sets it after the spread), so there is no confirmed tenant-escape today — but the route is unvalidated and other fields are unconstrained. **Logged for Phase 2, not claimed as an exploit.**

---

## Test assets added

| Asset | Contents |
|---|---|
| `frontend/e2e/functional.spec.js` **(new)** | 5 tests pinning P1-003 (all exports download), P1-005 (no silent form failure), uploads (types accepted / `.exe` rejected), P1-004 (outage keeps session + Retry), and refresh/back/forward durability |
| `backend/tests/qa-audit-hardening.test.js` **(extended)** | +6 tests: all five reports honour `?format=csv`, plus a guard that the metrics JSON stays flat for the dashboard |

**Regression:** backend **127/127** (16 suites) · frontend E2E **17/17** · `tsc --noEmit` clean · production build clean.

---

## Exit statement

**Exit criterion met for everything reachable through the product.** Every workflow, CRUD operation, validation, state machine, upload, download, and resilience scenario was executed; four defects were found, fixed, and pinned with tests.

Two limits on that claim, stated plainly:

1. **Coverage is scoped to what the UI can reach.** Phase 0 found **33 endpoints with no user interface** — including leave approval, job edit/delete, and the staffing submission → timesheet-approval → invoicing chain. Phase 1 exercised those **via the API** and they work correctly, but a user cannot reach them. They are not broken; they are **unreachable**, and that remains the largest open item.
2. **Payment checkout was not exercised end-to-end** because no Stripe/Razorpay keys exist in this environment. The failure path is correct; the success path is unproven.
