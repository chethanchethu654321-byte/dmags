"use client";

import { useEffect, useState } from "react";
import DashboardShell from "@/components/DashboardShell";
import SectionBlock from "@/components/SectionBlock";
import FeedbackBanner from "@/components/FeedbackBanner";
import InfoCard from "@/components/InfoCard";
import { apiRequest } from "@/lib/api";

const money = (n) => Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

export default function StaffingPage() {
  const [clients, setClients] = useState([]);
  const [consultants, setConsultants] = useState([]);
  const [placements, setPlacements] = useState([]);
  const [bench, setBench] = useState([]);
  const [margin, setMargin] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [feedback, setFeedback] = useState({ message: "", type: "info" });

  const [clientForm, setClientForm] = useState({ name: "", contactName: "", contactEmail: "" });
  const [placementForm, setPlacementForm] = useState({ employeeId: "", clientId: "", role: "", billRate: "", payRate: "", startDate: "" });
  const [tsForm, setTsForm] = useState({ placementId: "", periodStart: "", periodEnd: "", hours: "" });

  const reload = async () => {
    const [cl, emp, pl, bn, mg, inv] = await Promise.all([
      apiRequest("/staffing/clients?limit=100").catch(() => ({ data: [] })),
      apiRequest("/employees?limit=100").catch(() => ({ data: [] })),
      apiRequest("/staffing/placements?limit=100").catch(() => ({ data: [] })),
      apiRequest("/staffing/bench").catch(() => ({ data: [] })),
      apiRequest("/staffing/margin").catch(() => null),
      apiRequest("/staffing/invoices?limit=50").catch(() => ({ data: [] }))
    ]);
    setClients(cl.data || []);
    setConsultants(emp.data || []);
    setPlacements(pl.data || []);
    setBench(bn.data || []);
    setMargin(mg);
    setInvoices(inv.data || []);
  };

  useEffect(() => {
    reload();
  }, []);

  const act = async (fn, ok) => {
    setFeedback({ message: "", type: "info" });
    try {
      await fn();
      await reload();
      setFeedback({ message: ok, type: "success" });
    } catch (e) {
      setFeedback({ message: e.message, type: "error" });
    }
  };

  const addClient = () =>
    act(async () => {
      if (!clientForm.name.trim()) throw new Error("Client name is required.");
      // Only send non-empty fields — optional email/phone reject empty strings.
      const body = { name: clientForm.name.trim() };
      if (clientForm.contactName.trim()) body.contactName = clientForm.contactName.trim();
      if (clientForm.contactEmail.trim()) body.contactEmail = clientForm.contactEmail.trim();
      await apiRequest("/staffing/clients", { method: "POST", body: JSON.stringify(body) });
      setClientForm({ name: "", contactName: "", contactEmail: "" });
    }, "Client added.");

  const addPlacement = () =>
    act(async () => {
      const { employeeId, clientId, billRate, payRate, startDate } = placementForm;
      if (!employeeId || !clientId || !billRate || !payRate || !startDate) throw new Error("Fill consultant, client, rates, and start date.");
      await apiRequest("/staffing/placements", {
        method: "POST",
        body: JSON.stringify({
          employeeId,
          clientId,
          role: placementForm.role || undefined,
          billRate: Number(billRate),
          payRate: Number(payRate),
          startDate
        })
      });
      setPlacementForm({ employeeId: "", clientId: "", role: "", billRate: "", payRate: "", startDate: "" });
    }, "Placement created.");

  const setPlacementStatus = (id, status) =>
    act(() => apiRequest(`/staffing/placements/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }), `Placement ${status.toLowerCase()}.`);

  const addTimesheet = () =>
    act(async () => {
      const { placementId, periodStart, periodEnd, hours } = tsForm;
      if (!placementId || !periodStart || !periodEnd || !hours) throw new Error("Fill placement, period, and hours.");
      await apiRequest("/staffing/timesheets", { method: "POST", body: JSON.stringify({ placementId, periodStart, periodEnd, hours: Number(hours) }) });
      setTsForm({ placementId: "", periodStart: "", periodEnd: "", hours: "" });
    }, "Timesheet added (Draft). Approve it from the API, then invoice.");

  const consultantName = (p) => p.employeeId?.userId?.name || p.employeeId?.employeeCode || "—";

  return (
    <DashboardShell
      title="Staffing & C2H"
      description="Manage clients, deploy consultants, track bench and margin, and invoice clients from timesheets."
      allowedRoles={["Admin", "HR", "Recruiter"]}
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/hr" }, { label: "Staffing" }]}
    >
      <div className="space-y-6">
        <FeedbackBanner message={feedback.message} type={feedback.type} />

        {margin ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <InfoCard title="Active placements" value={margin.activePlacements} subtitle="Deployed consultants" />
            <InfoCard title="On bench" value={margin.benchCount} subtitle="Available consultants" />
            <InfoCard title="Total margin (rate)" value={money(margin.totalMargin)} subtitle="Bill − pay across placements" />
            <InfoCard title="Bill / Pay" value={`${money(margin.totalBillRate)} / ${money(margin.totalPayRate)}`} subtitle="Aggregate rates" />
          </div>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-2">
          <SectionBlock title="Add client">
            <div className="space-y-2">
              <input className="w-full rounded border p-2 text-xs" placeholder="Client name *" value={clientForm.name} onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })} />
              <input className="w-full rounded border p-2 text-xs" placeholder="Contact name" value={clientForm.contactName} onChange={(e) => setClientForm({ ...clientForm, contactName: e.target.value })} />
              <input className="w-full rounded border p-2 text-xs" placeholder="Contact email" value={clientForm.contactEmail} onChange={(e) => setClientForm({ ...clientForm, contactEmail: e.target.value })} />
              <button className="rounded bg-slate-900 px-3 py-2 text-xs text-white" onClick={addClient}>Add client</button>
            </div>
            <ul className="mt-3 max-h-40 space-y-1 overflow-y-auto text-xs text-slate-600">
              {clients.map((cl) => (
                <li key={cl._id} className="rounded border border-slate-100 bg-slate-50/70 px-2 py-1">{cl.name}</li>
              ))}
              {!clients.length ? <li className="text-slate-500">No clients yet.</li> : null}
            </ul>
          </SectionBlock>

          <SectionBlock title="Deploy a consultant">
            <div className="space-y-2">
              <select aria-label="Consultant" className="w-full rounded border p-2 text-xs" value={placementForm.employeeId} onChange={(e) => setPlacementForm({ ...placementForm, employeeId: e.target.value })}>
                <option value="">Consultant…</option>
                {consultants.map((c) => (
                  <option key={c._id} value={c._id}>{c.userId?.name || c.employeeCode} ({c.employmentType})</option>
                ))}
              </select>
              <select aria-label="Client" className="w-full rounded border p-2 text-xs" value={placementForm.clientId} onChange={(e) => setPlacementForm({ ...placementForm, clientId: e.target.value })}>
                <option value="">Client…</option>
                {clients.map((cl) => (
                  <option key={cl._id} value={cl._id}>{cl.name}</option>
                ))}
              </select>
              <input className="w-full rounded border p-2 text-xs" placeholder="Role" value={placementForm.role} onChange={(e) => setPlacementForm({ ...placementForm, role: e.target.value })} />
              <div className="grid grid-cols-3 gap-2">
                <input className="rounded border p-2 text-xs" type="number" placeholder="Bill rate" value={placementForm.billRate} onChange={(e) => setPlacementForm({ ...placementForm, billRate: e.target.value })} />
                <input className="rounded border p-2 text-xs" type="number" placeholder="Pay rate" value={placementForm.payRate} onChange={(e) => setPlacementForm({ ...placementForm, payRate: e.target.value })} />
                <input aria-label="Placement start date" className="rounded border p-2 text-xs" type="date" value={placementForm.startDate} onChange={(e) => setPlacementForm({ ...placementForm, startDate: e.target.value })} />
              </div>
              <button className="rounded bg-slate-900 px-3 py-2 text-xs text-white" onClick={addPlacement}>Create placement</button>
            </div>
          </SectionBlock>
        </div>

        <SectionBlock title="Placements">
          {placements.length ? (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Consultant</th>
                    <th className="px-3 py-2">Client</th>
                    <th className="px-3 py-2">Bill / Pay</th>
                    <th className="px-3 py-2">Margin</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {placements.map((p) => (
                    <tr key={p._id} className="border-t border-slate-100">
                      <td className="px-3 py-2">{consultantName(p)}</td>
                      <td className="px-3 py-2">{p.clientId?.name || "—"}</td>
                      <td className="px-3 py-2">{money(p.billRate)} / {money(p.payRate)}</td>
                      <td className="px-3 py-2 font-semibold text-emerald-700">{money(p.margin)} ({p.marginPercent}%)</td>
                      <td className="px-3 py-2">{p.status}</td>
                      <td className="px-3 py-2 text-right">
                        {p.status === "Active" ? (
                          <div className="flex justify-end gap-1">
                            <button className="rounded border border-indigo-300 px-2 py-1 text-indigo-700" onClick={() => setPlacementStatus(p._id, "Converted")}>Convert (C2H)</button>
                            <button className="rounded border border-slate-300 px-2 py-1 text-slate-600" onClick={() => setPlacementStatus(p._id, "Ended")}>End</button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-slate-500">No placements yet.</p>
          )}
        </SectionBlock>

        <div className="grid gap-6 lg:grid-cols-2">
          <SectionBlock title="Bench (available consultants)">
            <ul className="space-y-1 text-xs text-slate-600">
              {bench.map((c) => (
                <li key={c._id} className="rounded border border-slate-100 bg-slate-50/70 px-2 py-1">
                  {c.userId?.name || c.employeeCode} · {c.employmentType}
                </li>
              ))}
              {!bench.length ? <li className="text-slate-500">No consultants on the bench.</li> : null}
            </ul>
          </SectionBlock>

          <SectionBlock title="Log timesheet">
            <div className="space-y-2">
              <select aria-label="Placement" className="w-full rounded border p-2 text-xs" value={tsForm.placementId} onChange={(e) => setTsForm({ ...tsForm, placementId: e.target.value })}>
                <option value="">Placement…</option>
                {placements.filter((p) => p.status === "Active").map((p) => (
                  <option key={p._id} value={p._id}>{consultantName(p)} @ {p.clientId?.name}</option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <input aria-label="Timesheet period start" className="rounded border p-2 text-xs" type="date" value={tsForm.periodStart} onChange={(e) => setTsForm({ ...tsForm, periodStart: e.target.value })} />
                <input aria-label="Timesheet period end" className="rounded border p-2 text-xs" type="date" value={tsForm.periodEnd} onChange={(e) => setTsForm({ ...tsForm, periodEnd: e.target.value })} />
                <input className="rounded border p-2 text-xs" type="number" placeholder="Hours" value={tsForm.hours} onChange={(e) => setTsForm({ ...tsForm, hours: e.target.value })} />
              </div>
              <button className="rounded bg-slate-900 px-3 py-2 text-xs text-white" onClick={addTimesheet}>Add timesheet</button>
            </div>
          </SectionBlock>
        </div>

        <SectionBlock title="Client invoices">
          {invoices.length ? (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Number</th>
                    <th className="px-3 py-2">Client</th>
                    <th className="px-3 py-2">Hours</th>
                    <th className="px-3 py-2">Amount</th>
                    <th className="px-3 py-2">Margin</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv) => (
                    <tr key={inv._id} className="border-t border-slate-100">
                      <td className="px-3 py-2 font-mono">{inv.number}</td>
                      <td className="px-3 py-2">{inv.clientId?.name || "—"}</td>
                      <td className="px-3 py-2">{inv.hours}</td>
                      <td className="px-3 py-2">{inv.currency} {money(inv.amount)}</td>
                      <td className="px-3 py-2 text-emerald-700">{money(inv.marginAmount)}</td>
                      <td className="px-3 py-2">{inv.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              No client invoices yet. Add a timesheet, approve it, then generate an invoice (approval + invoicing are wired via the API).
            </p>
          )}
        </SectionBlock>
      </div>
    </DashboardShell>
  );
}
