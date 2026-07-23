"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import DashboardShell from "@/components/DashboardShell";
import { apiRequest, apiDownloadBlob } from "@/lib/api";
import { getUser, roleRoutes } from "@/lib/auth";

export default function SettingsPage() {
  const router = useRouter();
  const [profile, setProfile] = useState({ name: "", slug: "", billingEmail: "", whatsappBusinessNumber: "" });
  const [invite, setInvite] = useState({ name: "", email: "", password: "", role: "HR" });
  const [integrations, setIntegrations] = useState(null);
  const [audit, setAudit] = useState([]);
  const [activity, setActivity] = useState([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [exportBusy, setExportBusy] = useState("");

  const exportCsv = async (entity) => {
    setExportBusy(entity);
    setError("");
    try {
      const blob = await apiDownloadBlob(`/company/export/${entity}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `talentos-${entity}-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e.message);
    } finally {
      setExportBusy("");
    }
  };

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
          slug: company.slug || "",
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

  const inviteTeammate = async (e) => {
    e.preventDefault();
    setMessage("");
    setError("");
    try {
      await apiRequest("/company/users", {
        method: "POST",
        body: JSON.stringify({
          name: invite.name.trim(),
          email: invite.email.trim().toLowerCase(),
          password: invite.password,
          role: invite.role
        })
      });
      setMessage(`Teammate added as ${invite.role}. They can sign in at Login using this email and password.`);
      setInvite({ name: "", email: "", password: "", role: "HR" });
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
    <DashboardShell
      title="Workspace settings"
      description="Manage company profile, users and roles, notification preferences, and security visibility for your workspace."
      primaryAction={{ label: "Add teammate", href: "#users-roles" }}
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/admin" }, { label: "Settings" }]}
      allowedRoles={["Admin"]}
    >
      <div className="space-y-10">
        {message ? <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{message}</p> : null}
        {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p> : null}

        <section id="company-profile" className="card">
          <h2 className="text-lg font-semibold text-slate-900">Company profile</h2>
          <form onSubmit={saveProfile} className="mt-4 max-w-lg space-y-4">
            <div>
              <label htmlFor="set-company-name" className="mb-1 block text-xs font-medium text-slate-700">Company name</label>
              <input id="set-company-name" className="input-field" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} required />
            </div>
            <div>
              <label htmlFor="set-billing-email" className="mb-1 block text-xs font-medium text-slate-700">Billing email</label>
              <input
                id="set-billing-email"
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

        <section id="users-roles" className="card">
          <h2 className="text-lg font-semibold text-slate-900">Teammates (logins & roles)</h2>
          <p className="mt-1 text-sm text-slate-600">
            Add people who can sign in to this workspace. Choose their <strong>role</strong> (what they are allowed to do). This is not the same as “employee records” for payroll—that happens on the HR dashboard when you hire someone from a candidate.
          </p>
          {profile.slug ? (
            <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              <strong>Workspace slug:</strong> <span className="font-mono font-semibold text-indigo-700">{profile.slug}</span> — share this with anyone whose email might exist on more than one company. They enter it on the Login page.
            </p>
          ) : null}
          <form onSubmit={inviteTeammate} className="mt-4 max-w-lg space-y-4">
            <div>
              <label htmlFor="set-invite-name" className="mb-1 block text-xs font-medium text-slate-700">Full name</label>
              <input id="set-invite-name" className="input-field" value={invite.name} onChange={(e) => setInvite({ ...invite, name: e.target.value })} required />
            </div>
            <div>
              <label htmlFor="set-invite-email" className="mb-1 block text-xs font-medium text-slate-700">Work email</label>
              <input id="set-invite-email" className="input-field" type="email" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} required />
            </div>
            <div>
              <label htmlFor="set-invite-password" className="mb-1 block text-xs font-medium text-slate-700">Temporary password</label>
              <input
                id="set-invite-password"
                className="input-field"
                type="password"
                value={invite.password}
                onChange={(e) => setInvite({ ...invite, password: e.target.value })}
                required
                minLength={8}
                autoComplete="new-password"
              />
              <p className="mt-1 text-xs text-slate-500">Tell them to change it later if you add that feature; use at least 8 characters for now.</p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Role</label>
              <select aria-label="Role for new user" className="input-field" value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value })} required>
                <option value="Admin">Admin — billing, settings, everything</option>
                <option value="HR">HR — people operations, hire from candidates, policies</option>
                <option value="Recruiter">Recruiter — jobs, candidates, pipeline, interviews</option>
                <option value="Employee">Employee — own shifts, leave, reimbursements only</option>
              </select>
            </div>
            <button type="submit" className="btn-primary max-w-xs">
              Add teammate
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

        <section id="export" className="card">
          <h2 className="text-lg font-semibold text-slate-900">Data export</h2>
          <p className="mt-1 text-sm text-slate-600">
            Download your workspace data as CSV (opens in Excel / Google Sheets). Exports are logged in the audit trail.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {["employees", "candidates", "payroll", "leaves", "attendance"].map((entity) => (
              <button
                key={entity}
                type="button"
                className="btn-secondary !w-auto px-4 capitalize"
                onClick={() => exportCsv(entity)}
                disabled={exportBusy === entity}
              >
                {exportBusy === entity ? "Preparing…" : entity}
              </button>
            ))}
          </div>
        </section>

        <section id="audit" className="card">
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
