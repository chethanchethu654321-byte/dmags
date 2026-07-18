# TalentOS — Phased Build Plan to a Complete Product

**Source of truth:** [AUDIT-REPORT.md](AUDIT-REPORT.md) (30 findings) + product-owner observations (2026-07-18).
**Where we are:** Phase 1 (auth/security hardening) and Phase 2 (plan limits, ops console, exports, uploads, scale prep) are shipped on `main`. This plan covers **Phase 3 → Phase 10**, after which TalentOS is a complete, enterprise-ready HRIS + ATS + Staffing platform.

**How to read this:** phases are ordered by dependency and risk. Each phase has a theme, scope, exit criteria, and the audit IDs (TOS-xxx) it closes. Do them in order — later phases assume earlier ones. A cross-cutting **Engineering Foundations** track runs alongside every phase.

---

## Product-owner observations — where they land in the plan

| # | Observation | Verified? | Phase |
|---|---|---|---|
| A | Candidate creation only offers bulk (raw JSON); need **manual create one-by-one** | ✅ Confirmed — no single-create form exists, only `bulkRaw` textarea | **Phase 4** |
| B | Need to **upload bulk resumes** (multiple PDF/Word files) to auto-create candidates | ✅ Confirmed — bulk is JSON-paste only, no file ingestion | **Phase 4** |
| C | "Rank local candidate" / resume match still accepts only `.txt/.html`; must accept **PDF & Word** | ✅ Confirmed — input `accept=".txt,.md,.csv,.html"` (line 644); Phase 2 handler was updated but the input filter was not | **Phase 4** (hotfix candidate — can ship immediately) |

Observation C is a ~10-minute fix (widen the `accept` attribute; the server handler already supports PDF/DOCX). It can ship as a standalone hotfix before Phase 3 if desired.

---

## Cross-cutting track: Engineering Foundations (runs through all phases)

These are not a phase — they are adopted incrementally starting in Phase 3 and maintained forever:

- **Validation layer (Zod)** — one schema per endpoint; kills mass assignment (TOS-001) and fixes 500-on-bad-input (TOS-009). *Adopt in Phase 3, extend every phase.*
- **TypeScript migration** — start with models + services + new code in Phase 3; migrate controllers opportunistically. New files are TS from Phase 3 on.
- **ESLint + Prettier + pre-commit hooks** — Phase 3, day 1.
- **Test coverage discipline** — every new endpoint ships with tests; add Playwright E2E for the frontend in Phase 3.
- **Shared UI kit** — toast system, form field with error association, modal, table, empty state, skeleton loader. Built in Phase 3, reused everywhere (fixes TOS-014, TOS-023, TOS-025 incrementally).
- **Consistent API envelope** — `{ page, limit, total, data }` everywhere (TOS-016). Establish in Phase 3.

---

## Phase 3 — Security & Correctness Gate  *(the "safe for first paying customer" line)*
**Theme:** Close every P0/P1 from the audit. Nothing customer-facing ships until this is done.
**Duration estimate:** 3–4 weeks.

**Scope:**
1. **Kill mass assignment** — field allowlists (`pick()` + Zod) on every create/update; strip `companyId/_id/timestamps/computed` server-side. *(TOS-001)*
2. **CSRF defense** — Origin/Referer allowlist middleware on all state-changing routes now; double-submit CSRF token this phase. *(TOS-002)*
3. **Remove platform god-key from the browser** — move `/platform` behind a real server-side operator login with its own accounts + short-lived tokens; kill the sessionStorage header key. *(TOS-024)*
4. **ValidationError → 400** global mapping with field-level messages. *(TOS-009)*
5. **Status state machines** — validate offer/reimbursement/leave/candidate status enums and legal transitions. *(TOS-010)*
6. **Atomic seat/plan enforcement** — conditional `$inc` counter or unique-index seat table; kill the TOCTOU race. *(TOS-003)*
7. **Audit logging on every approval + payroll run + hire.** *(TOS-011)*
8. **Rate-limit AI + all write endpoints** per tenant (protect OpenAI spend + DoS). *(TOS-021)*
9. **Harden resume upload** — magic-byte sniffing, DOCX decompression cap, worker-thread parsing, per-tenant throttle. *(TOS-022)*
10. **Access token to memory** (out of localStorage), hydrate from refresh cookie on load. *(TOS-013)*
11. **Enforce email verification** for sensitive actions (configurable). *(TOS-019)*

**Exit criteria:** Independent re-run of the audit shows zero CRITICAL and zero HIGH security findings. Origin+CSRF tests green. Mass-assignment penetration attempts rejected by tests.

---

## Phase 4 — Recruiting Experience Completion  *(includes all three product-owner observations)*
**Theme:** Make the core ATS loop trustworthy and usable by a real recruiter.
**Duration estimate:** 3–4 weeks.

**Scope:**
1. **Manual "Add Candidate" form** — proper UI form (name, email, phone, skills, experience, job) hitting the existing `POST /api/candidates`; inline validation, duplicate warning. *(Observation A)*
2. **Bulk resume upload → candidates** — drag-drop multiple PDF/DOCX/TXT files; server extracts text (existing `resumeExtract`), parses each (existing AI parser), previews parsed candidates for confirmation, then creates them against a selected job. Store the original file (see Phase 5 document vault). *(Observation B)*
3. **Fix resume-match file picker** — widen `accept` to `.pdf,.doc,.docx,.txt` on the "rank local candidate" input; server already supports it. *(Observation C — shippable now)*
4. **CSV/XLSX bulk import** — replace the raw-JSON textarea with a spreadsheet upload + column mapper + row-level error report. *(retires TOS-030 JSON-paste UX)*
5. **Offer → Hire → Employee workflow integrity** — accepting an offer advances the candidate; conversion asserts Hired/accepted state; declining blocks conversion; one source of truth. *(TOS-004)*
6. **Candidate profile page** — timeline (stage history, interviews, offers, resume, score rationale) instead of just a Kanban card.
7. **Job lifecycle guards** — soft-delete; block/cascade when candidates/interviews reference a job; job status affects pipeline. *(TOS-026)*
8. **Interview scheduling correctness** — validate interviewer is a tenant user; store/compare UTC; include all relevant statuses; calendar-invite hook (stub for Phase 9). *(TOS-006)*
9. **Server-side unified search** — text indexes + `/api/search?q=` across candidates/jobs/employees; replace client-side 50-row filter. *(TOS-015)*

**Exit criteria:** A recruiter can add candidates three ways (manual, bulk resumes, spreadsheet), move them through a coherent pipeline that stays consistent with offers and conversion, and find anyone via real search.

---

## Phase 5 — Core HR Lifecycle Completion
**Theme:** Complete the employee lifecycle the audit flagged as half-missing.
**Duration estimate:** 4–6 weeks.

**Scope:**
1. **Offboarding / exit module** — separation types, last working day, exit checklist, **revoke login + sessions**, reclaim seat, retain record as `Exited`. *(TOS-005)*
2. **Document management vault** — upload/store employee & candidate documents (ID/KYC, contracts, resumes) with access control; virus scan; retention policy.
3. **Offer-letter PDF + e-signature** — generate branded offer PDFs (pdfkit already present); e-sign flow (self-hosted token flow now, DocuSign integration in Phase 9). *(TOS-018)*
4. **Onboarding checklists** — task templates, assignees, due dates, progress tracking (the current "onboarding complete" is a single timestamp).
5. **Employee self-service** — employees edit their own profile with approval workflow; view documents/payslips.
6. **Leave engine v2** — working-day calculation honoring the Holiday calendar + weekend config; overlap detection; accrual/carry-forward/encashment; comp-off. Convert `Leave.fromDate/toDate` from String to Date. *(TOS-007)*
7. **Attendance v2** — bulk daily marking, regularization workflow, HH:mm validation, optional geo/IP; monthly muster view. *(TOS-017)*
8. **Org chart / reporting hierarchy** — manager relationships, team views.

**Exit criteria:** An employee can be hired, onboarded (checklist), managed, and offboarded end-to-end; documents are stored and access-controlled; leave/attendance numbers are trustworthy.

---

## Phase 6 — Payroll & Compliance
**Theme:** Turn "salary math" into real, defensible payroll — or scope it honestly until then.
**Duration estimate:** 6–8 weeks (one country).
**Product-owner decision (2026-07-18):** Commit to **full India statutory payroll (PF / ESI / Professional Tax / TDS)** as a core differentiator. The relabel in item 1 is an interim measure only until the statutory engine ships.

**Scope:**
1. **Immediate (Phase 3/4 quick win, restated here):** relabel "Payroll" → "Salary Register / Payroll Inputs" until statutory features exist. *(TOS-008)*
2. **Statutory payroll (target country first — India, given Razorpay):** PF, ESI, professional tax, TDS with tax-regime slabs; investment declarations; pay-cycle locking.
3. **Payslip PDFs** + employee payslip download.
4. **Statutory reports** — PF/ESI/PT challans, Form 16/24Q, CTC register.
5. **Full & final settlement** integrated with offboarding (Phase 5).
6. **Payroll approval workflow** + audit + immutable finalized runs.
7. **Reimbursement → payroll linkage** with policy engine and receipt storage (uses Phase 5 vault). *(TOS-012)*

**Exit criteria:** A finance team can run a compliant monthly payroll for the target country, produce payslips and statutory reports, and lock the cycle.

---

## Phase 7 — Staffing / C2H Suite  *(the differentiator)*
**Theme:** Build the staffing capability that is currently just a `staffingMeta` blob — this is TalentOS's wedge against Workday/Zoho.
**Duration estimate:** 5–7 weeks.

**Scope:**
1. **Client & Vendor master** — proper models (not a blob), contacts, rate cards, contracts.
2. **Submission tracking** — candidate submissions per client, client-side interview/feedback tracking.
3. **Bench management** — available consultants, skills, redeployment pipeline.
4. **C2H conversion tracking** — contract → permanent milestones.
5. **Margin & markup** — bill rate vs pay rate, margin dashboards.
6. **Timesheets → client invoicing** — consultant timesheets, approval, generate client invoices, tie to payroll payout.
7. **PO/SOW management.**

**Exit criteria:** A staffing agency can manage clients/vendors, submit and deploy consultants, track margin, and invoice clients from timesheets.

---

## Phase 8 — Analytics, Reports & Automation
**Theme:** Insight and hands-off operations.
**Duration estimate:** 4–6 weeks.

**Scope:**
1. **Reporting engine** — leave register, attendance muster, CTC, pipeline/funnel, offer report, attrition; scheduled + exportable (beyond the 5 raw CSVs).
2. **Role dashboards** — time-to-hire, source-of-hire, funnel conversion, offer-acceptance, recruiter productivity, attrition/retention, headcount trends, payroll cost trends; drill-down; pre-aggregation/caching (current analytics aggregate live per request).
3. **Workflow / approval-chain engine** — configurable multi-step approvals (leave, reimbursement, offer, payroll).
4. **Scheduled jobs** — leave accrual, trial reminders, document-expiry alerts, probation-end, birthdays/anniversaries.
5. **Notification center** — in-app + email; templated; per-event triggers.

**Exit criteria:** HR leaders get trustworthy dashboards and scheduled reports; routine approvals and reminders run automatically.

---

## Phase 9 — Integrations & Platform
**Theme:** Fit into the enterprise tool ecosystem.
**Duration estimate:** 6–8 weeks.

**Scope:**
1. **SSO (SAML/OIDC) + SCIM provisioning** + **MFA/2FA.** *(enterprise gate)*
2. **Granular / custom RBAC** — custom roles, field-level permissions, delegation.
3. **Calendar integration** (Google/Outlook) for interviews; **Slack/Teams** notifications.
4. **Job boards** (LinkedIn/Naukri/Indeed) inbound.
5. **Accounting** (QuickBooks/Tally/Zoho Books) for invoices/payroll.
6. **E-sign** (DocuSign) upgrade of Phase 5 flow; **background-check** vendors.
7. **Public API + API keys + outbound webhooks.**

**Exit criteria:** TalentOS authenticates via a customer's IdP, provisions users via SCIM, and exchanges data with their calendar, chat, accounting, and hiring tools.

---

## Phase 10 — Enterprise Hardening, Scale & Certification
**Theme:** Make it enterprise-grade and provable.
**Duration estimate:** ongoing / 8–12 weeks concentrated.

**Scope:**
1. **Accessibility (WCAG 2.1 AA)** — labels, aria, focus management, contrast, keyboard nav, skip links; replace `window.prompt`. *(TOS-023, TOS-024 UX)*
2. **Responsive/mobile** pass across all screens; empty-state + loading-state design system. *(TOS-025)*
3. **i18n / multi-currency / timezones per user.**
4. **Performance at scale** — caching, pre-aggregation, virtualized tables, bundle optimization; load-test to target (k6 script exists).
5. **Optimistic concurrency** (`__v` version checks) across editable records. *(TOS-027)*
6. **Reliability** — readiness vs liveness probes (Redis/SMTP/Stripe), error boundaries, graceful degradation. *(TOS-028, TOS-014)*
7. **Test coverage** — frontend E2E (Playwright), Stripe webhook tests, contract tests; target ≥70% on money paths. *(TOS-029)*
8. **Compliance** — SOC 2 Type II, DPA, data residency, GDPR/DPDP data-subject requests, status page + SLA, sandbox environment.
9. **Complete TypeScript migration.**

**Exit criteria:** Passes an enterprise security + procurement review; accessible; scales to target tenants; certified.

---

## Best features to add (competitive standouts, folded into phases above)

| Feature | Why it wins | Phase |
|---|---|---|
| **AI-native recruiting** — embeddings-based JD↔candidate matching, resume ranking, fuzzy dedup, interview-note summarization, bias flags | Current scoring is keyword overlap; real AI matching is a genuine differentiator | 4 (matching) / 8 (summaries, attrition) |
| **Purpose-built staffing/C2H suite** | Incumbents treat staffing as an afterthought — this is the wedge | 7 |
| **Approval-chain workflow engine** as a first-class, transparent, auditable feature | Enterprises buy on trustworthy approvals | 8 |
| **India-first statutory payroll + Razorpay** | Underserved by global suites; you already integrate Razorpay | 6 |
| **One-click compliance/report library** | Removes the #1 HR manual-work pain | 6 / 8 |
| **Bulk resume → ranked shortlist in one flow** | Upload 50 resumes, get a ranked shortlist against a job instantly — demo magic | 4 |
| **Employee self-service mobile experience** | Adoption driver; incumbents' mobile UX is weak | 5 / 10 |
| **Attrition & anomaly prediction** | Executive-level insight most SMB tools lack | 8 |

---

## Sequencing summary

```
[DONE] Phase 1  Auth & security hardening
[DONE] Phase 2  Plan limits, ops console, exports, uploads, scale prep
 →     Phase 3  Security & Correctness Gate         (P0/P1 — blocks GA)
       Phase 4  Recruiting Experience Completion    (your 3 observations + ATS integrity)
       Phase 5  Core HR Lifecycle Completion        (offboarding, docs, leave/attendance v2)
       Phase 6  Payroll & Compliance
       Phase 7  Staffing / C2H Suite                (differentiator)
       Phase 8  Analytics, Reports & Automation
       Phase 9  Integrations & Platform             (SSO/SCIM/MFA + ecosystem)
       Phase 10 Enterprise Hardening, Scale & Cert
       ── cross-cutting: Zod validation · TypeScript · UI kit · tests · a11y ──
```

**Recommended immediate action:** ship Observation C (widen resume `accept` to PDF/Word) as a one-line hotfix, then start **Phase 3** — because until the security gate is closed, everything built on top inherits the same critical holes.

**"Complete product" definition:** after Phase 10, TalentOS is a secure, accessible, compliant, integration-ready platform covering the full recruit→hire→onboard→manage→pay→offboard lifecycle plus a differentiated staffing suite and AI-native recruiting — with nothing from the audit or these observations left open.
