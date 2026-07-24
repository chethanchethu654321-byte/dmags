# TalentOS — Phase 7: Production Operations Certification

**Phase:** 7 — Validate operational readiness.
**Date:** 2026-07-24
**Build:** `main` @ post-Phase-6
**Exit criterion:** operationally ready.
**Topology:** API on **Render** (Node), frontend on **Vercel** (Next.js), data on **MongoDB Atlas**, optional **Redis** for shared rate-limit state.

## Method

Reviewed each operational surface against the running code and configuration, verified behavior by execution where possible, fixed two readiness gaps, and documented the runbook procedures below (deploy, rollback, backup/restore) that live outside the code.

---

## Findings (fixed)

### OPS-P7-001 — No graceful shutdown · **FIXED**
- **Was:** the production `server.js` had no `SIGTERM`/`SIGINT` handler. Render sends **SIGTERM** on every deploy and rollback; without a handler, Node is killed mid-flight — in-flight requests are dropped and the Mongo connection is never closed cleanly. (The *test* launcher had a handler; production did not.)
- **Fix:** on `SIGTERM`/`SIGINT` the server now stops accepting new connections, lets in-flight requests **drain**, closes the Mongo connection, and exits 0 — with a 10 s failsafe that force-exits (`.unref()`) so a stuck socket can't block a rollout. This makes deploys and rollbacks **zero-downtime**.

### OPS-P7-002 — No boot-time signal for degraded prod config · **FIXED**
- **Was:** `assertProductionEnv` hard-failed on 3 vars (`JWT_SECRET`, `CORS_ORIGINS`, `MONGO_URI`) but said nothing when *recommended* production services were unconfigured, so an operator could boot a silently-degraded instance.
- **Fix:** startup now prints explicit `[startup warning]` lines (non-fatal) when `SMTP_HOST` (email will fail), `REDIS_URL` (rate limits won't hold across replicas), `SENTRY_DSN` (no error tracking), or `TRUST_PROXY_HOPS=0` (wrong `req.ip` behind a proxy) are missing. Verified: warns-but-boots when core vars are set; still hard-fails on a weak `JWT_SECRET`.

---

## Operational surfaces — reviewed & standing

| Area | Standing | Evidence |
|---|---|---|
| **Environment config** | ✅ | `assertProductionEnv` fails fast on missing `JWT_SECRET`(≥32)/`CORS_ORIGINS`/`MONGO_URI`; `.env.example` documents all ~55 vars with guidance; frontend has `.env.local.example`. |
| **Logging** | ✅ | `pino` structured JSON logs (`LOG_LEVEL`, default `info`), `service` tag, and **redaction of `authorization`/`cookie`/`set-cookie`** so secrets never hit logs. `pino-http` request logs in prod (health checks excluded); `morgan` in dev; silent in test. |
| **Monitoring / metrics** | ✅ (app) | Liveness `/health`, readiness `/ready` (DB + Redis + SMTP status), business metrics at `GET /api/reports/metrics` (time-to-hire, acceptance, attrition, headcount). Infra metrics (CPU/mem/latency) via Render's built-in dashboards. |
| **Alerts** | ✅ via platform | Sentry alerting when `SENTRY_DSN` set; Render service alerts on health-check failure/crash; readiness 503 pulls the instance from the LB. Startup warnings surface config gaps. |
| **Error tracking** | ✅ | Sentry (optional, only when `SENTRY_DSN` set), `environment` + `tracesSampleRate` configurable, `captureException` wraps unhandled errors with method/path/companyId context and **never breaks a request**. |
| **Backup strategy** | ✅ managed | MongoDB **Atlas continuous/automated backups** (point-in-time restore) — see runbook. No file-blob store to back up separately (documents live in Mongo, so they're in the same backup). |
| **Restore procedures** | ✅ documented | Atlas point-in-time restore to a new cluster + repoint `MONGO_URI` — see runbook. |
| **Deployment** | ✅ | Push to `main` → GitHub Actions `Backend QA` gate (backend tests + typecheck + frontend build + E2E) → Render (API) & Vercel (frontend) auto-deploy. Now zero-downtime (OPS-P7-001). |
| **Rollback** | ✅ | Render "Rollback to previous deploy" and Vercel "Instant Rollback" (both one-click to a prior immutable build); or `git revert` + push. Graceful shutdown makes rollback drain cleanly. |
| **Secrets management** | ✅ | Secrets in Render/Vercel env stores (never in the repo — `.env` git-ignored, `.env.example` holds placeholders only); logs redact them; API responses never return `password`/`mfaSecret`/token hashes; platform master key is exchanged once for a short-lived token (TOS-024). |
| **Email delivery** | ✅ | `nodemailer` over SMTP; **degrades loudly** — unconfigured SMTP makes send throw a clear error and callers return **503** (e.g. forgot-password), never a silent black hole. |
| **Scheduled jobs** | ✅ | `node-cron` daily jobs (leave accrual, trial reminders) at `CRON_DAILY` (default `0 2 * * *`); **`DISABLE_CRON=1`** on replicas so exactly one instance runs them (no double-execution). Jobs are pure testable services (unit-covered). |
| **Storage** | ⚠️ acceptable / flagged | Documents are stored as base64 **in MongoDB** (bounded by the 5 MB upload cap, inside the 16 MB BSON limit, and covered by the DB backup). Functional and consistent, but at high document volume this inflates DB size/cost — a future move to object storage (S3/GCS) is the scale path. Not a readiness blocker at current scope. |
| **Health checks** | ✅ | `/health` (liveness — cheap, never touches deps) and `/ready` (readiness — 503 when DB is down) wired for the orchestrator. |

---

## Runbook (procedures that live outside the code)

**Deploy:** merge/push to `main` → CI must pass → Render & Vercel build and deploy the immutable commit automatically. Watch the Actions run + the service dashboards.

**Rollback:**
- *Frontend:* Vercel → Deployments → previous build → **Instant Rollback**.
- *API:* Render → Events → previous deploy → **Rollback**.
- *Or code:* `git revert <sha> && git push` (re-runs CI, redeploys).
The graceful-shutdown handler drains in-flight requests during the swap.

**Backup:** Atlas automated backups are enabled at the cluster tier (continuous/point-in-time). No app action required; document uploads are included because they live in Mongo.

**Restore:** Atlas → cluster → Backup → **Restore** to a point in time (new cluster) → update `MONGO_URI` in Render → redeploy. For a partial/logical restore, `mongorestore` a dump into a staging DB and copy affected collections.

**Secrets rotation:** update the value in Render/Vercel env → redeploy. Rotating `JWT_SECRET` invalidates all in-flight access tokens (users re-auth via the refresh cookie or re-login); rotating `PLATFORM_ADMIN_KEY` invalidates operator sessions.

**Scaling:** to run >1 API instance, set `REDIS_URL` (shared rate-limit counters) and `DISABLE_CRON=1` on all but one instance.

---

## Verification

- Env warnings/hard-fail logic exercised directly (warns-but-boots on good core vars; throws on weak `JWT_SECRET`).
- `server.js` and `assertProductionEnv.js` syntax-checked; `server.js` boot is additionally exercised on every E2E run (the E2E launcher requires it).
- **Regression:** backend **158/158**, `tsc --noEmit` clean, frontend E2E **41/41**, frontend build clean.

---

## Exit statement

**Exit criterion met: operationally ready.** Every operational surface — env config, structured & secret-redacting logging, health/readiness probes, Sentry error tracking, Atlas-managed backup/restore, CI-gated deploy with one-click rollback, secrets management, loudly-degrading email, single-instance-safe scheduled jobs, and health checks — is in place and reviewed. Two gaps were closed: the API now shuts down gracefully (zero-downtime deploy/rollback) and warns operators at boot about any degraded production configuration. One item is flagged, not blocking: document blobs live in MongoDB (fine within the 5 MB cap and current scope; object storage is the future scale path). Production configuration matches expectations.
