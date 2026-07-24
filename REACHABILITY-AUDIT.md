# TalentOS — Reachability Audit & Groups B/C/D Implementation

**Date:** 2026-07-24
**Build:** `main` @ `69540f9`
**Scope:** Implement remaining customer-facing UI (Groups B, C, genuine D gaps), then run a complete reachability audit. Group A (Basic Payroll) architecture review at the end — **not implemented**.

---

## 1. Features implemented

Every item was verified reachable by a browser-only E2E test in `frontend/e2e/reachability-bcd.spec.js` (9 tests) unless noted.

| Feature | Endpoint(s) wired | Home | Notes |
|---|---|---|---|
| **Employee manager assignment** | `PATCH /employees/:id/manager` | People → Reporting & team | Dropdown of colleagues; clears with "No manager" |
| **Direct reports / org chart** | `GET /employees/:id/reports` | People → Reporting & team | Loads on employee open |
| **Performance ratings** | `POST /performance/ratings` (+ `POST /performance/cycles`, `POST /performance/okrs`) | Admin → Performance | Ratings need an Active cycle, so cycle creation was a required prerequisite; OKR creation wired alongside |
| **Offers report** | `GET /reports/offers` | Reports → Offers card | JSON view + CSV export |
| **Billing plans (public)** | `GET /billing/plans` | Landing page → Plans | Pre-auth pricing; the authenticated billing page already showed plans via `/billing/state` |
| **Resend verification** | `POST /auth/resend-verification` | DashboardShell banner | Shows only when `user.emailVerified === false` |
| **Attendance grid** | `GET /attendance/:employeeId` | HR → Attendance history | Per-employee history viewer |
| **Bulk attendance** | `POST /attendance/bulk` | HR → Mark attendance | Date + per-employee status grid |
| **Approvals history** | `GET /approvals` | Approvals → All approval requests | Status filter (Pending/Approved/Rejected) |
| **Platform tenant detail** | `GET /platform/tenants/:id` | Platform console → Details | Modal drill-down |
| **Employee leave request** † | `POST /leaves` | Employee → Apply for leave | "Apply Leave" previously led to a read-only section; there was no form at all |
| **Statutory policy edit** † | `PUT /payroll/statutory/policy` | Payroll → Statutory configuration | Salary-derivation split; raw PF/ESI rates stay read-only (provisional, need CA sign-off) |

† Not in the original B/C/D list — surfaced by the method-aware audit as genuine unreachable customer-facing features (see §4) and fixed under the objective "zero unintended unreachable customer-facing features."

### Bug fixed while wiring

**OKR schema ↔ model mismatch (backend).** The `okrCreate` Zod schema accepted `{ objective }` and made `quarter` optional, but the Mongoose `OKR` model required `title` **and** `quarter`. Every `POST /performance/okrs` therefore failed with a Mongoose `ValidationError` — the endpoint was **non-functional, not merely UI-less**. The schema now matches the model (`title`, `quarter`, structured `keyResults`). Pinned by two backend tests.

Also: the employee page called `GET /attendance` (not a route — attendance is per-employee) which silently 404'd; corrected to `GET /attendance/:employeeId`.

---

## 2. Tests added

| Asset | Tests |
|---|---|
| `frontend/e2e/reachability-bcd.spec.js` **(new)** | 9 browser-only tests: public plans, offers report + export, org chart (manager + reports), attendance bulk + history, performance (cycle + rating + OKR), approvals history, employee leave request, statutory policy edit, platform tenant detail |
| `backend/tests/qa-audit-hardening.test.js` **(extended)** | +3: OKR create succeeds with title+quarter, OKR rejects missing quarter (schema=model), org-chart reports resolve a manager→report link |

Prior reachability tests (`reachability.spec.js`, 6) and the full suite remain green.

**Regression:** backend **132/132** (16 suites) · frontend E2E **32/32** · `tsc --noEmit` clean · axe WCAG 2.1 A/AA clean · production build clean.

---

## 3. Reachability matrix

Produced by a **method-aware** static audit (`scratchpad/inv-xref6.js`) that extracts every API call in the frontend, determines its HTTP method (via balanced-paren parsing of the options object and known GET/POST helper wrappers), and matches `(method, path)` against the compiled route table.

> **Method-awareness matters.** Earlier path-only matching falsely marked write endpoints as reachable when a `GET` on the same path was called (e.g. `POST /performance/cycles` looked reachable because `GET /performance/cycles` was). Fixing this is what exposed the write-orphaned performance module and the OKR bug.

| Consumer class | Count |
|---|---:|
| **Total endpoints** | **169** |
| ✅ Reachable through a UI workflow | **148** |
| ➖ External / infra (not meant for the UI) | 12 |
| ❌ No consumer at all | 9 |

### ➖ Intentional API-only endpoints (12) — reachable by their real consumer, not the UI

| Class | Endpoints |
|---|---|
| **IdP provisioning (SCIM 2.0)** | `POST/GET /scim/v2/Users`, `GET/PATCH/PUT/DELETE /scim/v2/Users/:id` — consumed by a customer's identity provider |
| **Public API (API-key clients)** | `GET /api/v1/candidates`, `GET /api/v1/employees` — programmatic integration surface |
| **Payment provider callbacks** | `POST /api/billing/webhooks/{stripe,razorpay}` — server-to-server |
| **Infra probes** | `GET /health`, `GET /ready` — load balancer / uptime |

### ❌ No consumer at all (9) — classified

| Endpoint | Classification | Rationale |
|---|---|---|
| `POST /api/ai/resume-parse` | **Redundant** | Parses a resume from pasted text; the recruiter page covers the capability via `/ai/resume-parse-file` (upload) and `/candidates/parse-resumes` (bulk) |
| `POST /api/attendance` | **Redundant** | Single-record marking; `POST /attendance/bulk` (wired) supersets it |
| `GET /api/pipeline/:candidateId/logs` | **Redundant** | The candidate profile page renders the same `PipelineEntry` timeline embedded in `GET /candidates/:id` |
| `POST /api/payroll` | **Group A** (deferred) | Basic payroll run |
| `PUT /api/payroll/:id/paid` | **Group A** (deferred) | Mark basic payroll paid |
| `POST /api/payroll-advanced/components` | **Group A** (deferred) | Variable component |
| `POST /api/payroll-advanced/bonus` | **Group A** (deferred) | One-off bonus |
| `POST /api/payroll-advanced/salary-revision` | **Group A** (deferred) | Salary revision |
| `GET /api/payroll-advanced/salary-revision/:employeeId` | **Group A** (deferred) | Revision history |

**Result: zero *unintended* unreachable customer-facing features.** The 9 with no UI are 3 deliberate redundancies + 6 Group A endpoints held per instruction.

### Orphan / dead-code / duplicate scan

| Check | Result |
|---|---|
| Orphaned source files (BFS reachability) | **0** — 172/172 backend, 50/50 frontend reachable (Phase 0, unchanged) |
| Orphaned React components / libs | **0** |
| Duplicate `method + path` routes | **0** |
| Dead UI (rendered but calls nothing) | 1 fixed — the employee "Apply Leave" section was read-only; the payroll "settings UI is coming" placeholder is now functional |
| Placeholder functionality | 2 removed — "a settings UI is coming" (payroll policy), the passive attendance summary |
| Unreachable business logic | 1 fixed (OKR create was broken end-to-end), plus the 12 endpoints wired this pass |

---

## 4. Method notes & self-corrections

Consistent with prior phases, the audit tooling itself needed hardening, and each fix was made rather than shipped around:

- **Path-only → method-aware.** The original cross-reference matched on path alone, hiding write-orphans behind a same-path GET. Rebuilt to be method-aware.
- **Helper wrappers.** The tool initially missed page-local helpers (`download`, `downloadCsv`, `safe`, `safeApi`), producing false "unreachable" flags for payslip PDFs and CSV exports. Added them.
- **Template-literal paths.** A path like `` `/jobs/${id}${force ? "?force=true" : ""}` `` broke both the path splitter (a `?` inside the ternary) and the literal extractor (quotes inside a backtick). Both fixed; `DELETE /jobs/:id` then correctly resolved as reachable.

Two findings I could easily have gotten wrong and verified instead: `POST /leaves` (I nearly assumed leave was fully wired because I'd done the *approval* side — but the *request* side had no form) and the OKR endpoint (which looked merely UI-less but was actually broken at the schema layer).

---

## 5. Remaining intentional API-only endpoints

Carried forward as **correct** to have no UI: the 12 external/infra endpoints in §3 (SCIM, public API, payment webhooks, probes), plus the 3 redundant ones whose capability is reachable by another route. None require action.

---

## 6. Remaining architectural decisions

1. **Group A (Basic Payroll)** — 6 endpoints, decision pending (see §7).
2. **Redundant endpoints (3)** — `POST /ai/resume-parse`, `POST /attendance`, `GET /pipeline/:candidateId/logs`. Recommend leaving as harmless API conveniences, or removing in a hygiene pass. Not customer-facing gaps.
3. **Statutory policy depth** — only the salary-derivation split is editable in the UI; raw PF/ESI/PT/TDS rates remain read-only by design (provisional, CA sign-off required). A full statutory-rate editor is a deliberate future decision, not a gap.

---

## 7. Product Architecture Review — Group A (Basic Payroll)

> **Resolution (2026-07-24): Option 2 (merge) was chosen and implemented.** The standalone basic run (`POST /api/payroll`) and mark-paid (`PUT /api/payroll/:id/paid`) are retired; statutory payroll is now the single run path. Bonuses, variable components and salary revisions are entered on the payroll page and applied to the statutory payslip on the next run (bonus + earning components add to net; deduction components subtract; a run with no CTC falls back to the employee's current salary/12). Payslips gained a Finalized → Paid transition (`POST /api/payroll/statutory/payslips/:id/pay`). The `Payroll` model and `GET /api/payroll` are kept read-only for historical analytics/CSV export. The "Basic Payroll" sidebar entry was removed and "Statutory Payroll" renamed to **Payroll**. Reachability after the merge: **168 endpoints, 153 UI-reachable, 3 with no consumer** — all 3 deliberate redundancies (resume-parse text variant, single-attendance vs bulk, pipeline-logs vs candidate timeline); **zero Group A endpoints remain unreachable.** The original recommendation is retained below for the record.

**Not implemented. This is a recommendation.**

### What exists

Two parallel payroll systems ship in the codebase:

| | **Statutory payroll** (`/api/payroll/statutory/*`) | **Basic payroll** (`/api/payroll`, `/api/payroll-advanced/*`) |
|---|---|---|
| Model | `Payslip` (+ `PayrollPolicy`, `SalaryRevision`, `Bonus`, `PayrollComponent`) | `Payroll` |
| Compute | Full India engine: PF, ESI, PT, TDS from a configurable policy | `baseSalary − deductions + bonus` (arithmetic) |
| Outputs | Payslip PDF, PF/ESI/PT/TDS registers | none |
| UI | **Full** — the `/dashboard/payroll` page | **None** — 6 endpoints, 0 consumers |
| Tests | Unit + endpoint suites | endpoint-level only |

The sidebar advertises both: **"Statutory Payroll"** (wired) and **"Basic Payroll"** (points at `/dashboard/admin#payroll`, which renders a read-only summary, not a run UI).

### The tension

Basic payroll is **strictly less capable** than statutory payroll for the product's stated market (India SMB/staffing — the whole reason the statutory engine exists). Its net-pay is a three-field subtraction with no statutory compliance, no payslip, no registers. Meanwhile `payroll-advanced` (bonus, components, salary revision) is arguably *more* useful and is model-agnostic, but it currently writes to structures the basic run consumes, not the statutory one.

### Options

**Option 1 — Build Basic Payroll as a first-class module.**
Give the 6 endpoints a dedicated UI (run, mark-paid, components, bonus, revisions).
- *For:* Some customers want a simple, non-statutory payroll (e.g. non-India, or contractors paid a flat figure). Fastest path to "reachable."
- *Against:* Ships a second, weaker payroll surface next to the statutory one. Two "payroll" entries in the nav inviting confusion about which is authoritative. Doubles the payroll maintenance and test surface. Risk of divergent salary data across `Payroll` and `Payslip`.
- *Effort:* Medium (a run form + table + advanced sub-forms), plus the UX work to disambiguate the two payrolls.

**Option 2 — Merge into the statutory experience (recommended).**
Fold the genuinely useful `payroll-advanced` capabilities (bonus, variable components, salary revisions) into the statutory payroll page so they feed statutory payslip computation; retire the standalone basic `POST /payroll` / `PUT /payroll/:id/paid` run.
- *For:* One coherent payroll story. Bonus/components/revisions add real value *on top of* the compliant engine rather than beside a weaker one. Removes the confusing "Basic Payroll" nav entry. Keeps the differentiator (statutory compliance) central.
- *Against:* Requires the advanced writes to target statutory computation inputs (some backend wiring), not just the basic `Payroll` model. The simple flat-figure run goes away — acceptable if no customer needs non-statutory payroll.
- *Effort:* Medium. Mostly backend: point `payroll-advanced` at the statutory pipeline; surface bonus/components/revision forms on the existing payroll page.

**Option 3 — Remove the unused endpoints.**
Delete `POST /payroll`, `PUT /payroll/:id/paid`, and the 4 `payroll-advanced` routes (and the `Payroll`, `Bonus`, `PayrollComponent`, `SalaryRevision` models if nothing else uses them).
- *For:* Smallest surface, zero ambiguity, removes dead business logic. Honest — the product has *one* payroll (statutory).
- *Against:* Discards working bonus/component/revision logic that a customer may want. Irreversible without rebuild. The HR/admin pages read `/payroll` for a "payroll readiness" summary — that dependency must be repointed to `/payroll/statutory/payslips` first.
- *Effort:* Low-medium, but needs the readiness-summary dependency migrated.

### Recommendation

**Option 2 (merge), with a fallback to Option 3 (remove) if the merge is deprioritized.**

Rationale: the statutory engine is the product's actual payroll and its market differentiator. A second, weaker "basic" payroll beside it is a UX and data-integrity liability (Option 1), not an asset. The *advanced* pieces (bonus, components, revisions) are worth keeping — but as inputs to the compliant engine, not to a parallel arithmetic run. If merging the advanced writes into the statutory pipeline is more than the value warrants right now, **remove** the basic run and advanced routes outright (Option 3) and drop the "Basic Payroll" nav entry, so the product has exactly one payroll story. Either way, **the "Basic Payroll" sidebar link should stop advertising a capability the product doesn't really offer.**

Whichever path is chosen, first repoint the HR/Admin "payroll readiness" summary from `GET /payroll` to `GET /payroll/statutory/payslips`, since that is the only current UI dependency on the basic model.

---

## 8. Production impact

- **Customer-facing reachability closed.** From 33 no-UI endpoints at the start of this initiative (Phase 0) to **9**, all of which are deliberate: 3 redundant + 6 Group A held by instruction. No customer-facing feature is unintentionally unreachable.
- **A real payroll-adjacent bug fixed** (OKR create) that had been non-functional since the model was added — a customer enabling OKRs would have hit a hard 400.
- **Two placeholders became real features** (leave request, statutory derivation), removing "coming soon" debt shipped to customers.
- **No regressions:** every existing test remains green; accessibility stayed at zero WCAG violations after fixing the contrast of the new controls.
- **Risk added:** low. All new surfaces are additive, role-guarded by the same middleware as their neighbours, validated server-side, and covered by tests. The one backend behaviour change (OKR schema) makes a broken endpoint work and is pinned by tests.
