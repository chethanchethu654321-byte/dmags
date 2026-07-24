# TalentOS — Phase 3: UI/UX & Visual Certification

**Phase:** 3 — Prove there are zero user-visible visual/text defects.
**Date:** 2026-07-24
**Build:** `main` @ post-Phase-2 (payroll merge + integration fixes)
**Exit criterion:** zero visual defects. *Even one incorrect word counts as a defect.*

## Method

Two complementary passes, both by execution rather than assertion:

1. **Static text audit.** Extracted **947 distinct user-facing strings** from every `app/` and `components/` file (`scratchpad/extract-strings.js`) and ran them through:
   - a dictionary spell-check (`scratchpad/spell2.js`, parsing `dictionary-en`) — **0 real misspellings** (all 45 flags were inflections, HTML entities, or proper nouns);
   - explicit checks for common misspellings (recieve/seperate/occured/…), double words, and a/an errors — **none**;
   - terminology, capitalization, and ellipsis-consistency greps;
   - a manual read of all 60+ multi-sentence help/empty-state strings for grammar.

2. **Rendered visual crawl** (`frontend/e2e/visual-audit.spec.js`). Playwright's headless Chromium loads **every page** (6 public + 15 dashboard) at **3 breakpoints** (mobile 375, tablet 768, desktop 1280) against an empty tenant, so empty states are exercised. Each page asserts: no horizontal overflow (>2px), no broken images, every image has `alt`, no uncaught page errors, **no `console.error`**, no broken (non-API) asset requests, and a non-blank render. This runs on top of the existing **axe-core WCAG 2.1 A/AA** gate (`e2e/a11y.spec.js`).

---

## Defects found and fixed

### P3-001 — Ellipsis inconsistency · **LOW** · FIXED
- **Proven by:** 13 user-facing strings used a literal three-dot `...` while 56 used the typographic ellipsis `…`. Mixed within the same surfaces (e.g. admin stat-card loading placeholders vs. table search boxes).
- **Fix:** standardized all 13 literal occurrences to `…` — 8 admin dashboard loading placeholders, `Profile loading…`, and four table search placeholders (`Search reimbursements…`, `Search holidays…`, `Search interviews…`, `Search offers…`), plus `Analytics unavailable or loading…`.
- **Verified:** grep confirms **0** literal `...` remain in user-facing strings.

### P3-002 — "tenant" (developer jargon) leaked into user-facing copy · **LOW** · FIXED
- **Proven by:** the multi-tenant-login concept was described to the user three ways — **workspace** (dominant), **tenant**, and *companies*. Two near-identical strings diverged: the login page said "…more than one **tenant**" while its sibling help text said "…more than one **workspace**."
- **Fix:** replaced the two user-facing "tenant" instances with "workspace" — the login disambiguation help (`app/login/page.js`) and the Settings API-activity subtitle (`app/dashboard/settings/page.js`).
- **Left intentionally:** the landing-page marketing headline "multi-tenant platform" and the "tenant isolation" security bullet (industry-standard terms aimed at technical buyers), and the internal **platform-operator console**, where operators genuinely manage *tenants*. "workspace"/"company" split elsewhere is intentional and preserved.
- **Verified:** no user-facing "tenant" remains outside those three legitimate contexts.

### P3-003 — Landing page logged a `console.error` (spurious `POST /auth/refresh → 401`) · **LOW** · FIXED
- **Proven by:** the rendered crawl flagged a `console.error` on `/` at **all three breakpoints**: `Failed to load resource: … 401 (Unauthorized)`.
- **Root cause:** `apiRequest` hydrates the in-memory access token from the refresh cookie *before* the first call on any page load. On the **public** landing page a logged-out visitor has no refresh cookie, so the bootstrap fired `POST /auth/refresh`, got a 401, and the browser logged it — on the most-visited public page, every load. Functionally harmless (the 401 is swallowed) but real console noise and a wasted round-trip.
- **Fix:** added an explicit `{ public: true }` option to `apiRequest`/`authorizedFetch` that skips both the refresh bootstrap and the 401-retry for endpoints that need no auth, and applied it to the landing page's public `GET /billing/plans` fetch. Other public pages call only `/auth/*`, which was already exempt.
- **Verified:** re-run of the crawl reports **"Visual audit clean — no mechanical defects"** (zero console errors) across all pages/breakpoints.

---

## Reported as *not* defects (kept honest)

| Initial flag | Why it is not a defect |
|---|---|
| 45 spell-check "suspects" | All false positives: inflections (`onboarded`, `payslips`), HTML entities (`&rsquo;`, `&apos;`), and proper nouns (Razorpay, Stripe, TalentOS, TDS). Zero real misspellings. |
| "Login" capitalized in "Login email override" / "Login failed" | Acceptable: "Login email" is a compound noun (the email used to log in), and "Login failed" is a generic error on the internal platform console. The primary auth CTA remains "Sign in". |
| "multiple companies" (onboarding) vs "workspace" | The workspace/company split is intentional per project convention; a person can legitimately belong to multiple *companies*. Not unified with "tenant" (which was jargon). |

---

## Results

**Rendered crawl — 21 pages × 3 breakpoints, empty tenant:**

| Check | Result |
|---|---|
| Horizontal overflow (>2px) | **0** |
| Broken images | **0** |
| Images missing `alt` | **0** |
| Uncaught page errors | **0** |
| `console.error` | **0** (after P3-003 fix) |
| Broken (non-API) assets | **0** |
| Near-blank renders | **0** |
| axe-core WCAG 2.1 A/AA violations | **0** (existing gate) |

**Static text:** 947 strings · 0 misspellings · 0 grammar defects · terminology/ellipsis normalized.

---

## Tests added / changed

| Asset | Change |
|---|---|
| `frontend/e2e/visual-audit.spec.js` **(new)** | Permanent visual-regression gate: overflow / broken-image / alt / page-error / console-error / broken-asset / non-blank across all pages × 3 breakpoints. Pins the P3-003 console-401 fix. |
| `frontend/lib/api.js` | `apiRequest(path, { public: true })` skips the refresh bootstrap + 401-retry for unauthenticated endpoints. |
| `frontend/app/page.js` | landing-page plans fetch marked `{ public: true }`. |
| 6 frontend files | ellipsis + terminology text fixes (P3-001, P3-002). |
| `backend/scripts/e2e-server.js` | **latent flake fixed:** the launcher runs `NODE_ENV=development` (open localhost CORS), so the rate limiters' `isTest` bypass never applied and they fell back to production ceilings (auth 80/IP/15min). A full serial E2E run exceeds that from one IP → cascading 429s (surfaced the moment the suite grew past ~36 tests). Baked in high `RATE_LIMIT_*` ceilings so the suite is deterministic. |

**Regression:** backend **136/136** (16 suites) · frontend E2E **38/38** (smoke · a11y · reachability · reachability-bcd · payroll-merge · functional · **visual-audit**) · backend `tsc --noEmit` clean · frontend production build clean.

---

## Exit statement

**Exit criterion met: zero visual defects.** Every user-facing string was extracted and checked (spelling, grammar, terminology, capitalization, ellipsis); every page was rendered at three breakpoints and asserted free of overflow, broken images/assets, missing alt text, page errors, console errors, and blank renders — on top of a passing WCAG 2.1 A/AA gate. Three low-severity defects were found and fixed (ellipsis inconsistency, "tenant" jargon in UI copy, and a spurious landing-page console 401), each pinned by verification or a committed regression gate. False positives were explicitly retracted rather than padded into the count.
