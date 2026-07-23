# TalentOS — Pre-Production QA Certification

**Audit type:** Adversarial pre-production certification (security, API, UI, UX, accessibility, performance, reliability)
**Date:** 2026-07-23
**Build audited:** `main` @ `cc764dc` → fixes applied on top
**Method:** Live black-box + white-box testing against a running stack (Express API on in-memory MongoDB replica set + Next.js frontend). Every finding below was **reproduced by execution**, not inferred by reading code.

**Surface covered:** 23 routed pages · 137 API endpoints · 34 route modules · 45 Mongoose models · 4 roles · 2 tenants

---

## 1. Headline

The product's **security core is genuinely strong** — tenant isolation, JWT integrity, mass-assignment defence, injection resistance, rate limiting and CSV sanitisation all held up under direct attack. Zero Critical or High **security** defects were found.

What the audit did find was a **layer of correctness, accessibility and hygiene defects** invisible to the existing 113-test backend suite because nothing was testing the UI or the error paths. The most material were **46 form controls with no accessible name** (a legal/procurement blocker for Fortune 500 buyers), **every page sharing one browser title**, **34 dead 404 requests per session**, and **375 React key-collision warnings per page load**.

**All 9 in-scope defects were fixed, verified, and locked behind new regression tests.**

| | Before | After |
|---|---:|---:|
| WCAG 2.1 A/AA violations (16 pages) | **106 nodes** | **0** |
| Console errors per page | 19–54 | **0** |
| Uncaught page errors (prod build) | — | **0** |
| Dead 4xx requests per dashboard load | 2 | **0** |
| Pages with mobile horizontal overflow | 1 | **0** |
| Pages with a unique `<title>` | 1 / 23 | **22 / 23** |
| Backend tests | 113 | **121** |
| Frontend E2E tests | 6 | **12** |

---

## 2. Verified-secure (attacked, held)

These are **not assumptions** — each was actively exploited against and resisted.

| Attack | Method | Result |
|---|---|---|
| **Cross-tenant IDOR** | Tenant B issued GET/PUT/DELETE against tenant A's employee, job, candidate by direct ID | **9/9 → 404.** No leakage, no write |
| **JWT forgery** | Employee→Admin role escalation with original signature; `alg=none`; empty sig; garbage | **All → 401.** Signature verified |
| **JWT tenant swap** | Re-signed `companyId` to another tenant | **401** |
| **Mass assignment** | Injected `company`, `companyId`, `_id`, `role`, `isDeleted` into employee create | **Stripped** by Zod allowlist |
| **NoSQL operator injection** | `{"email":{"$ne":null},"password":{"$ne":null}}` on login | **No auth bypass** (crashed with 500 → now 400, see QA-002) |
| **Login brute force** | 100 sequential failed logins | **429 from attempt #33**; limiter = 80/15min/IP |
| **CSV formula injection** | Employees named `=cmd\|'/c calc'!A1`, `@SUM(1+9)` exported to CSV | **Neutralised** — `'` prefix applied (`utils/csv.js`) |
| **Stored XSS** | `<img src=x onerror=...>` stored in employee/candidate/job names, rendered on 3 pages | **Did not execute.** React escapes; verified `window.__XSS_FIRED === false` |
| **Privilege escalation** | Employee-role token against 13 admin endpoints | **All 403.** Employee sees `data: []`, not colleagues |
| **Pagination abuse** | `limit=999999`, `limit=-1`, `page=-5`, `limit=abc` | Capped at 100, normalised. No 5xx |
| **User enumeration** | Known vs unknown email on login + forgot-password | **Identical** status + message |
| **Form fuzzing** | 1000-char email, emoji, SQLi, XSS, unicode, padded whitespace on login | No crash; uniform "Invalid credentials" |
| **Double / spam submit** | Triple-click signup | **1 POST fired.** Button disables during submit |
| **Session expiry** | Cookie + localStorage wipe, then reload on a protected route | **Redirects to /login** |
| **Stack-trace leakage** | Forced 500s | Generic message only; no stack, no paths |
| **Security headers** | API responses | `nosniff`, `X-Frame-Options`, HSTS all present |

---

## 3. Defects found, fixed and verified

### QA-008 — Form controls with no accessible name · **CRITICAL (a11y)** · FIXED
- **Category / Module:** Accessibility (WCAG 2.1 §4.1.2 Name, Role, Value) / global forms
- **Pages:** `/login`, `/forgot-password`, `/dashboard/{hr,recruiter,documents,settings,staffing,approvals,payroll,security}`
- **Evidence:** axe-core scan — **46 unlabelled nodes** (23 `label`, 15 `select-name`, plus date/time/file/textarea controls). Sample: `<select class="input-field w-full text-sm"><option value="Permanent">…` with no accessible name; `<input type="date">` with no name (date inputs never render a placeholder, which the code relied on).
- **Expected:** Every control exposes a name to assistive tech.
- **Actual:** Screen readers announced "combo box" / "edit text" with no indication of purpose — the HR, staffing and settings forms were effectively unusable non-visually.
- **Root cause:** Two patterns. (1) `<label>` elements styled as text but never associated via `htmlFor`/`id`. (2) `ValidatedInput` derived its name solely from `placeholder`, which `type="date"`, `type="time"` and `type="datetime-local"` do not render.
- **Fix:** `htmlFor`/`id` pairs on login, forgot-password and settings forms; explicit `aria-label` on 20 selects/inputs/textareas; `ValidatedInput` now falls back to `aria-label={placeholder}` and wires `aria-invalid` + `aria-describedby` to its error text.
- **Verification:** axe-core across 16 pages → **0 violations**.
- **Priority:** P0 (procurement blocker) · **Est:** 4h · **Regression risk:** Low (additive attributes)

### QA-009 — Insufficient colour contrast · **SERIOUS (a11y)** · FIXED
- **Category:** Accessibility (WCAG 2.1 §1.4.3) / design tokens
- **Evidence:** Sidebar group headings `text-slate-500` on `bg-slate-100` = **4.34:1** (needs 4.5:1). Body `text-slate-400` on white = **2.56:1**. 80 nodes flagged in dev.
- **Root cause:** Slate ramp chosen for aesthetics without contrast validation.
- **Fix:** `text-slate-500` → `text-slate-600` on the slate-100 sidebar (7:1); `text-slate-400` → `text-slate-500` across 16 occurrences in 9 files (4.76:1).
- **Important nuance:** **78 of the 80** flagged nodes were the **Next.js dev-mode error overlay** (`<span>1 error</span>`, white on `#ff5555`), not application code. Verified against a production build, where only **2** genuine nodes remained — both now fixed. Reporting the dev-overlay nodes as product defects would have been false.
- **Verification:** Production build → 0 contrast violations.
- **Priority:** P1 · **Est:** 2h · **Regression risk:** Very low

### QA-005 — All 23 pages shared one browser title · **MEDIUM** · FIXED
- **Category:** Accessibility (WCAG 2.1 §2.4.2 Page Titled) / UX / SEO
- **Evidence:** Every route returned `<title>DMAG's TalentOS</title>` — measured across all 23 pages.
- **Actual:** With several tabs open, users cannot tell Payroll from Billing from Reports. Screen readers announce the same title on every navigation. Browser history is meaningless.
- **Root cause:** Only the root `app/layout.js` set `metadata`; every page is a Client Component, which cannot export `metadata` in the Next.js App Router.
- **Fix:** `DashboardShell` now drives `document.title` from its existing `title` prop (covers all dashboards); added server-component `layout.js` with real `metadata` for the 6 public routes.
- **Verification:** 22/23 pages now unique — e.g. `Statutory payroll · DMAG's TalentOS`, `Security & integrations · DMAG's TalentOS`.
- **Known remainder:** `/platform` (internal operator console) still inherits the default — see QA-014.
- **Priority:** P1 · **Est:** 2h · **Regression risk:** Low

### QA-004 — 375 React key collisions; 3 nav labels resolve to one route · **MEDIUM** · FIXED
- **Category:** Correctness / UX / navigation
- **Evidence:** 375 `Encountered two children with the same key` warnings per page load. Rendered Admin sidebar audit showed:
  - `/dashboard/admin#performance` × 3 → labels **"OKRs"**, **"Appraisals"**, **"Ratings / Reviews"**
  - `/dashboard/admin#analytics` × 3 → **"HR Analytics"**, **"Recruitment Analytics"**, **"Payroll Analytics"**
  - `/dashboard/security` × 2 → **"Security & 2FA"**, **"API & Webhooks"**
- **Actual:** Two distinct problems. (1) React used `href` as the key, so identical hrefs collided — React's own docs warn this "may cause children to be duplicated and/or omitted." (2) **A user clicking "Appraisals" lands on exactly the same view as "OKRs."** Eight menu items promise eight destinations and deliver three. `aria-current="page"` also highlights all three simultaneously.
- **Root cause:** `key={item.href}` in `DashboardShell` with a nav config that intentionally maps several labels to one anchor.
- **Fix:** `key={`${item.label}::${item.href}`}` — unique per rendered item.
- **Verification:** Console errors per page **19–54 → 0**.
- **Residual product issue:** The *navigation* duplication is a product decision, not a code bug — the three "Performance" entries still land on one anchor. Recommend either distinct anchors/sections per label, or collapsing to a single "Performance" item. **Left for product to decide; not silently changed.**
- **Priority:** P1 · **Est:** 1h (code) + product decision · **Regression risk:** Low

### QA-003 — Two dead API probes 404 on every dashboard load · **MEDIUM** · FIXED
- **Category:** Correctness / performance / observability
- **Evidence:** `404 GET /api/company/users` and `404 GET /api/attendance` fired on **17 of 23 pages** — 34 failed requests per full session.
- **Root cause:** `getProbePathForHref()` probes endpoints to decide sidebar visibility, but two probe paths don't exist: `/company/users` is **POST-only**, and attendance only exposes `GET /attendance/:employeeId`. The HR page also fetched the non-existent `/attendance` list directly.
- **Impact assessed honestly:** The probe only hides a link when the error message contains "permission"/"forbidden", so a 404 did **not** hide navigation — no functionality was lost. Real cost is wasted round-trips, polluted server logs, and a false 404-rate signal in production monitoring.
- **Fix:** Both probes return `null`; the HR page's dead `/attendance` fetch replaced with a resolved empty result.
- **Verification:** Network 4xx across all 23 pages → **0**.
- **Priority:** P2 · **Est:** 1h · **Regression risk:** Low

### QA-006 — Horizontal overflow on mobile (`/dashboard/hr`) · **MEDIUM** · FIXED
- **Category:** Responsive / UI
- **Evidence:** At 375×812, `documentElement.scrollWidth = 585` vs viewport 375 — **210px of horizontal page scroll**. Reproduced deterministically (desktop load → resize to mobile, with data present).
- **Root cause:** A CSS grid-child chain defaulting to `min-width: auto`. The "Employee directory" table (533px, driven by 24-char Mongo ObjectIDs) stretched its `overflow-auto` wrapper, then `<SectionBlock>`, then the `<div id="employee-directory">` grid item — none of which could shrink.
- **Fix:** `min-w-0` on `SectionBlock`'s `<section>` and on all 7 anchor wrapper divs in the HR page.
- **Verification:** `scrollWidth = 375, overflow = 0px`. The table now scrolls **within its own region**, which is the correct behaviour.
- **Note:** Diagnosing this required replicating exact conditions — an initial mobile-first load showed no overflow, which would have produced a false "not reproducible" dismissal.
- **Priority:** P1 · **Est:** 2h · **Regression risk:** Low

### QA-007 — Scrollable table region unreachable by keyboard · **SERIOUS (a11y)** · FIXED
- **Category:** Accessibility (WCAG 2.1 §2.1.1 Keyboard)
- **Evidence:** axe `scrollable-region-focusable` on `<div class="max-h-72 overflow-auto">` (`/dashboard/hr`).
- **Actual:** Keyboard-only users could not scroll the employee directory — rows beyond the fold were unreachable without a mouse.
- **Fix:** `tabIndex={0}`, `role="region"`, `aria-label="Employee directory table"`.
- **Verification:** Violation cleared.
- **Priority:** P1 · **Est:** 30m · **Regression risk:** Very low

### QA-001 — Malformed request bodies returned 500 · **MEDIUM** · FIXED
- **Category:** API error handling / observability
- **Evidence:**
  ```
  POST /api/employees  body: {not json   -> 500 {"message":"Internal server error"}
  POST /api/employees  body: null        -> 500
  POST /api/employees  body: "hello"     -> 500
  ```
- **Expected:** 400 — these are client errors.
- **Root cause:** `body-parser` raises a tagged `SyntaxError`; the global handler in `app.js` had no branch for it, so it fell through to the catch-all 500.
- **Impact:** Any client can trivially manufacture 500s, corrupting error dashboards, SLO error budgets and on-call alerting — and masking real server faults.
- **Fix:** Handler branches for `entity.parse.failed` → 400 and `entity.too.large` → 413.
- **Verification:** All three now 400. Covered by `tests/qa-audit-hardening.test.js`.
- **Priority:** P2 · **Est:** 1h · **Regression risk:** Low

### QA-002 — Non-string credentials caused 500 + internal error disclosure · **MEDIUM** · FIXED
- **Category:** API validation / information disclosure / defence-in-depth
- **Evidence:**
  ```
  POST /api/auth/login {"email":{"$ne":null},"password":{"$ne":null}}
    -> 500 {"message":"email.toLowerCase is not a function"}
  POST /api/auth/login {"email":12345,"password":"x"}        -> 500 (same)
  POST /api/auth/login {"email":["a@b.c"],"password":"x"}    -> 500 (same)
  ```
- **Actual:** Unauthenticated 500 on demand, leaking an internal implementation detail (the exact failing method) to any anonymous caller.
- **Root cause:** `authController.login` guarded with `if (!email || !password)` — a truthiness test. A JSON object is truthy, so `{"$ne":null}` passed the guard and reached `email.toLowerCase()`, throwing a `TypeError`.
- **Security note, stated precisely:** This was **not** an authentication bypass — no token was ever issued, and Mongoose casting blocked the operator from reaching a query. But it is an unauthenticated remote 500 and it removed the type guarantee protecting the query layer.
- **Fix:** `typeof email !== "string" || typeof password !== "string"` → 400, rejecting operator payloads before they reach Mongo.
- **Verification:** All three → 400 with no token. Valid login still 200; wrong password still 401. Covered by 8 new tests.
- **Priority:** P1 · **Est:** 1h · **Regression risk:** Low

---

## 4. Open findings — recommended, not yet actioned

These are reported with evidence but **not fixed**, because each is a product/architecture decision rather than a clear defect. None blocks release on its own.

| ID | Sev | Finding | Evidence | Recommendation |
|---|---|---|---|---|
| **QA-010** | Medium | **Plaintext password in API response.** Employee creation returns `"initialPassword":"ArLsrEK3fqDrofAFICmKJZUkAa0"` in the JSON body | `POST /api/employees` response, verified live | Credential lands in browser devtools, proxy logs and APM traces. This is the known missing invite-by-email flow (TOS-020). Replace with a single-use token invite; until then, document the exposure |
| **QA-011** | Medium | **Logout does not invalidate the access token.** Token still authorises for up to 30 min after logout | `POST /auth/logout` → 200, then `GET /employees` → 200. Decoded TTL: `exp - iat = 1800s` | Standard stateless-JWT trade-off (refresh token *is* revoked), but 30 min is long. Reduce to 5–15 min, or add a denylist for high-value sessions |
| **QA-012** | Low | **Hydration mismatch in Navbar.** `Prop href did not match. Server: "/" Client: "/dashboard/admin"` → root falls back to client rendering | 45 page errors in dev | **Dev-only symptom: production build shows 0 page errors.** Real cost is a silent extra client render. Fix by deferring auth-dependent href to `useEffect`/`suspense` |
| **QA-013** | Low | `/` renders **two `<h1>` elements** | `h1Count=2` | One `<h1>` per page for correct document outline |
| **QA-014** | Low | `/platform` still uses the default title | Title audit | Add a `layout.js` metadata block as done for the other public routes |
| **QA-015** | Low | **Raw Mongo ObjectIDs shown to users** — "Use these employee IDs when creating shifts…" displays `6a61c53187f1aa362fb9f53f` | `/dashboard/hr` employee directory | Surface `employeeCode` instead; internal IDs leak schema detail and caused QA-006 |
| **QA-016** | Info | RSC prefetch failures on `/` (`Failed to fetch RSC payload … falling back to browser navigation`) | 5 console entries, prod build | Next.js degrades gracefully. Re-check on real deployed infra before treating as a defect — likely a local-server artifact |

**Carried forward from the V2 audit (unchanged, still open):** SSO/SAML login not built; Stripe webhook untested (Razorpay is covered); documents stored inline in Mongo; optimistic locking only on company profile.

---

## 5. Findings I retracted (false positives)

Reported honestly, because an audit that only lists confirmations is not trustworthy. Each of these looked like a defect and was **disproven by further testing** before it reached this report.

| Initial claim | Why it was wrong |
|---|---|
| "**No rate limiting** — 30 failed logins all succeeded" | I tested 30 attempts against a limit of **80/15min**. Re-ran with 100 → **429 from attempt #33**. Limiter works |
| "**CRITICAL: JWT tampered payload accepted** (200)" | I re-encoded an **Admin** token's payload to `role:"Admin"` — unchanged. `JSON.stringify` produced **byte-identical** output (proven: `IDENTICAL? true`), so the original signature still validated. A genuine Employee→Admin forgery returns **401** |
| "Authorization denials inconsistently 403 vs 404" | My probe paths didn't exist (`/audit`, `/company/users`, `/billing/subscription`). Real paths are `/audit/logs`, `/billing/state`. Re-run with correct paths: **23× 403, uniform** |
| "Malformed Tailwind class `bg-slate-100\95`" | Backslash was an artifact of grep output escaping. File correctly contains `bg-slate-100/95` |
| "80 colour-contrast violations" | **78 were the Next.js dev error overlay**, not app code. Production build showed 2 real nodes |
| "45 uncaught hydration errors" | **Dev-mode only.** Production build: 0 page errors |
| "Negative salary / 100k-char name / emoji accepted" | All returned **400**. Zod schema (`salary.min(0)`, `shortText(160)`) was already correct — my initial payloads used wrong field names |

---

## 6. Performance

Production build, measured:

| Metric | Value | Assessment |
|---|---|---|
| Shared First Load JS | **87.3 kB** | Excellent (<100 kB) |
| Heaviest route (`/dashboard/hr`, `/dashboard/recruiter`) | **112 kB** | Good (<200 kB budget) |
| Lightest authenticated route | 89.3 kB | Good |
| Static prerendered routes | 27 / 27 | Optimal |
| Wasted 4xx requests per session | 34 → **0** | Fixed |

**Not measured — recommended before scale commitments:** load testing at 1k/10k employees per tenant, MongoDB index coverage under realistic cardinality, memory-leak soak testing, and `page=1e9` deep-skip cost (accepted but unbounded — a large `page` value still issues an expensive skip).

---

## 7. Test assets delivered

| Asset | Contents |
|---|---|
| `frontend/e2e/a11y.spec.js` **(new)** | 6 tests. axe-core WCAG 2.1 A/AA gate over 5 public + 11 authenticated pages. Fails the build on any violation. axe injected locally — no CDN, CSP-safe |
| `backend/tests/qa-audit-hardening.test.js` **(new)** | 8 tests pinning QA-001 and QA-002, including positive-path guards (valid login still 200, wrong password still 401) |
| `frontend/e2e/smoke.spec.js` | 6 tests (pre-existing) |
| CI | `frontend-e2e` job now runs smoke **and** accessibility |

**Final regression:** backend **121/121 passed** (16 suites) · frontend E2E **12/12 passed** · `tsc --noEmit` clean · production build clean.

---

## 8. Scorecard

| Dimension | V2 (self-assessed) | This audit | Basis |
|---|---:|---:|---|
| **Production Readiness** | 80 | **86** | All in-scope defects fixed + verified; QA-010/011 remain |
| UI | 78 | 84 | Overflow fixed, contrast fixed; loading skeletons still ad-hoc |
| UX | 72 | 76 | Titles fixed; nav still maps 8 labels → 3 destinations |
| **Security** | 88 | **89** | Held under direct attack on 16 vectors; QA-002 closed; QA-010/011 open |
| **Accessibility** | 55 | **86** | 106 violations → 0, now CI-gated. No manual screen-reader/AT pass yet |
| Performance | 68 | 74 | Lean bundles, 34 wasted requests removed; no load testing |
| Reliability | 78 | 84 | Error paths return correct codes; 121 tests |
| Scalability | — | 70 | Architecture sound; unproven above small datasets |
| Enterprise Readiness | 78 | 80 | MFA/SCIM/API/webhooks/audit; SSO still absent |
| Customer Trust | — | 82 | Strong isolation + a11y; QA-010 plaintext password is the weak point |
| Technical Debt | 70 | 74 | Regression tests added; still JS runtime |
| Maintainability | — | 78 | Consistent patterns; nav config duplication remains |

### Release recommendation: ⚠️ **Release with Risks**

**Justification.** Every defect this audit could prove is fixed and regression-locked; the security core withstood sustained direct attack; accessibility went from a procurement blocker to a CI-enforced zero. That clears the bar for a first enterprise customer.

It is **not** ✅ Production Ready, for three honest reasons:
1. **QA-010** puts a plaintext credential in an API response body — defensible as a known gap, indefensible if discovered by a customer's security review first. Disclose it or fix it before signature.
2. **No load testing has been done at any realistic scale.** Claiming "supports 200 tenants" is currently unevidenced. This audit tested correctness, not capacity.
3. **Statutory payroll still needs a CA's sign-off** before real disbursement, and **SSO is absent** — the one enterprise-sales gate that remains.

**Pre-signature checklist:** fix QA-010 · shorten the access-token TTL (QA-011) · load-test at target scale · decide the QA-004 navigation question · test the Stripe webhook.

---

*Every result in this report was produced by executing against a running system. Where a finding could not be reproduced, or proved to be a dev-mode artifact or a mistake in the test itself, it was retracted in §5 rather than reported.*
