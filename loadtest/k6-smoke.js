/**
 * k6 smoke/load test for the TalentOS API.
 *
 * Usage (requires k6: https://k6.io):
 *   k6 run loadtest/k6-smoke.js \
 *     -e BASE_URL=https://your-api.onrender.com \
 *     -e EMAIL=admin@yourco.com -e PASSWORD='YourPassword123!' \
 *     [-e WORKSPACE_SLUG=your-slug] [-e VUS=20] [-e DURATION=2m]
 *
 * Run against a STAGING workspace, not production customer data.
 */
import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:5000";
const EMAIL = __ENV.EMAIL || "";
const PASSWORD = __ENV.PASSWORD || "";
const WORKSPACE_SLUG = __ENV.WORKSPACE_SLUG || "";

export const options = {
  vus: Number(__ENV.VUS) || 10,
  duration: __ENV.DURATION || "1m",
  thresholds: {
    http_req_failed: ["rate<0.01"], // <1% errors
    http_req_duration: ["p(95)<800"] // 95% of requests under 800ms
  }
};

export function setup() {
  if (!EMAIL || !PASSWORD) {
    throw new Error("Pass -e EMAIL=... -e PASSWORD=... (staging admin account)");
  }
  const body = { email: EMAIL, password: PASSWORD };
  if (WORKSPACE_SLUG) body.workspaceSlug = WORKSPACE_SLUG;
  const res = http.post(`${BASE_URL}/api/auth/login`, JSON.stringify(body), {
    headers: { "Content-Type": "application/json" }
  });
  check(res, { "login succeeded": (r) => r.status === 200 });
  const token = res.json("token");
  if (!token) throw new Error(`Login failed: ${res.status} ${res.body}`);
  return { token };
}

export default function (data) {
  const headers = {
    Authorization: `Bearer ${data.token}`,
    "Content-Type": "application/json"
  };

  const health = http.get(`${BASE_URL}/health`);
  check(health, { "health 200": (r) => r.status === 200 });

  const profile = http.get(`${BASE_URL}/api/company/profile`, { headers });
  check(profile, { "profile 200": (r) => r.status === 200 });

  const jobs = http.get(`${BASE_URL}/api/jobs?limit=20`, { headers });
  check(jobs, { "jobs 200": (r) => r.status === 200 });

  const employees = http.get(`${BASE_URL}/api/employees?limit=20`, { headers });
  check(employees, { "employees 200": (r) => r.status === 200 });

  const board = http.get(`${BASE_URL}/api/pipeline?limitPerStage=20`, { headers });
  check(board, { "pipeline 200": (r) => r.status === 200 });

  const analytics = http.get(`${BASE_URL}/api/analytics/dashboard`, { headers });
  check(analytics, { "analytics 200 or 403 (plan-gated)": (r) => r.status === 200 || r.status === 403 });

  sleep(1);
}
