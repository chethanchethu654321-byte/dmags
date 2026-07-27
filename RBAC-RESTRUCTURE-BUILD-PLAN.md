# TalentOS — Role-Based Access Restructuring: Phased Build Plan

**Status:** ✅ Phases 0–6 COMPLETE (v1 role model shipped). Deferred backlog (Phase 7+) remains.
**Baseline to protect:** `v1.0-certified` @ commit `9347d34` (Production 92/100, Enterprise 90/100, Customer 92/100, 0 remaining HIGH defects). See the quality-gate protocol.
**Approach:** Same discipline as the Phase 0–9 certification — each phase is **built → tested → fixed → re-tested to zero issues → full regression → committed** before the next begins.

---

## Goal

Restructure the four roles (`Admin`, `HR`, `Recruiter`, `Employee`) into a clean separation of concerns:

- **Admin** — super user. Owns everything *except* hands-on recruitment (jobs/candidates), which it may still override. Only Admin generates offer letters (on request), owns documents, billing/payroll, onboarding/exit, client creation, reimbursement approvals, and org-wide analytics incl. per-recruiter performance.
- **HR Manager** (display label; stored role stays `HR`) — Head of Recruitment. Creates/edits jobs, assigns clients, assigns **multiple** recruiters to a job (reassignable anytime, notified), reviews offer proposals and forwards to Admin, approves recruiter/employee leave. No payroll/onboarding/exit. Sees individual recruiter analytics.
- **Recruiter** — candidate sourcer. Adds candidates, tracks pipeline, views JDs, generates screening questions, ranks candidates, schedules interviews. Cannot create jobs or generate offers/payroll. Proposes offers (→ HR → Admin). Self-service (leave/attendance/reimbursement/payslip). Sees own performance.
- **Employee (Permanent | C2H)** — self-service only.

## Locked design decisions

| # | Decision |
|---|----------|
| 1 | Role value stays `HR`; **display label** = "HR Manager" (no enum/data migration). |
| 2 | Admin keeps **super-user override** on recruitment (can act; UI ops-focused). |
| 3 | **Multiple** recruiters per job (`assignedRecruiters: [User]`), reassignable anytime. |
| 4 | Recruiter **proposes** offer → HR reviews (suggest changes / approve) → **Admin generates**. |
| 5 | Attendance / holidays / shifts owned by **Admin**. |
| 6 | New Recruiter/HR Manager user **auto-creates their Employee profile** (self-service). |
| 7 | Admin approves HR Manager's leave; **reimbursement approvals Admin-only** (v1). |
| 8 | Recruiter sees their **own** performance analytics. |

## Working rules (EVERY phase)

- **Work directly on `main`** (no feature branch). `v1.0-certified` tag remains the rollback point.
- Because `main` auto-deploys, each commit must be **independently shippable** and fully green.
- Per-phase gate: backend Jest + **adversarial permission suite** → Playwright E2E + axe WCAG 2.1 AA + visual crawl → `tsc --noEmit` + prod build → **all green → commit**. Push only on the owner's say-so.
- Security-category change: every phase proves *each role does exactly what it should and nothing more* and that no existing workflow breaks.
- Each phase ends with the 7-part report (Impact Analysis, Files Modified, Features Affected, Regression Tests Executed, New Risks, Updated Production Readiness, Phase-9 certification validity).

---

## Definition of Done (applies to EVERY phase)

A phase is not finished until **all four** hold:
1. **Works by execution** — demonstrated, not asserted.
2. **Pinned by new tests** — a test fails if it regresses.
3. **Full regression still green** — backend suite, E2E, visual audit, a11y, build.
4. **Committed** — one clean commit; deployable on its own.

---

## Phase 0 — Data model + scaffolding (no behaviour change)

- Add dormant fields: `Candidate.sourcedBy` (ref User), `Job.assignedRecruiters` (ref User[]).
- Register `"offer"` finalizer in the approval engine; seed default chain `[{1:"HR"},{2:"Admin"}]` (not yet exposed).
- Backfill script (nullable): existing candidates → `sourcedBy: null`.
- **DoD:** models + engine load; full regression green; zero user-visible change.

## Phase 1 — Candidate sourcing attribution

- Set `sourcedBy = req.user` on candidate create; show sourcing recruiter on candidate detail; old records stay nullable.
- **DoD:** new candidates attributed; analytics unblocked; regression green.

## Phase 2 — Permission re-map (core RBAC change)

- Rewire `requireRoles` + `ROLE_MATRIX`:
  - Recruiter **loses** job-create.
  - documents / payroll / onboarding / attendance / holidays / shifts → **Admin** (override preserved).
  - leave approval → HR Manager (+Admin); reimbursement approval → **Admin-only**.
  - Recruiter **can submit** reimbursements (self-service).
- **DoD:** adversarial matrix test asserts allow/deny for all 4 roles on every affected route; no legitimate workflow breaks.

## Phase 3 — Job → recruiter assignment

- HR Manager assigns/reassigns **multiple** recruiters; notification to each; recruiter **"My assigned jobs"** view + dashboard widget.
- **DoD:** assign / reassign / notify / view tested; regression green.

## Phase 4 — Offer request → HR review → Admin generate

- Recruiter raises offer **request** (candidate/role/CTC/joining/letter) → HR approves or requests changes → Admin generates `OfferLetter`. Reuses approval engine; notification each hop.
- Non-Admin direct offer-create blocked.
- **DoD:** full chain + request-changes + rejection paths tested; regression green.

## Phase 5 — Per-recruiter analytics (+ recruiter self-view)

- Report grouping by `sourcedBy` / `assignedRecruiters`: candidates added, offers, conversion, pipeline. Admin/HR see all recruiters; recruiter sees **own** only.
- **DoD:** numbers reconcile with source data; access scoping tested; regression green.

## Phase 6 — Frontend role UX + staff self-service + re-certify

- Nav re-scope; "HR Manager" label; each dashboard shows only its role's tools.
- **Auto-create Employee profile** for new staff users → recruiters/HR get leave, attendance, payslip.
- **DoD:** full regression + axe + visual crawl; **updated Phase-9 certification** confirming scores maintained/improved.

---

## Phase 7+ — Later (deferred backlog, tracked, not built in v1)

- **7.1** Recruiter **leaderboards** (ranked; self-view already in P5).
- **7.2** **Time-to-fill** per recruiter; **client-level** performance analytics.
- **7.3** **SLA / aging** on job assignments and offer requests.
- **7.4** **C2H-specific** self-service nuances.
- **7.5** **Delegation / override configuration UI.**
- **7.6** Future **"Ops/Finance" role** to relieve the Admin bottleneck.
- **7.7** **Employee/Recruiter attendance self check-in** endpoint (today attendance is manager/Admin-marked only; there is no self-mark route). Decided during P2 (2026-07-27) to add in a later phase.
