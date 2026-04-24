"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import DashboardShell from "@/components/DashboardShell";
import { apiRequest } from "@/lib/api";
import { getUser, roleRoutes } from "@/lib/auth";

export default function SettingsPage() {
  const router = useRouter();
  const [profile, setProfile] = useState({ name: "", billingEmail: "", whatsappBusinessNumber: "" });
  const [integrations, setIntegrations] = useState(null);
  const [audit, setAudit] = useState([]);
  const [activity, setActivity] = useState([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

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
    (async () => {
      try {
        const company = await apiRequest("/company/profile");
        setProfile({
          name: company.name || "",
          billingEmail: company.billingEmail || "",
          whatsappBusinessNumber: company.whatsappBusinessNumber || ""
        });
        const integ = await apiRequest("/integrations/settings");
        setIntegrations({
          ...integ,
          notificationSettings: {
            emailDigest: integ.notificationSettings?.emailDigest !== false,
            whatsappAlerts: Boolean(integ.notificationSettings?.whatsappAlerts)
          }
        });
        const logs = await apiRequest("/audit/logs?limit=30");
        setAudit(logs.items || []);
        const act = await apiRequest("/audit/activity?limit=30");
        setActivity(act.items || []);
      } catch (e) {
        setError(e.message);
      }
    })();
  }, [router]);

  const saveProfile = async (e) => {
    e.preventDefault();
    setMessage("");
    setError("");
    try {
      await apiRequest("/company/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: profile.name,
          billingEmail: profile.billingEmail,
          whatsappBusinessNumber: profile.whatsappBusinessNumber
        })
      });
      setMessage("Company profile saved.");
    } catch (e) {
      setError(e.message);
    }
  };

  const saveNotifications = async (e) => {
    e.preventDefault();
    setMessage("");
    setError("");
    try {
      await apiRequest("/integrations/settings", {
        method: "PATCH",
        body: JSON.stringify({
          notificationSettings: integrations.notificationSettings,
          whatsappBusinessNumber: profile.whatsappBusinessNumber
        })
      });
      setMessage("Notification settings saved.");
    } catch (e) {
      setError(e.message);
    }
  };

  const testEmail = async () => {
    setMessage("");
    setError("");
    try {
      await apiRequest("/integrations/email/test", { method: "POST", body: JSON.stringify({}) });
      setMessage("Test email sent.");
    } catch (e) {
      setError(e.message);
    }
  };

  const testWhatsApp = async () => {
    const toE164 = window.prompt("Destination WhatsApp number in E.164 (e.g. +15551234567)");
    if (!toE164) return;
    setMessage("");
    setError("");
    try {
      await apiRequest("/integrations/whatsapp/test", {
        method: "POST",
        body: JSON.stringify({ toE164 })
      });
      setMessage("WhatsApp test sent.");
    } catch (e) {
      setError(e.message);
    }
  };

  const canWhatsApp = Boolean(integrations?.whatsappConfigured && integrations?.planFeatures?.integrationsMessaging);

  return (
    <DashboardShell title="Workspace settings">
      <div className="space-y-10">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
          <p className="mt-1 text-sm text-slate-600">Company profile, notifications, integrations, and compliance logs.</p>
        </div>
        {message ? <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{message}</p> : null}
        {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p> : null}

        <section className="card">
          <h2 className="text-lg font-semibold text-slate-900">Company profile</h2>
          <form onSubmit={saveProfile} className="mt-4 max-w-lg space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Company name</label>
              <input className="input-field" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Billing email</label>
              <input
                className="input-field"
                type="email"
                value={profile.billingEmail}
                onChange={(e) => setProfile({ ...profile, billingEmail: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">WhatsApp business number (E.164)</label>
              <input
                className="input-field"
                value={profile.whatsappBusinessNumber}
                onChange={(e) => setProfile({ ...profile, whatsappBusinessNumber: e.target.value })}
                placeholder="+15551234567"
              />
            </div>
            <button type="submit" className="btn-primary max-w-xs">
              Save profile
            </button>
          </form>
        </section>

        {integrations ? (
          <section className="card">
            <h2 className="text-lg font-semibold text-slate-900">Notifications & delivery</h2>
            <p className="mt-1 text-sm text-slate-600">
              SMTP: {integrations.emailConfigured ? <span className="font-medium text-emerald-700">configured</span> : <span className="font-medium text-amber-700">not configured</span>}
              {" · "}
              Twilio WhatsApp: {integrations.whatsappConfigured ? (
                <span className="font-medium text-emerald-700">configured</span>
              ) : (
                <span className="font-medium text-amber-700">not configured</span>
              )}
            </p>
            <form onSubmit={saveNotifications} className="mt-4 space-y-4 max-w-lg">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(integrations.notificationSettings?.emailDigest)}
                  onChange={(e) =>
                    setIntegrations({
                      ...integrations,
                      notificationSettings: { ...integrations.notificationSettings, emailDigest: e.target.checked }
                    })
                  }
                />
                Email digest for HR/Admin alerts (leave requests, etc.)
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(integrations.notificationSettings?.whatsappAlerts)}
                  onChange={(e) =>
                    setIntegrations({
                      ...integrations,
                      notificationSettings: { ...integrations.notificationSettings, whatsappAlerts: e.target.checked }
                    })
                  }
                />
                WhatsApp alerts (requires Growth+ and Twilio)
              </label>
              <button type="submit" className="btn-secondary max-w-xs">
                Save notification preferences
              </button>
            </form>
            <div className="mt-6 flex flex-wrap gap-2">
              <button type="button" className="btn-secondary !w-auto px-4" onClick={testEmail} disabled={!integrations.emailConfigured}>
                Send test email
              </button>
              <button type="button" className="btn-secondary !w-auto px-4" onClick={testWhatsApp} disabled={!canWhatsApp}>
                Send test WhatsApp
              </button>
            </div>
          </section>
        ) : null}

        <section className="card">
          <h2 className="text-lg font-semibold text-slate-900">Audit log</h2>
          <p className="mt-1 text-sm text-slate-600">Immutable record of security-relevant actions.</p>
          <ul className="mt-4 max-h-72 space-y-2 overflow-y-auto text-sm">
            {audit.map((row) => (
              <li key={row._id} className="rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2">
                <span className="font-mono text-xs text-slate-500">{new Date(row.createdAt).toLocaleString()}</span> —{" "}
                <span className="font-medium text-slate-800">{row.action}</span>
                {row.actorUserId?.name ? <span className="text-slate-600"> · {row.actorUserId.name}</span> : null}
              </li>
            ))}
            {!audit.length ? <li className="text-slate-500">No audit entries yet.</li> : null}
          </ul>
        </section>

        <section className="card">
          <h2 className="text-lg font-semibold text-slate-900">API activity</h2>
          <p className="mt-1 text-sm text-slate-600">Recent authenticated API requests for this tenant.</p>
          <ul className="mt-4 max-h-72 space-y-2 overflow-y-auto text-sm">
            {activity.map((row) => (
              <li key={row._id} className="rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2 font-mono text-xs text-slate-700">
                {row.method} {row.path} · {row.statusCode} · {row.durationMs}ms
              </li>
            ))}
            {!activity.length ? <li className="text-slate-500">No activity recorded yet.</li> : null}
          </ul>
        </section>
      </div>
    </DashboardShell>
  );
}
