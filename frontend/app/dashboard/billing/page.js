"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import DashboardShell from "@/components/DashboardShell";
import { apiRequest, apiDownloadBlob } from "@/lib/api";
import { getUser, roleRoutes } from "@/lib/auth";

export default function BillingPage() {
  const router = useRouter();
  const [state, setState] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const refreshState = useCallback(async () => {
    setError("");
    try {
      const data = await apiRequest("/billing/state");
      setState(data);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    const user = getUser();
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.role !== "Admin") {
      router.replace(roleRoutes[user.role] || "/dashboard");
      return;
    }
    if (typeof window !== "undefined") {
      const checkout = new URLSearchParams(window.location.search).get("checkout");
      if (checkout === "success" || checkout === "cancel") {
        router.replace("/dashboard/billing");
      }
    }
    refreshState();
  }, [router, refreshState]);

  const startStripe = async (planSlug) => {
    setBusy(`stripe-${planSlug}`);
    setError("");
    try {
      const { url } = await apiRequest("/billing/checkout/stripe", {
        method: "POST",
        body: JSON.stringify({ planSlug })
      });
      if (url) window.location.href = url;
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  const openPortal = async () => {
    setBusy("portal");
    setError("");
    try {
      const { url } = await apiRequest("/billing/portal/stripe", { method: "POST" });
      if (url) window.location.href = url;
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  const startRazorpay = async (planSlug) => {
    setBusy(`rzp-${planSlug}`);
    setError("");
    try {
      const data = await apiRequest("/billing/checkout/razorpay", {
        method: "POST",
        body: JSON.stringify({ planSlug })
      });
      if (data.short_url) window.location.href = data.short_url;
      else setError("Razorpay did not return a payment URL. Check plan configuration.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  const downloadPdf = async (id, number) => {
    try {
      const blob = await apiDownloadBlob(`/billing/invoices/${id}/pdf`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${number || "invoice"}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e.message);
    }
  };

  const c = state?.company;

  return (
    <DashboardShell
      title="Billing & subscription"
      description="Manage your DMAG's TalentOS plan, payment status, invoices, and upgrade flow without mixing billing with employee payroll."
      primaryAction={{ label: "Upgrade plan", href: "#plans" }}
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/admin" }, { label: "Billing" }]}
      allowedRoles={["Admin"]}
    >
      <div className="space-y-8">
        {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p> : null}
        {state?.meta?.billing?.paymentGraceActive ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Checkout grace period is active — the workspace stays writable while payment webhooks confirm your subscription (typically under a few minutes).
          </p>
        ) : null}
        {state?.meta?.billing?.subscriptionSyncHint ? (
          <p className="rounded-lg border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-800">{state.meta.billing.subscriptionSyncHint}</p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={refreshState} className="text-sm font-semibold text-indigo-600 hover:text-indigo-500">
            Refresh billing status
          </button>
        </div>
        {c ? (
          <div className="card grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Workspace</p>
              <p className="text-lg font-semibold text-slate-900">{c.name}</p>
              <p className="text-sm text-slate-600">
                Slug: <span className="font-mono font-medium">{c.slug}</span>
              </p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Subscription</p>
              <p className="text-lg font-semibold capitalize text-slate-900">{c.subscriptionStatus}</p>
              <p className="text-sm text-slate-600">
                Plan: <span className="font-medium">{c.planSlug}</span>
                {c.paymentProvider && c.paymentProvider !== "none" ? (
                  <span className="ml-2">
                    · Provider: <span className="font-medium">{c.paymentProvider}</span>
                  </span>
                ) : null}
              </p>
              {c.trialEndsAt ? (
                <p className="mt-1 text-xs text-slate-500">Trial ends {new Date(c.trialEndsAt).toLocaleString()}</p>
              ) : null}
            </div>
            <div className="sm:col-span-2 flex flex-wrap gap-2">
              <button type="button" className="btn-secondary !w-auto px-4" onClick={openPortal} disabled={busy === "portal"}>
                Stripe customer portal
              </button>
            </div>
          </div>
        ) : null}

        <UsageSection />

        <div id="plans">
          <h2 className="text-lg font-semibold text-slate-900">Available plans</h2>
          <p className="mt-1 text-sm text-slate-600">Checkout uses your configured Stripe prices or Razorpay plan IDs in production.</p>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {(state?.plans || []).map((plan) => (
              <div key={plan.slug} className="card flex flex-col">
                <h3 className="text-base font-semibold text-slate-900">{plan.name}</h3>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {plan.currency} {plan.priceMonthly}
                  <span className="text-sm font-normal text-slate-500">/mo</span>
                </p>
                <p className="mt-2 flex-1 text-sm text-slate-600">{plan.description}</p>
                <ul className="mt-3 space-y-1 text-xs text-slate-600">
                  {Object.entries(plan.features || {}).map(([k, v]) => (
                    <li key={k}>
                      {k}: <strong>{v ? "yes" : "no"}</strong>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex flex-col gap-2">
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={Boolean(busy)}
                    onClick={() => startStripe(plan.slug)}
                  >
                    {busy === `stripe-${plan.slug}` ? "Redirecting…" : "Pay with Stripe"}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={Boolean(busy)}
                    onClick={() => startRazorpay(plan.slug)}
                  >
                    {busy === `rzp-${plan.slug}` ? "Redirecting…" : "Subscribe with Razorpay"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div id="invoices">
          <h2 className="text-lg font-semibold text-slate-900">Invoices</h2>
          <InvoicesTable onDownload={downloadPdf} />
        </div>
      </div>
    </DashboardShell>
  );
}

function UsageSection() {
  const [data, setData] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        setData(await apiRequest("/billing/usage"));
      } catch {
        setData(null);
      }
    })();
  }, []);

  if (!data) return null;
  const labels = { users: "Team seats", jobs: "Open jobs", candidates: "Candidates" };

  return (
    <div>
      <h2 className="text-lg font-semibold text-slate-900">Plan usage</h2>
      <p className="mt-1 text-sm text-slate-600">What your workspace is using against the limits of your current plan.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        {Object.entries(data.usage || {}).map(([kind, u]) => {
          const unlimited = u.limit == null;
          const pct = unlimited ? 0 : Math.min(100, Math.round((u.current / u.limit) * 100));
          const nearLimit = !unlimited && pct >= 80;
          return (
            <div key={kind} className="card">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{labels[kind] || kind}</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {u.current}
                <span className="text-sm font-normal text-slate-500">{unlimited ? " / unlimited" : ` / ${u.limit}`}</span>
              </p>
              {!unlimited ? (
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${nearLimit ? "bg-amber-500" : "bg-indigo-500"}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              ) : null}
              {nearLimit ? (
                <p className="mt-2 text-xs text-amber-700">Close to your plan limit — consider upgrading.</p>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function InvoicesTable({ onDownload }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const data = await apiRequest("/billing/invoices?limit=50");
        setRows(data.items || []);
      } catch {
        setRows([]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <p className="text-sm text-slate-600">Loading invoices…</p>;
  if (!rows.length) return <p className="text-sm text-slate-600">No invoices yet. They appear after successful payments.</p>;

  return (
    <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="min-w-full text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
          <tr>
            <th className="px-4 py-3">Number</th>
            <th className="px-4 py-3">Total</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3">Provider</th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody>
          {rows.map((inv) => (
            <tr key={inv._id} className="border-b border-slate-100 last:border-0">
              <td className="px-4 py-3 font-mono text-xs">{inv.number}</td>
              <td className="px-4 py-3">
                {inv.currency} {Number(inv.total).toFixed(2)}
              </td>
              <td className="px-4 py-3 capitalize">{inv.status}</td>
              <td className="px-4 py-3">{inv.provider}</td>
              <td className="px-4 py-3 text-right">
                <button type="button" className="text-sm font-semibold text-indigo-600 hover:text-indigo-500" onClick={() => onDownload(inv._id, inv.number)}>
                  PDF
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
