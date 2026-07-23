"use client";

import { useState } from "react";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import { apiRequest } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [form, setForm] = useState({ email: "", workspaceSlug: "" });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const body = {
        email: form.email,
        ...(form.workspaceSlug.trim() ? { workspaceSlug: form.workspaceSlug.trim().toLowerCase() } : {})
      };
      const data = await apiRequest("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify(body)
      });
      setMessage(data.message || "If that email is registered, a reset link has been sent.");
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
          <h1 className="text-2xl font-bold text-slate-900">Reset your password</h1>
          <p className="mt-2 text-sm text-slate-600">
            Enter your work email and we&apos;ll send you a link to choose a new password. The link is valid for 30
            minutes.
          </p>
          <form onSubmit={onSubmit} className="mt-8 space-y-4">
            <div>
              <label htmlFor="fp-email" className="mb-1 block text-xs font-medium text-slate-700">Email</label>
              <input
                id="fp-email"
                className="input-field"
                type="email"
                required
                autoComplete="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="fp-workspace" className="mb-1 block text-xs font-medium text-slate-700">Workspace slug (optional)</label>
              <input
                id="fp-workspace"
                className="input-field"
                value={form.workspaceSlug}
                onChange={(e) => setForm({ ...form, workspaceSlug: e.target.value })}
                placeholder="e.g. acme-inc"
              />
              <p className="mt-1 text-xs text-slate-500">
                Only needed if your email is registered on more than one workspace.
              </p>
            </div>
            {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? "Sending…" : "Send reset link"}
            </button>
          </form>
          <p className="mt-6 text-center text-sm text-slate-600">
            Remembered it?{" "}
            <Link href="/login" className="font-semibold text-indigo-600 hover:text-indigo-500">
              Back to sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
