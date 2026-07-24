# TalentOS — Phase 6: Accessibility & Compliance Certification

**Phase:** 6 — Ensure the product is usable by everyone and meets enterprise expectations.
**Date:** 2026-07-24
**Build:** `main` @ post-Phase-5
**Exit criterion:** no accessibility blockers.

## Method

Three layers:

1. **Automated WCAG gate** — `axe-core` (WCAG 2.1 **A + AA** rule tags) run against **20 rendered routes** (6 public incl. the landing page + 14 authenticated dashboards), on real client-rendered DOM. Expanded this phase from 16 → 20 routes.
2. **Keyboard-operability tests** that axe cannot assert (WCAG 2.1.1 / 2.4.1 / 2.1.2): the skip link is the first focusable and jumps to `<main>`; the login flow is fully operable with no focus trap.
3. **Code-level audit** of the criteria automation can't fully cover: focus management in the one modal, `prefers-reduced-motion`, zoom/reflow, the language attribute, touch targets, and HR compliance-related UX.

---

## Findings

### A11Y-P6-001 — No `prefers-reduced-motion` handling · **FIXED**
- **Was:** the app honored the OS "reduce motion" setting nowhere.
- **Context:** there is no large or auto-playing motion in the product (no `animate-*`, keyframes, carousels, or parallax — only trivial hover colour `transition`s), so this is **not an AA blocker** (WCAG 2.3.3 is AAA). Fixed anyway for completeness.
- **Fix:** a global `@media (prefers-reduced-motion: reduce)` block in `globals.css` neutralizes animations, transitions, and smooth scrolling for users who request it.

### A11Y-P6-002 — Tenant-detail modal lacked keyboard focus management · **FIXED**
- **Was:** the platform console's tenant-detail dialog had correct `role="dialog" aria-modal="true" aria-label` and a keyboard-reachable Close button, but did not move focus into itself on open, close on **Escape**, or restore focus to the trigger on close.
- **Scope:** this is the app's **only** modal, and it lives in the **internal operator console** (not the customer product) — so no customer-facing dialog was affected.
- **Fix:** on open it now focuses the Close button and saves the trigger; **Escape** closes it; on close, focus returns to the element that opened it.

### A11Y-P6-003 — Skip link was a dead anchor on public pages · **FIXED**
- **Was:** the "Skip to main content" link lived in the root layout and targeted `#main-content`, but that target (`<main id="main-content">`) only exists in `DashboardShell` — so on public pages (login/signup/landing) the link pointed at nothing. (Not an axe/WCAG-tagged failure — the gate was green — but a real dead control.)
- **Fix:** moved the skip link into `DashboardShell`, immediately before the repeated sidebar nav and its `<main>` target, so it always resolves. Public pages are single forms with no repeated nav block to bypass, so WCAG 2.4.1 requires none there.

---

## Verified sound (no change needed)

| Criterion | Evidence |
|---|---|
| **WCAG 2.1 AA (automated)** | axe-core: **0 violations** across all 20 routes (public + authenticated). |
| **Keyboard navigation** | **Zero** `onClick` handlers on non-interactive elements — every control is a native `button`/`a`/`input`, so all are keyboard-operable. Login flow proven reachable-to-submit with no trap. |
| **Focus order** | Skip link is the **first** focusable and moves focus to `<main id="main-content" tabindex="-1">`; logical source order otherwise. |
| **Screen readers** | `<html lang="en">`, `<main>` + `<aside aria-label="Sidebar">` + `<nav>` landmarks, form inputs labelled (axe `label` rule passes), the modal exposes `role="dialog"`/`aria-modal`/`aria-label`. |
| **Color contrast** | axe `color-contrast` (WCAG 1.4.3) passes on every route. |
| **ARIA** | axe ARIA rules (valid roles/attrs/required-children) pass; `aria-modal`, `aria-label` used correctly. |
| **Labels** | axe `label` / `form-field-multiple-labels` pass; visible focus rings (`focus:ring-2`) on inputs. |
| **Zoom** | No `maximum-scale`/`user-scalable=no` (Next's default zoom-friendly viewport) — pinch/zoom to 500% is not blocked. |
| **Reflow (1.4.10)** | The visual-audit gate confirms **no horizontal overflow at 375 px** (≈340% zoom of a 1280 px layout) across every page. |
| **Reduced motion** | Now honored globally (A11Y-P6-001); no problematic motion existed. |
| **Mobile accessibility** | Responsive at mobile/tablet/desktop (visual-audit, Phase 3/5); nav collapses to a labelled toggle; controls use `px-3 py-2`+ padding (adequate touch targets). |

## HR-specific compliance UX (reviewed)

| Area | Standing |
|---|---|
| **Payroll (statutory)** | The India statutory payroll surface carries an explicit **disclaimer** ("Statutory defaults … are not tax advice. Verify all rates, ceilings, PT slabs, and TDS with a qualified payroll professional") — correct compliance framing, not silent authority. |
| **Data-subject rights (GDPR/DPDP)** | Admin **export** and **erase** for a data subject exist (Phase 10), with erase disabling login + anonymizing PII — a concrete compliance workflow. |
| **Audit trail** | Sensitive actions (`employee.created`, `leave.status_changed`, `security.mfa_*`, `company.data_exported`, offboarding, GDPR erase) are recorded — reviewable compliance evidence. |
| **Offboarding** | Exit disables login, revokes active sessions, and frees a seat — access-lifecycle compliance. |

No compliance-UX blocker found.

---

## Tests added / changed

| Asset | Change |
|---|---|
| `frontend/e2e/a11y.spec.js` | axe coverage **16 → 20 routes** (+ landing, employee, billing, notifications); **+2 keyboard tests** (skip-link first-focusable & Enter→main; login keyboard-operable, no trap). |
| `frontend/app/globals.css` | global `prefers-reduced-motion` guard. |
| `frontend/app/platform/page.js` | modal focus-in / Escape-close / focus-restore. |
| `frontend/components/DashboardShell.js` · `frontend/app/layout.js` | skip link relocated to where its `<main>` target exists. |

**Regression:** frontend E2E **41/41** (incl. axe on 20 routes + keyboard + visual audit) · frontend production build clean · backend **158/158** (unchanged; no backend edits this phase).

---

## Exit statement

**Exit criterion met: no accessibility blockers.** axe-core reports zero WCAG 2.1 A/AA violations across all 20 public and authenticated routes, and the keyboard-only path — skip link → main, form → submit — is verified with no focus trap. Three non-blocking gaps were closed: reduced-motion is now honored, the internal operator modal has full keyboard focus management, and the skip link resolves everywhere it appears. Zoom is unblocked, reflow holds at mobile widths, landmarks and labels are present, and HR compliance-related UX (statutory disclaimer, GDPR export/erase, audit trail, access revocation on exit) is in place. The product is operable by keyboard and screen-reader users and meets enterprise accessibility expectations.
