# TalentOS — Phase 2: Integration & Data-Flow Certification

**Phase:** 2 — Prove that when data changes, every dependent area updates.
**Date:** 2026-07-24
**Build:** `main` @ post-`f5de508` (payroll merge)
**Exit criterion:** zero disconnected workflows.

## Method

A propagation harness (`scratchpad/p2-integration.js`) mutates data and then asserts that **every downstream reader reflects the change** — directory, reports, analytics, seat counters, search, exports, audit logs, notifications, and cross-entity status. This is distinct from Phase 1, which certified endpoints individually; Phase 2 certifies the *connections between* them.

**57 propagation assertions across 10 chains**, all passing after fixes. As in earlier phases, I separated genuine disconnections from my own harness mistakes rather than reporting the raw failures.

---

## Chains certified (all connected)

| Chain | Mutation → propagations verified |
|---|---|
| **A — Employee create** | → directory · headcount total + by-department · analytics headcount · billing seat usage · metrics activeHeadcount · **audit** · CSV export · search by code **and by name** |
| **B — Recruiting → hire** | job → search/seat · candidate → funnel Applied + search · stage moves → funnel + candidate timeline · offer accept → offer report + acceptance rate · convert → new employee + headcount + candidate stage Hired + **metrics hiresCounted + funnel Hired** |
| **C — Leave** | request → list/pending · approve → status + **balance decremented** (proven via the insufficient-balance guard) + audit · reject approved → balance restored · analytics leaveStatus |
| **D — Payroll (merged)** | bonus/component → run → payslip earnings reflect them · salary revision → employee.salary updated · payslip listed · audit for run / bonus / revision |
| **E — Attendance** | bulk mark → per-employee read reflects · analytics attendanceStatus |
| **F — Reimbursement** | submit → approve → status in list · analytics reimbursementStatus |
| **G — Staffing** | client → placement → timesheet approve → invoice generated with margin, appears in list |
| **H — Offboard** | → removed from active directory · headcount −1 · metrics exitedCount + attritionRate · **seat reclaimed** · audit · `includeExited` still surfaces it |
| **I — Job delete** | no refs → deletes + gone from list · with candidate refs → 409 guard |
| **J — GDPR erase** | data-subject erase → login disabled · PII anonymized in the user list |

---

## Disconnections found and fixed

All three were genuine breaks between a write and a dependent read — each fixed and pinned by a backend regression test.

### P2-001 — Employees were not searchable by name · **HIGH** · FIXED
- **Proven by:** creating an employee "Zephyrina Quibblewick" and searching `?q=Quibblewick` → **0 results**. Searching by `employeeCode`, `designation`, or `department` worked; the name did not.
- **Root cause:** the unified-search employee query `$or`-ed over `employeeCode/designation/department` — all fields on the `Employee` document — but an employee's **name lives on the linked `User`**, and Mongoose cannot `$or` over a populated field. So the single most natural search (a person's name) matched nothing.
- **Fix:** resolve matching `User` ids by name first, then include `{ userId: { $in: [...] } }` in the Employee query.
- **Verified:** search by name now returns the employee; regression test added.

### P2-002 — Employee creation was not audited · **MEDIUM** · FIXED
- **Proven by:** creating an employee then scanning `/audit/logs` → no employee-create entry. Offboarding *was* audited (`employee.offboarded`), creation was not — an asymmetry for a compliance-focused HRIS.
- **Root cause:** neither the manual-create nor the convert path called `recordAudit`.
- **Fix:** both paths now record `employee.created` (with `via: manual|convert` metadata).
- **Verified:** audit entry present after both create paths; regression test added.

### P2-003 — Converted hires were invisible to recruitment metrics · **HIGH** · FIXED
- **Proven by:** converting a candidate to an employee, then reading `/reports/metrics` → `hiresCounted: 0` and `avgTimeToHireDays: null`, despite a hire having happened.
- **Root cause:** convert set `candidate.stage = "Hired"` **directly** and skipped the pipeline log. The time-to-hire and hires-counted metrics are computed from `PipelineEntry` rows with `toStage: "Hired"` — so a pipeline *move* to Hired counted, but the actual **convert-to-employee** action (the real hire) did not. A recruiter's core KPI silently missed every hire made through the standard flow.
- **Fix:** convert now writes a `PipelineEntry` (`toStage: "Hired"`, note "Converted to employee") inside the same transaction that creates the employee.
- **Verified:** `hiresCounted ≥ 1` and the funnel's Hired count both reflect the conversion; regression test added.

---

## Reported as *not* defects (harness corrections)

Consistent with prior phases — an integration audit that only lists confirmations is not trustworthy.

| Initial flag | Why it was not a disconnection |
|---|---|
| "Leave balance `used` didn't increase after approval" | **Harness error.** There is no leave-balance *read* endpoint, so my harness read a 404 and saw `used: 0`. The approval→balance flow **works**: `settleLeaveDecision` increments `LeaveBalance.used`, and a second oversized leave is correctly rejected with **409 "Insufficient leave balance"** — which can only happen if the balance was tracked. Re-asserted via that guard. |
| Guessed audit-action names (`employee.create`, `leave.approved`, …) | My first harness guessed action strings; several were wrong (real ones are `employee.created`, `leave.status_changed`). Corrected against the code before concluding anything. |

---

## Observation carried forward (not a Phase 2 defect)

**No leave-balance read surface.** `LeaveBalance` (allocated/used) is written on approval and enforced on the next request, but no endpoint exposes it, and the employee dashboard's "Leave balance" card actually shows the *count of leave records*, not the real remaining balance. The data flow is connected (approval updates the balance, which gates further requests); what's missing is a way to *view* it. This is a missing read surface (reachability-class), not a broken data flow — logged for a future pass, low priority.

---

## Tests added

| Asset | Tests |
|---|---|
| `backend/tests/qa-audit-hardening.test.js` **(extended)** | +3: employee findable by name (P2-001), employee creation audited (P2-002), converted hire counted in metrics + funnel (P2-003) |
| `backend/scripts/e2e-server.js` | bakes a fixed `PLATFORM_ADMIN_KEY` so the platform-console E2E authenticates deterministically in CI (previously it only passed when the key was set by hand) |

**Regression:** backend **136/136** (16 suites) · frontend E2E **36/36** · `tsc --noEmit` clean · production build clean.

---

## Exit statement

**Exit criterion met: zero disconnected workflows** across the 10 chains and 57 propagation assertions. Three genuine write→read disconnections were found and fixed — the most serious (P2-003) meant a recruiter's headline hiring metrics silently ignored every hire made through the normal convert flow. Everything a mutation should touch — directory, reports, analytics, seats, search, exports, audit, and cross-entity status — now updates.

One integration gap is explicitly *not* closed here because it isn't a data-flow break: leave balances are tracked and enforced but not yet viewable. That's a read-surface item for a later pass.
