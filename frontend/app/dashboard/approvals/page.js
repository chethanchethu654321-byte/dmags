"use client";

import { useEffect, useState } from "react";
import DashboardShell from "@/components/DashboardShell";
import SectionBlock from "@/components/SectionBlock";
import FeedbackBanner from "@/components/FeedbackBanner";
import { apiRequest } from "@/lib/api";
import { getUser } from "@/lib/auth";

const ENTITY_TYPES = ["leave", "reimbursement", "offer", "payroll"];
const ROLES = ["HR", "Admin", "Recruiter"];

export default function ApprovalsPage() {
  const [user, setUser] = useState(null);
  const [pending, setPending] = useState([]);
  const [chains, setChains] = useState([]);
  // The full request history (GET /approvals) had no UI — only the per-user
  // pending queue was shown, so there was no way to see the status of every
  // approval request across the workspace.
  const [history, setHistory] = useState([]);
  const [historyStatus, setHistoryStatus] = useState("");
  const [feedback, setFeedback] = useState({ message: "", type: "info" });
  const [comment, setComment] = useState({});
  const [chainForm, setChainForm] = useState({ entityType: "leave", steps: [{ order: 1, approverRole: "HR" }] });

  const isAdmin = user?.role === "Admin";

  const load = async () => {
    const query = historyStatus ? `?status=${historyStatus}` : "";
    const [p, c, h] = await Promise.all([
      apiRequest("/approvals/pending").catch(() => ({ data: [] })),
      isAdmin ? apiRequest("/approvals/chains").catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
      apiRequest(`/approvals${query}`).catch(() => ({ data: [] }))
    ]);
    setPending(p.data || []);
    setChains(c.data || []);
    setHistory(h.data || []);
  };

  useEffect(() => {
    setUser(getUser());
  }, []);
  useEffect(() => {
    if (user) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, historyStatus]);

  const act = async (id, decision) => {
    setFeedback({ message: "", type: "info" });
    try {
      await apiRequest(`/approvals/${id}/act`, {
        method: "POST",
        body: JSON.stringify({ decision, ...(comment[id]?.trim() ? { comment: comment[id].trim() } : {}) })
      });
      await load();
      setFeedback({ message: `Request ${decision.toLowerCase()}.`, type: "success" });
    } catch (e) {
      setFeedback({ message: e.message, type: "error" });
    }
  };

  const saveChain = async () => {
    setFeedback({ message: "", type: "info" });
    try {
      await apiRequest(`/approvals/chains/${chainForm.entityType}`, {
        method: "PUT",
        body: JSON.stringify({ steps: chainForm.steps.map((s, i) => ({ order: i + 1, approverRole: s.approverRole })) })
      });
      await load();
      setFeedback({ message: "Approval chain saved.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message, type: "error" });
    }
  };

  const addStep = () =>
    setChainForm((f) => ({ ...f, steps: [...f.steps, { order: f.steps.length + 1, approverRole: "Admin" }] }));

  return (
    <DashboardShell
      title="Approvals"
      description="Act on requests awaiting your decision, and configure multi-step approval chains."
      allowedRoles={["Admin", "HR", "Recruiter"]}
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/admin" }, { label: "Approvals" }]}
    >
      <div className="space-y-6">
        <FeedbackBanner message={feedback.message} type={feedback.type} />

        <SectionBlock title={`Awaiting my approval${pending.length ? ` · ${pending.length}` : ""}`}>
          {pending.length ? (
            <ul className="space-y-2">
              {pending.map((r) => (
                <li key={r._id} className="rounded-lg border border-slate-200 bg-white p-3 text-xs">
                  <p className="font-semibold text-slate-800">
                    {r.entityType} request · step {r.currentStep} of {r.steps.length}
                  </p>
                  <p className="mt-1 text-slate-500">
                    {r.metadata?.days ? `${r.metadata.days} day(s) ${r.metadata.leaveType || ""}` : "Pending your review"}
                  </p>
                  <input
                    className="mt-2 w-full rounded border p-2"
                    placeholder="Comment (optional)"
                    value={comment[r._id] || ""}
                    onChange={(e) => setComment({ ...comment, [r._id]: e.target.value })}
                  />
                  <div className="mt-2 flex gap-2">
                    <button className="rounded bg-emerald-700 px-3 py-1 text-white" onClick={() => act(r._id, "Approved")}>
                      Approve
                    </button>
                    <button className="rounded bg-rose-700 px-3 py-1 text-white" onClick={() => act(r._id, "Rejected")}>
                      Reject
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">Nothing awaiting your approval.</p>
          )}
        </SectionBlock>

        <SectionBlock
          title="All approval requests"
          rightSlot={
            <select
              aria-label="Filter approval history by status"
              className="rounded border p-1 text-xs"
              value={historyStatus}
              onChange={(e) => setHistoryStatus(e.target.value)}
            >
              <option value="">All statuses</option>
              {["Pending", "Approved", "Rejected"].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          }
        >
          {history.length ? (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Step</th>
                    <th className="px-3 py-2">Requested</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((r) => (
                    <tr key={r._id} className="border-t border-slate-100">
                      <td className="px-3 py-2 capitalize">{r.entityType}</td>
                      <td className="px-3 py-2">{r.status}</td>
                      <td className="px-3 py-2">{r.status === "Pending" ? `${r.currentStep} / ${r.steps?.length || "?"}` : "—"}</td>
                      <td className="px-3 py-2">{r.createdAt ? new Date(r.createdAt).toLocaleDateString() : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-slate-500">No approval requests{historyStatus ? ` with status ${historyStatus}` : ""}.</p>
          )}
        </SectionBlock>

        {isAdmin ? (
          <SectionBlock title="Approval chains">
            <p className="mb-2 text-xs text-slate-500">
              Configure a multi-step chain for an entity. When set, new requests of that type route through these roles in
              order. Leave has the finalizer wired (approve/deduct balance); others record the decision.
            </p>
            <div className="flex flex-wrap items-end gap-2">
              <select
                aria-label="Approval chain entity type"
                className="rounded border p-2 text-xs"
                value={chainForm.entityType}
                onChange={(e) => setChainForm({ ...chainForm, entityType: e.target.value })}
              >
                {ENTITY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              {chainForm.steps.map((s, i) => (
                <select
                  key={i}
                  aria-label={`Approver role for step ${i + 1}`}
                  className="rounded border p-2 text-xs"
                  value={s.approverRole}
                  onChange={(e) =>
                    setChainForm((f) => ({
                      ...f,
                      steps: f.steps.map((x, j) => (j === i ? { ...x, approverRole: e.target.value } : x))
                    }))
                  }
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      Step {i + 1}: {r}
                    </option>
                  ))}
                </select>
              ))}
              <button className="rounded border px-3 py-2 text-xs text-slate-600" onClick={addStep}>
                + step
              </button>
              <button className="rounded bg-slate-900 px-3 py-2 text-xs text-white" onClick={saveChain}>
                Save chain
              </button>
            </div>
            <ul className="mt-3 space-y-1 text-xs text-slate-600">
              {chains.map((c) => (
                <li key={c._id} className="rounded border border-slate-100 bg-slate-50/70 px-2 py-1">
                  <strong>{c.entityType}</strong>: {c.steps.map((s) => s.approverRole).join(" → ")}
                  {c.active ? "" : " (inactive)"}
                </li>
              ))}
              {!chains.length ? <li className="text-slate-500">No chains configured — approvals use the direct flow.</li> : null}
            </ul>
          </SectionBlock>
        ) : null}
      </div>
    </DashboardShell>
  );
}
