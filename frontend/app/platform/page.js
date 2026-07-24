"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

/**
 * Internal operator console (not for tenant users). The master key is sent ONCE
 * to /platform/login and exchanged for a short-lived token held in memory only
 * (never localStorage/sessionStorage) — TOS-024. Reloading requires re-login.
 */
export default function PlatformPage() {
  const [token, setToken] = useState(""); // in-memory only
  const [keyInput, setKeyInput] = useState("");
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [authError, setAuthError] = useState("");
  // The single-tenant detail endpoint (GET /platform/tenants/:id) had no UI —
  // the console showed a list and actions but no drill-down.
  const [detail, setDetail] = useState(null);
  const limit = 25;

  // Accessible dialog behaviour for the tenant-detail modal (A11Y-P6-002): move
  // focus into it on open, close on Escape, and restore focus to the trigger on
  // close, so keyboard and screen-reader users are never stranded.
  const closeBtnRef = useRef(null);
  const lastFocusedRef = useRef(null);
  useEffect(() => {
    if (!detail) return undefined;
    lastFocusedRef.current = document.activeElement;
    closeBtnRef.current?.focus();
    const onKeyDown = (e) => {
      if (e.key === "Escape") setDetail(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (lastFocusedRef.current && typeof lastFocusedRef.current.focus === "function") {
        lastFocusedRef.current.focus();
      }
    };
  }, [detail]);

  const call = useCallback(
    async (path, options = {}) => {
      const response = await fetch(`${API_URL}${path}`, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(options.headers || {})
        }
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Request failed");
      return data;
    },
    [token]
  );

  const load = useCallback(async () => {
    if (!token) return;
    setError("");
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (q.trim()) params.set("q", q.trim());
      const data = await call(`/platform/tenants?${params.toString()}`);
      setRows(data.data || []);
      setTotal(data.total || 0);
    } catch (e) {
      setError(e.message);
      if (/expired|invalid/i.test(e.message)) {
        setToken(""); // force re-login when the short-lived token lapses
      }
    }
  }, [token, call, page, q]);

  useEffect(() => {
    load();
  }, [load]);

  const submitKey = async (e) => {
    e.preventDefault();
    const value = keyInput.trim();
    if (!value) return;
    setAuthError("");
    try {
      const response = await fetch(`${API_URL}/platform/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: value })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Login failed");
      setToken(data.token);
      setKeyInput("");
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const viewDetail = async (tenant) => {
    setBusyId(tenant._id);
    setError("");
    try {
      const data = await call(`/platform/tenants/${tenant._id}`);
      setDetail(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId("");
    }
  };

  const toggleActive = async (tenant) => {
    setBusyId(tenant._id);
    setError("");
    try {
      await call(`/platform/tenants/${tenant._id}/active`, {
        method: "POST",
        body: JSON.stringify({ isActive: !tenant.isActive })
      });
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId("");
    }
  };

  const extendTrial = async (tenant) => {
    const days = Number(window.prompt(`Extend trial for "${tenant.name}" by how many days?`, "14"));
    if (!Number.isFinite(days) || days < 1) return;
    setBusyId(tenant._id);
    setError("");
    try {
      await call(`/platform/tenants/${tenant._id}/extend-trial`, {
        method: "POST",
        body: JSON.stringify({ days })
      });
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId("");
    }
  };

  if (!token) {
    return (
      <div className="min-h-screen bg-slate-950 px-4 py-16">
        <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8">
          <h1 className="text-xl font-bold text-white">TalentOS platform console</h1>
          <p className="mt-2 text-sm text-slate-500">
            Internal operator area. Enter the platform admin key configured on the API server. It is exchanged for a
            short-lived session and never stored in your browser.
          </p>
          <form onSubmit={submitKey} className="mt-6 space-y-4">
            <input
              type="password"
              autoComplete="off"
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              placeholder="Platform admin key"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              Enter console
            </button>
          </form>
          {authError ? <p className="mt-4 text-sm text-red-400">{authError}</p> : null}
        </div>
      </div>
    );
  }

  const pageCount = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-8">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-white">Platform console</h1>
            <p className="text-sm text-slate-500">{total} tenant workspace(s)</p>
          </div>
          <div className="flex items-center gap-3">
            <input
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              placeholder="Search name, slug, email…"
              value={q}
              onChange={(e) => {
                setPage(1);
                setQ(e.target.value);
              }}
            />
            <button
              type="button"
              className="text-sm font-semibold text-slate-500 hover:text-white"
              onClick={() => setToken("")}
            >
              Lock console
            </button>
          </div>
        </div>

        {error ? (
          <p className="mt-4 rounded-lg border border-red-900 bg-red-950 px-4 py-3 text-sm text-red-300">{error}</p>
        ) : null}

        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-800">
          <table className="min-w-full text-left text-sm text-slate-300">
            <thead className="border-b border-slate-800 bg-slate-900 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Workspace</th>
                <th className="px-4 py-3">Plan / status</th>
                <th className="px-4 py-3">Trial ends</th>
                <th className="px-4 py-3">Usage (U/J/C/E)</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t._id} className="border-b border-slate-800/60 last:border-0 hover:bg-slate-900/50">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-white">{t.name}</p>
                    <p className="font-mono text-xs text-slate-500">{t.slug}</p>
                    <p className="text-xs text-slate-500">{t.billingEmail}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="capitalize">{t.planSlug}</p>
                    <p
                      className={`text-xs ${
                        t.subscriptionStatus === "active"
                          ? "text-emerald-400"
                          : t.subscriptionStatus === "trialing"
                            ? "text-sky-400"
                            : "text-amber-400"
                      }`}
                    >
                      {t.subscriptionStatus}
                      {!t.isActive ? " · SUSPENDED" : ""}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {t.trialEndsAt ? new Date(t.trialEndsAt).toLocaleDateString() : "—"}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {t.usage.users}/{t.usage.jobs}/{t.usage.candidates}/{t.usage.employees}
                  </td>
                  <td className="px-4 py-3 text-xs">{new Date(t.createdAt).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={busyId === t._id}
                        onClick={() => viewDetail(t)}
                        className="rounded-md border border-slate-700 px-2 py-1 text-xs font-semibold text-slate-300 hover:border-indigo-500 hover:text-white"
                      >
                        Details
                      </button>
                      <button
                        type="button"
                        disabled={busyId === t._id}
                        onClick={() => extendTrial(t)}
                        className="rounded-md border border-slate-700 px-2 py-1 text-xs font-semibold text-slate-300 hover:border-indigo-500 hover:text-white"
                      >
                        Extend trial
                      </button>
                      <button
                        type="button"
                        disabled={busyId === t._id}
                        onClick={() => toggleActive(t)}
                        className={`rounded-md border px-2 py-1 text-xs font-semibold ${
                          t.isActive
                            ? "border-red-900 text-red-400 hover:border-red-500 hover:text-red-300"
                            : "border-emerald-900 text-emerald-400 hover:border-emerald-500 hover:text-emerald-300"
                        }`}
                      >
                        {t.isActive ? "Suspend" : "Reactivate"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!rows.length ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
                    No tenants match.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        {detail ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Tenant details">
            <div className="w-full max-w-lg rounded-xl border border-slate-700 bg-slate-900 p-6 text-slate-200">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-bold text-white">{detail.company?.name}</h2>
                  <p className="font-mono text-xs text-slate-500">{detail.company?.slug}</p>
                </div>
                <button ref={closeBtnRef} type="button" onClick={() => setDetail(null)} className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:text-white">
                  Close
                </button>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div><dt className="text-xs text-slate-500">Billing email</dt><dd>{detail.company?.billingEmail || "—"}</dd></div>
                <div><dt className="text-xs text-slate-500">Status</dt><dd>{detail.company?.isActive === false ? "Suspended" : "Active"}</dd></div>
                <div><dt className="text-xs text-slate-500">Plan</dt><dd className="capitalize">{detail.subscription?.planSlug || "—"}</dd></div>
                <div><dt className="text-xs text-slate-500">Subscription</dt><dd>{detail.subscription?.status || "—"}</dd></div>
                <div><dt className="text-xs text-slate-500">Trial ends</dt><dd>{detail.subscription?.trialEndsAt ? new Date(detail.subscription.trialEndsAt).toLocaleDateString() : "—"}</dd></div>
                <div><dt className="text-xs text-slate-500">Created</dt><dd>{detail.company?.createdAt ? new Date(detail.company.createdAt).toLocaleDateString() : "—"}</dd></div>
              </dl>
            </div>
          </div>
        ) : null}

        <div className="mt-4 flex items-center justify-between text-sm text-slate-500">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-md border border-slate-800 px-3 py-1.5 font-semibold disabled:opacity-40"
          >
            Previous
          </button>
          <span>
            Page {page} of {pageCount}
          </span>
          <button
            type="button"
            disabled={page >= pageCount}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-md border border-slate-800 px-3 py-1.5 font-semibold disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
