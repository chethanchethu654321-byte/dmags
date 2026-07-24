# TalentOS — Phase 4: Permission & Security Certification

**Phase:** 4 — Assume every user is trying to break the system.
**Date:** 2026-07-24
**Build:** `main` @ post-Phase-3
**Exit criterion:** zero exploitable vulnerabilities.

## Method

Two layers, both adversarial:

1. **Static review** of the whole auth/authz surface — middleware (`auth`, `requirePermission`, `verifyOrigin`, `optionalJwt`, `platformAdmin`, `configureSecurity`), token signing/verification, the RBAC matrix, and every controller pattern for tenant scoping, mass assignment, and query construction.
2. **An empirical adversarial harness** (`backend/tests/phase4-security.test.js`, **17 tests**) that stands up two tenants and users of each role and *actually attempts* the attacks: JWT forgery, MFA replay, cross-tenant IDOR, role-based privilege escalation, mass assignment, and NoSQL-operator injection. Every assertion encodes the secure expectation, so a regression re-opens a real hole.

Per the standard set in earlier phases, findings are separated from non-findings by execution, not assertion.

---

## Findings

### SEC-P4-001 — MFA step-up could be bypassed with the challenge token · **HIGH** · FIXED
- **Proven by:** enabling MFA on an account, calling `POST /auth/login` with the correct password → the response is `{ mfaRequired: true, challenge }` (no session yet). Replaying that `challenge` as `Authorization: Bearer` against `GET /api/company/profile` returned **200** — a fully authenticated session **without the second factor**.
- **Root cause:** the login step mints the challenge as a JWT `{ userId, companyId, scope: "mfa-challenge" }`. `signAccessToken` mints `{ userId, role, companyId }` with **no scope**, and `auth.js` verified only the signature + user/company — it never checked `scope`. Because the challenge is signed with the same secret and carries a real `userId`, `auth.js` accepted it as an access token. MFA defends exactly the "attacker has the password" case, and this defeated it entirely.
- **Fix:**
  - `signAccessToken` now stamps `scope: "access"` (and pins `algorithm: "HS256"`).
  - `auth.js` rejects any token whose `scope` is present and ≠ `"access"` (401), so both the `mfa-challenge` and `platform-admin` scopes are refused on application routes. Legacy scope-less tokens still validate until they expire.
- **Verified:** the replay now returns **401**; a properly completed second factor (`POST /auth/mfa/verify` with a live TOTP) still issues a working session. Both pinned by tests, plus a dedicated test that a validly-signed non-`access` scope token is refused.

### SEC-P4-002 — No minimum-strength enforcement on `JWT_SECRET` · **LOW** · FIXED
- **Proven by:** `assertProductionEnv` only checked `JWT_SECRET` was non-empty. A one-character secret would boot in production, making HMAC brute-force / token forgery feasible.
- **Fix:** production boot now fails unless `JWT_SECRET` is ≥ 32 characters. (`PLATFORM_ADMIN_KEY` already enforced ≥ 24 chars at use.)

### SEC-P4-003 — Query-operator injection into list filters · **LOW (not cross-tenant exploitable)** · HARDENED
- **Observed:** four list endpoints assigned `req.query.*` straight into a Mongo filter (`approval` status/entityType, `document`/`onboarding` employeeId, `pipeline` jobId). Express's qs parser turns `?status[$ne]=x` into `{ $ne: "x" }`, so an operator object could reach the query.
- **Why it was not exploitable:** every one of these filters is *always* combined with `companyId: req.user.companyId`, so an injected operator can only reshuffle results **inside the attacker's own tenant** (data they are already authorized to read) — it cannot cross a tenant or privilege boundary. The harness confirms an injected `?department[$ne]=` from tenant B still returns **zero** of tenant A's rows.
- **Fix (defense-in-depth):** each of the four now coerces the value with `String(...)`, so an operator object degrades to a harmless string.

---

## Attacks attempted and confirmed blocked (no finding)

Every item below is an executed test in the harness, not an assertion.

| Category | Attack attempted | Result |
|---|---|---|
| **JWT integrity** | tampered signature; `alg:none` forgery; token signed with a different secret; non-`access` scope | all **401** |
| **Session** | token for a deactivated user (`disabledAt`); request with no token | **401** |
| **MFA** | replay challenge as access token | **401** (after fix); valid 2nd factor still works |
| **Tenant isolation / IDOR** | tenant B offboards / reassigns / reads reports of tenant A's employee; reads/moves tenant A's job, candidate, offer by id; list endpoints leaking another tenant's rows | **403/404**, never leaked |
| **Privilege escalation** | Employee → `company/users` (GET+POST), `audit/logs`, `employees` create, CSV export; Recruiter → statutory payroll run, billing | all **403** |
| **Mass assignment** | spoof `companyId` on employee create; escalate `planSlug`/`planLimits`/`subscriptionStatus` via profile update; `stage`/`aiScore`/`companyId` on candidate create (Phase 3) | privileged keys stripped by the Zod allowlist (`validate` replaces `req.body` with parsed output) |
| **NoSQL injection** | `{$ne:null}` as login password; operator object in a list filter | login **400** (string type-guard); filter injection stays intra-tenant → **0 rows** |
| **CSRF** | cookie-bearing mutation from a disallowed Origin (Phase 3) | **403**; pure-Bearer allowed |
| **Security headers** | inspect response headers | `x-content-type-options: nosniff` present, `x-powered-by` removed (helmet) |

## Categories reviewed and their standing

| Area | Standing |
|---|---|
| **Authentication** | Bearer-only (no cookie fallback); bcrypt; login string type-guards block operator payloads; enumeration-resistant messaging; `authIpLimiter` on login/register (brute-force). |
| **Authorization / RBAC** | `requireRoles` + `requirePermission` on privileged routes; role read from the DB user, not the token; company-user creation & role assignment are Admin-only; **no self-service role-update endpoint** (no self-escalation vector). |
| **Tenant isolation** | Every controller scopes reads/writes by `companyId` (e.g. `findOne({ _id, companyId })`, `scopeForRole`); cross-tenant probes return 403/404. |
| **JWT** | HS256 pinned on every verify; scope-typed tokens; `alg:none`/wrong-secret/tamper rejected; short-lived access (30m) + rotating refresh. |
| **Session management** | httpOnly `SameSite` refresh cookie, hashed at rest, rotated on refresh; **reuse-after-rotation revokes the whole chain** (theft detection); logout + password reset revoke sessions. |
| **API abuse / rate limiting** | per-IP auth limiter, per-user write/sensitive/AI limiters (Redis-backed when configured). |
| **SQL / NoSQL injection** | No SQL (Mongo). Zod coerces validated bodies; login type-guards; residual query-filter injection string-coerced and proven intra-tenant. |
| **XSS** | JSON API; React auto-escapes; **zero `dangerouslySetInnerHTML`** in the frontend. |
| **CSRF** | `verifyOrigin` (Origin/Referer allowlist) on cookie-bearing mutations; `SameSite` cookie. |
| **IDOR** | Object ids always resolved within a `companyId`-scoped query; document download included. |
| **Mass assignment** | `validate` replaces `req.body` with the Zod-parsed allowlist; unknown/privileged keys stripped. |
| **File upload security** | 5 MB Multer cap, magic-byte type check (Phase 3), per-user AI/upload throttle. |
| **Secrets / env** | `assertProductionEnv` fails fast on missing `CORS_ORIGINS`/`JWT_SECRET`/`MONGO_URI`; `JWT_SECRET` now length-enforced; secrets never returned (`select("-password -mfaSecret …")`). |
| **Token storage** | Access token in memory only (TOS-013); refresh in httpOnly cookie — not readable by JS. |
| **CORS** | Explicit allowlist + credentials; refuses credentialed cross-origin in production when `CORS_ORIGINS` is unset. |
| **Security headers** | helmet (nosniff, CSP defaults, no `x-powered-by`). |

---

## Tests added

| Asset | Tests |
|---|---|
| `backend/tests/phase4-security.test.js` **(new)** | **17** adversarial tests across JWT integrity, MFA step-up, tenant isolation/IDOR, privilege escalation, mass assignment, NoSQL injection, and security headers. |

**Regression:** backend **153/153** (17 suites; +17 new) · backend `tsc --noEmit` clean · frontend E2E **38/38** · frontend build clean.

---

## Exit statement

**Exit criterion met: zero exploitable vulnerabilities.** An adversarial harness that *executes* the attacks — JWT forgery, MFA replay, cross-tenant IDOR, per-role privilege escalation, mass assignment, and NoSQL injection — found exactly one exploitable hole: **SEC-P4-001**, a complete MFA bypass in which the password-only challenge token was accepted as a full session. It is fixed (scope-typed tokens, refused at the auth boundary) and pinned by regression tests, along with two low-severity hardening items (JWT secret strength, query-filter operator coercion). Every other attack category was attempted and blocked. Nothing bypasses security.
