"use client";

import { useEffect, useState } from "react";
import DashboardShell from "@/components/DashboardShell";
import SectionBlock from "@/components/SectionBlock";
import FeedbackBanner from "@/components/FeedbackBanner";
import { apiRequest } from "@/lib/api";
import { getUser } from "@/lib/auth";

export default function SecurityPage() {
  const [user, setUser] = useState(null);
  const [feedback, setFeedback] = useState({ message: "", type: "info" });

  // MFA
  const [mfaSetup, setMfaSetup] = useState(null); // {secret, otpauthUri}
  const [mfaCode, setMfaCode] = useState("");
  const [backupCodes, setBackupCodes] = useState(null);
  const [disabling, setDisabling] = useState(false);
  const [disableCode, setDisableCode] = useState("");

  // Developer
  const [keys, setKeys] = useState([]);
  const [keyName, setKeyName] = useState("");
  const [keyScope, setKeyScope] = useState("read");
  const [newKey, setNewKey] = useState(null);
  const [hooks, setHooks] = useState([]);
  const [hookForm, setHookForm] = useState({ url: "", kind: "generic" });
  const [newHookSecret, setNewHookSecret] = useState(null);

  const isAdmin = user?.role === "Admin";

  const loadDev = async () => {
    if (!isAdmin) return;
    const [k, h] = await Promise.all([
      apiRequest("/developer/keys").catch(() => ({ data: [] })),
      apiRequest("/developer/webhooks").catch(() => ({ data: [] }))
    ]);
    setKeys(k.data || []);
    setHooks(h.data || []);
  };

  useEffect(() => {
    setUser(getUser());
  }, []);
  useEffect(() => {
    if (user) loadDev();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const act = async (fn, ok) => {
    setFeedback({ message: "", type: "info" });
    try {
      await fn();
      if (ok) setFeedback({ message: ok, type: "success" });
    } catch (e) {
      setFeedback({ message: e.message, type: "error" });
    }
  };

  const startMfa = () =>
    act(async () => {
      const res = await apiRequest("/auth/mfa/setup", { method: "POST" });
      setMfaSetup(res);
      setBackupCodes(null);
    });

  const enableMfa = () =>
    act(async () => {
      const res = await apiRequest("/auth/mfa/enable", { method: "POST", body: JSON.stringify({ code: mfaCode.trim() }) });
      setBackupCodes(res.backupCodes);
      setMfaSetup(null);
      setMfaCode("");
      const u = { ...getUser(), mfaEnabled: true };
      localStorage.setItem("user", JSON.stringify(u));
      setUser(u);
    }, "MFA enabled. Save your backup codes.");

  const disableMfa = () =>
    act(async () => {
      if (!disableCode.trim()) throw new Error("Enter a current code to disable.");
      await apiRequest("/auth/mfa/disable", { method: "POST", body: JSON.stringify({ code: disableCode.trim() }) });
      const u = { ...getUser(), mfaEnabled: false };
      localStorage.setItem("user", JSON.stringify(u));
      setUser(u);
      setDisabling(false);
      setDisableCode("");
    }, "MFA disabled.");

  const createKey = () =>
    act(async () => {
      if (!keyName.trim()) throw new Error("Name the key.");
      const res = await apiRequest("/developer/keys", { method: "POST", body: JSON.stringify({ name: keyName.trim(), scope: keyScope }) });
      setNewKey(res.apiKey);
      setKeyName("");
      await loadDev();
    }, "API key created — copy it now.");

  const revokeKey = (id) => act(async () => {
    await apiRequest(`/developer/keys/${id}`, { method: "DELETE" });
    await loadDev();
  }, "Key revoked.");

  const createHook = () =>
    act(async () => {
      if (!hookForm.url.trim()) throw new Error("Enter a webhook URL.");
      const res = await apiRequest("/developer/webhooks", { method: "POST", body: JSON.stringify({ url: hookForm.url.trim(), kind: hookForm.kind }) });
      setNewHookSecret(res.secret);
      setHookForm({ url: "", kind: "generic" });
      await loadDev();
    }, "Webhook registered.");

  const deleteHook = (id) => act(async () => {
    await apiRequest(`/developer/webhooks/${id}`, { method: "DELETE" });
    await loadDev();
  }, "Webhook removed.");

  return (
    <DashboardShell
      title="Security & integrations"
      description="Protect your account with two-factor authentication and connect TalentOS to your systems."
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/admin" }, { label: "Security" }]}
    >
      <div className="space-y-6">
        <FeedbackBanner message={feedback.message} type={feedback.type} />

        <SectionBlock title="Two-factor authentication (2FA)">
          {user?.mfaEnabled ? (
            <div className="text-xs text-slate-600">
              <p className="mb-2 text-emerald-700">✓ 2FA is enabled on your account.</p>
              {disabling ? (
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="disable-mfa-code" className="sr-only">
                    Current authenticator or backup code
                  </label>
                  <input
                    id="disable-mfa-code"
                    className="rounded border p-2"
                    placeholder="Current code"
                    value={disableCode}
                    onChange={(e) => setDisableCode(e.target.value)}
                  />
                  <button className="rounded bg-rose-700 px-3 py-2 text-white" onClick={disableMfa}>
                    Confirm disable
                  </button>
                  <button className="text-slate-500" onClick={() => { setDisabling(false); setDisableCode(""); }}>
                    Cancel
                  </button>
                </div>
              ) : (
                <button className="rounded border border-rose-300 px-3 py-1 text-rose-600" onClick={() => setDisabling(true)}>
                  Disable 2FA
                </button>
              )}
            </div>
          ) : mfaSetup ? (
            <div className="space-y-2 text-xs">
              <p className="text-slate-600">Add this secret to your authenticator app (Google Authenticator, Authy, 1Password):</p>
              <p className="break-all rounded bg-slate-100 px-2 py-1 font-mono">{mfaSetup.secret}</p>
              <p className="break-all text-slate-500">{mfaSetup.otpauthUri}</p>
              <input className="rounded border p-2" placeholder="6-digit code" value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} />
              <button className="ml-2 rounded bg-slate-900 px-3 py-2 text-white" onClick={enableMfa}>Confirm & enable</button>
            </div>
          ) : backupCodes ? (
            <div className="text-xs">
              <p className="mb-2 font-semibold text-emerald-700">2FA enabled. Save these backup codes (each works once):</p>
              <div className="grid grid-cols-2 gap-1 rounded bg-slate-100 p-2 font-mono sm:grid-cols-5">
                {backupCodes.map((c) => (<span key={c}>{c}</span>))}
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-600">
              <p className="mb-2">Add a second factor to protect your login.</p>
              <button className="rounded bg-slate-900 px-3 py-2 text-white" onClick={startMfa}>Set up 2FA</button>
            </div>
          )}
        </SectionBlock>

        {isAdmin ? (
          <>
            <SectionBlock title="API keys">
              <p className="mb-2 text-xs text-slate-500">Programmatic access to the read API at <code>/api/v1</code>.</p>
              <div className="flex flex-wrap gap-2">
                <input className="flex-1 rounded border p-2 text-xs" placeholder="Key name" value={keyName} onChange={(e) => setKeyName(e.target.value)} />
                <select aria-label="API key scope" className="rounded border p-2 text-xs" value={keyScope} onChange={(e) => setKeyScope(e.target.value)}>
                  <option value="read">read</option>
                  <option value="read_write">read_write (SCIM)</option>
                </select>
                <button className="rounded bg-slate-900 px-3 py-2 text-xs text-white" onClick={createKey}>Create key</button>
              </div>
              {newKey ? (
                <p className="mt-2 break-all rounded bg-amber-50 p-2 text-xs text-amber-900">New key (copy now): <span className="font-mono">{newKey}</span></p>
              ) : null}
              <ul className="mt-3 space-y-1 text-xs">
                {keys.map((k) => (
                  <li key={k._id} className="flex items-center justify-between rounded border border-slate-100 bg-slate-50/70 px-2 py-1">
                    <span>{k.name} · <span className="font-mono">{k.prefix}…</span> · {k.scope}{k.revokedAt ? " · revoked" : ""}</span>
                    {!k.revokedAt ? <button className="text-rose-600" onClick={() => revokeKey(k._id)}>Revoke</button> : null}
                  </li>
                ))}
                {!keys.length ? <li className="text-slate-500">No API keys.</li> : null}
              </ul>
            </SectionBlock>

            <SectionBlock title="Webhooks">
              <p className="mb-2 text-xs text-slate-500">Receive HMAC-signed events (candidate.created, offer.accepted, …). Choose Slack/Teams for an incoming-webhook message.</p>
              <div className="flex flex-wrap gap-2">
                <input className="flex-1 rounded border p-2 text-xs" placeholder="https://…" value={hookForm.url} onChange={(e) => setHookForm({ ...hookForm, url: e.target.value })} />
                <select aria-label="Webhook type" className="rounded border p-2 text-xs" value={hookForm.kind} onChange={(e) => setHookForm({ ...hookForm, kind: e.target.value })}>
                  <option value="generic">Generic (signed)</option>
                  <option value="slack">Slack / Teams</option>
                </select>
                <button className="rounded bg-slate-900 px-3 py-2 text-xs text-white" onClick={createHook}>Add webhook</button>
              </div>
              {newHookSecret ? (
                <p className="mt-2 break-all rounded bg-amber-50 p-2 text-xs text-amber-900">Signing secret (copy now): <span className="font-mono">{newHookSecret}</span></p>
              ) : null}
              <ul className="mt-3 space-y-1 text-xs">
                {hooks.map((h) => (
                  <li key={h._id} className="flex items-center justify-between rounded border border-slate-100 bg-slate-50/70 px-2 py-1">
                    <span className="truncate">{h.url} · {h.kind}{h.lastStatus ? ` · last ${h.lastStatus}` : ""}</span>
                    <button className="text-rose-600" onClick={() => deleteHook(h._id)}>Delete</button>
                  </li>
                ))}
                {!hooks.length ? <li className="text-slate-500">No webhooks.</li> : null}
              </ul>
            </SectionBlock>

            <SectionBlock title="SCIM provisioning">
              <p className="text-xs text-slate-600">
                Point your IdP&apos;s SCIM 2.0 connector at <code>/scim/v2</code> and authenticate with a{" "}
                <strong>read_write</strong> API key as the bearer token to auto-provision and deprovision users.
              </p>
            </SectionBlock>
          </>
        ) : null}
      </div>
    </DashboardShell>
  );
}
