"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import { apiRequest, setAccessToken } from "@/lib/api";
import { roleRoutes } from "@/lib/auth";

export default function LoginPage() {
  const router = useRouter();
  const [form, setForm] = useState({ email: "", password: "", workspaceSlug: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [challenge, setChallenge] = useState(""); // set when MFA is required
  const [mfaCode, setMfaCode] = useState("");

  const completeSession = (data) => {
    setAccessToken(data.token); // in-memory only (TOS-013)
    localStorage.setItem("user", JSON.stringify(data.user));
    if (data.company) {
      localStorage.setItem("company", JSON.stringify(data.company));
    } else {
      localStorage.removeItem("company");
    }
    const dest = roleRoutes[data.user.role] || "/dashboard";
    if (data.user.role === "Admin" && data.company && !data.company.onboardingCompletedAt) {
      router.replace("/onboarding");
      return;
    }
    router.replace(dest);
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const body = {
        email: form.email,
        password: form.password,
        ...(form.workspaceSlug.trim() ? { workspaceSlug: form.workspaceSlug.trim().toLowerCase() } : {})
      };
      const data = await apiRequest("/auth/login", { method: "POST", body: JSON.stringify(body) });
      if (data.mfaRequired) {
        setChallenge(data.challenge); // show the second-factor step
        return;
      }
      completeSession(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const onVerifyMfa = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await apiRequest("/auth/mfa/verify", {
        method: "POST",
        body: JSON.stringify({ challenge, code: mfaCode.trim() })
      });
      completeSession(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
        <div className="card">
          <h1 className="text-2xl font-bold text-slate-900">Sign in</h1>
          <p className="mt-2 text-sm text-slate-600">Use your work email. If your email is on multiple workspaces, enter your workspace slug.</p>

          {challenge ? (
            <form onSubmit={onVerifyMfa} className="mt-8 space-y-4">
              <div>
                <label htmlFor="login-mfa" className="mb-1 block text-xs font-medium text-slate-700">Two-factor code</label>
                <input
                  id="login-mfa"
                  className="input-field"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  placeholder="6-digit code or backup code"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                />
                <p className="mt-1 text-xs text-slate-500">Enter the code from your authenticator app, or a backup code.</p>
              </div>
              {error ? <p className="text-sm text-red-600">{error}</p> : null}
              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? "Verifying…" : "Verify"}
              </button>
              <button
                type="button"
                className="w-full text-center text-xs text-slate-500 hover:text-slate-700"
                onClick={() => {
                  setChallenge("");
                  setMfaCode("");
                  setError("");
                }}
              >
                Back to sign in
              </button>
            </form>
          ) : (
          <form onSubmit={onSubmit} className="mt-8 space-y-4">
            <div>
              <label htmlFor="login-workspace" className="mb-1 block text-xs font-medium text-slate-700">Workspace slug (optional)</label>
              <input
                id="login-workspace"
                className="input-field"
                value={form.workspaceSlug}
                onChange={(e) => setForm({ ...form, workspaceSlug: e.target.value })}
                placeholder="e.g. acme-inc"
              />
              <p className="mt-1 text-xs text-slate-500">Shown after signup and in Settings. Required if your email exists on more than one workspace.</p>
            </div>
            <div>
              <label htmlFor="login-email" className="mb-1 block text-xs font-medium text-slate-700">Email</label>
              <input
                id="login-email"
                className="input-field"
                type="email"
                required
                autoComplete="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="login-password" className="mb-1 block text-xs font-medium text-slate-700">Password</label>
              <input
                id="login-password"
                className="input-field"
                type="password"
                required
                autoComplete="current-password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </div>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? "Signing in…" : "Sign in"}
            </button>
            <p className="text-right text-sm">
              <Link href="/forgot-password" className="font-semibold text-indigo-600 hover:text-indigo-500">
                Forgot password?
              </Link>
            </p>
          </form>
          )}
          <p className="mt-6 text-center text-sm text-slate-600">
            New to DMAG's TalentOS?{" "}
            <Link href="/signup" className="font-semibold text-indigo-600 hover:text-indigo-500">
              Create a workspace
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
