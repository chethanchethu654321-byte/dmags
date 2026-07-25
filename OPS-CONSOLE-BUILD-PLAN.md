# TalentOS — Private Ops Console: Phased Build Plan

**Status:** Plan only — not started.
**Purpose:** A single private, owner-only monitoring dashboard that lets a non-technical operator answer, without reading code: *Is it up? What broke? For which client? What do I tell them, and by when?*
**Approach:** Built in phases with the same discipline as the Phase 0–9 certification — each phase is **built → tested → fixed → re-tested to zero issues → regression-checked → committed** before the next begins, so nothing is ever reopened.

---

## Definition of Done (applies to EVERY phase — the anti-back-and-forth rule)

A phase is not finished until **all four** hold:

1. **Works by execution** — demonstrated live, not asserted.
2. **Pinned by new tests** — a test fails if it regresses.
3. **Full regression still green** — the existing product (backend suite, frontend E2E, visual audit, a11y, build) stays passing. The Ops Console is *additive* and must never destabilize what ships to customers.
4. **Committed** — one clean commit, pushed, CI green.

Only then does the next phase start.

---

## Design principles (decided up front)

- **Reuse, don't rebuild.** Extend the existing **Platform Console** (`/platform` + `/api/platform/*`), which is already master-key protected. Reuse `platformAdmin` auth, `/health` + `/ready`, `AuditLog` / `ActivityLog` (indexed + TTL), `Company` / `Subscription`, and the existing `captureException` → Sentry.
- **Cross-tenant by design → locked to the operator.** These views intentionally bypass tenant isolation, so they must live *only* behind the platform-admin key (ideally + IP allowlist), and operator actions are audited.
- **Privacy boundary is a hard line.** Panels default to **operational metadata** (error messages, counts, statuses, plan/usage) — **never** client PII. Any "view the client's actual records" action is a separate, explicit, **audited** step. (The product ships GDPR/DPDP erase; an all-seeing owner screen must not undercut that.)
- **Read-mostly + cached.** The dashboard must not hammer the production DB: bounded time windows, existing indexes, short-lived caching.
- **Alerts push; the dashboard is passive.** Real-time notice comes from an external uptime monitor + Sentry alert rules to your phone; the dashboard shows history and diagnosis.

---

## The 10 phases

| Phase | Build | Exit criterion (proof) |
|---|---|---|
| **0 — Prerequisites + secured shell** | Turn on **Sentry** (`SENTRY_DSN`) + an **uptime monitor** (Better Stack / UptimeRobot) — config, no code. Write the design + **privacy boundary** doc. Mount an empty `/api/platform/ops/*` router behind the master-key guard. | A test alert reaches your phone; a tenant/user gets **403** on any `/ops` route, master-key path gets 200; regression green. |
| **1 — System health panel** | `GET /ops/health`: DB / Redis / SMTP status, deploy version + uptime, tenant counts (active / trial / suspended). | Correct shape + live status; counts match seeded data; platform-admin-gated. |
| **2 — Error feed (the "what broke")** | Persist a **redacted** ops-error event on every unhandled error (alongside Sentry); `GET /ops/errors?since=` grouped by fingerprint with count / last-seen / affected tenants. | Trigger an error → it appears **with no secrets/PII**; grouping + time-window correct; TTL retention works. |
| **3 — Tenant table + activity stream** | Enriched cross-tenant `GET /ops/tenants` (plan, status, seats, 7-day error count) + `GET /ops/activity` (signups, payroll runs, offboards, errors). | Data correct, time-bounded, paginated; `.explain()` proves **index scan, not full scan**; gated. |
| **4 — Tenant drill-down** | `GET /ops/tenants/:id/diagnostics`: their plan / limits / usage, last login, recent errors, audit trail — **metadata only**. | Correct per-tenant view; **no PII by default**; any "view records" action is explicit + audited; gated. |
| **5 — The dashboard UI** | Assemble the panels into the operator console: health strip · error feed · tenant table · drill-down · activity · alert history. Auto-refresh, responsive, empty / loading / error states. | E2E: operator logs in → panels populate → click a tenant → diagnostics show. |
| **6 — Alerting + incident history** | Sentry alert rules + uptime alerts wired to your phone / Slack; surface alert & incident history in the dashboard. | A simulated outage/error **pushes an alert to you**; history shows in-app. |
| **7 — Security & privacy hardening (adversarial)** | Adversarial pass: no tenant can *ever* reach `/ops`; optional IP allowlist; operator actions audited; assert **no PII / no secrets** leak in any panel or endpoint. | Phase-4-style attack suite on ops routes = **0 exploitable access**; privacy assertions pass. |
| **8 — Performance + accessibility** | Ops queries bounded, indexed, cached (dashboard can't destabilize prod); axe **WCAG AA** + keyboard on ops pages. | Perf `.explain()` stays index-bound under high error / tenant volume; axe **0 violations**. |
| **9 — Final certification + go-live** | Full regression; an **operator incident simulation** end-to-end (error → alert → open dashboard → diagnose → give ETA); a short **operator runbook** ("client reports X → do this"); release decision. | **0 issues**, runbook written, certification report, decision ✅. |

---

## Completeness map (nothing dropped)

| Build-guideline item | Phase(s) |
|---|---|
| Access / master-key + IP allowlist | 0, 7 |
| System health strip | 1 |
| Error feed | 2 |
| Tenant table + activity stream | 3 |
| Tenant drill-down | 4 |
| Dashboard UI (all panels) | 5 |
| Alerting → phone + incident history | 0 (config), 6 |
| Privacy boundary (metadata vs PII) | 0 (defined), 4 & 7 (enforced) |
| Security hardening | 7 |
| Performance | 8 |
| Accessibility | 8 |
| Operator runbook + release decision | 9 |

---

## Why this order means no rework

Each phase depends only on ones before it: the **secured shell (0)** exists before any endpoint; the **endpoints (1–4)** exist before the **UI (5)** consumes them; **hardening (7–8)** runs after the surface is complete so nothing is secured twice; **certification (9)** only synthesizes. You never build on something unproven.

---

## Scale options

- **10 phases** — the rigorous, zero-back-and-forth version (recommended; matches the certification cadence).
- **~6 phases** — leaner: merge 1–2, 3–4, and 7–8. Same Definition-of-Done gate, slightly larger steps.

---

## Data sources — reuse vs. new

**Reuse (already built):** `platformAdmin` auth, `/health` + `/ready`, `AuditLog` + `ActivityLog` (indexed, TTL), `Company` / `Subscription`, `captureException` → Sentry, the existing tenant list + suspend / extend-trial actions.

**New (small):** a handful of read-only, time-bounded, paginated aggregate endpoints under `/api/platform/ops/*`; a redacted ops-error mirror collection (capped / TTL); a Sentry read integration for the error feed; the operator dashboard panels.

---

## How to run it

Say **"start Phase 0"** to begin. Each phase runs exactly like the audit — build, test, fix, re-test to zero issues, regression, commit — and pauses at the phase boundary for your go-ahead before the next.
