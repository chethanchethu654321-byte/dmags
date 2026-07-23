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

  // Timesheet approval, invoice generation, vendors and submissions all existed
  // only as API endpoints — the staffing revenue chain stopped at data entry.
  const [timesheets, setTimesheets] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [candidates, setCandidates] = useState([]);

  const [clientForm, setClientForm] = useState({ name: "", contactName: "", contactEmail: "" });
  const [placementForm, setPlacementForm] = useState({ employeeId: "", clientId: "", role: "", billRate: "", payRate: "", startDate: "" });
  const [tsForm, setTsForm] = useState({ placementId: "", periodStart: "", periodEnd: "", hours: "" });
  const [vendorForm, setVendorForm] = useState({ name: "", contactName: "", contactEmail: "" });
  const [subForm, setSubForm] = useState({ clientId: "", candidateId: "", role: "", submittedBillRate: "" });
  const [editingClient, setEditingClient] = useState(null);

  const reload = async () => {
    const [cl, emp, pl, bn, mg, inv, ts, vn, sb, cand] = await Promise.all([
      apiRequest("/staffing/clients?limit=100").catch(() => ({ data: [] })),
      apiRequest("/employees?limit=100").catch(() => ({ data: [] })),
      apiRequest("/staffing/placements?limit=100").catch(() => ({ data: [] })),
      apiRequest("/staffing/bench").catch(() => ({ data: [] })),
      apiRequest("/staffing/margin").catch(() => null),
      apiRequest("/staffing/invoices?limit=50").catch(() => ({ data: [] })),
      apiRequest("/staffing/timesheets?limit=50").catch(() => ({ data: [] })),
      apiRequest("/staffing/vendors?limit=100").catch(() => ({ data: [] })),
      apiRequest("/staffing/submissions?limit=50").catch(() => ({ data: [] })),
      apiRequest("/candidates?limit=100").catch(() => ({ data: [] }))
    ]);
    setClients(cl.data || []);
    setConsultants(emp.data || []);
    setPlacements(pl.data || []);
    setBench(bn.data || []);
    setMargin(mg);
    setInvoices(inv.data || []);
    setTimesheets(ts.data || []);
    setVendors(vn.data || []);
    setSubmissions(sb.data || []);
    setCandidates(cand.data || []);
  };

  const setTimesheetStatus = (id, status) =>
    act(() => apiRequest(`/staffing/timesheets/${id}/status`, { method: "PUT", body: JSON.stringify({ status }) }), `Timesheet ${status.toLowerCase()}.`);

  const generateInvoice = (timesheetId) =>
    act(() => apiRequest(`/staffing/invoices/from-timesheet/${timesheetId}`, { method: "POST", body: JSON.stringify({}) }), "Invoice generated.");

  const setInvoiceStatus = (id, status) =>
    act(() => apiRequest(`/staffing/invoices/${id}/status`, { method: "PUT", body: JSON.stringify({ status }) }), `Invoice marked ${status}.`);

  const addVendor = () => {
    const body = { name: vendorForm.name.trim(), ...(vendorForm.contactName.trim() ? { contactName: vendorForm.contactName.trim() } : {}), ...(vendorForm.contactEmail.trim() ? { contactEmail: vendorForm.contactEmail.trim() } : {}) };
    if (!body.name) { setFeedback({ message: "Vendor name is required.", type: "error" }); return Promise.resolve(); }
    return act(async () => { await apiRequest("/staffing/vendors", { method: "POST", body: JSON.stringify(body) }); setVendorForm({ name: "", contactName: "", contactEmail: "" }); }, "Vendor added.");
  };

  const addSubmission = () => {
    if (!subForm.clientId || !subForm.role.trim()) { setFeedback({ message: "Client and role are required.", type: "error" }); return Promise.resolve(); }
    const body = {
      clientId: subForm.clientId,
      role: subForm.role.trim(),
      ...(subForm.candidateId ? { candidateId: subForm.candidateId } : {}),
      ...(subForm.submittedBillRate ? { submittedBillRate: Number(subForm.submittedBillRate) } : {})
    };
    return act(async () => { await apiRequest("/staffing/submissions", { method: "POST", body: JSON.stringify(body) }); setSubForm({ clientId: "", candidateId: "", role: "", submittedBillRate: "" }); }, "Candidate submitted to client.");
  };

  const setSubmissionStatus = (id, status) =>
    act(() => apiRequest(`/staffing/submissions/${id}/status`, { method: "PUT", body: JSON.stringify({ status }) }), `Submission marked ${status}.`);

  const saveClientEdit = () => {
    if (!editingClient) return Promise.resolve();
    const body = { name: String(editingClient.name || "").trim() };
    if (!body.name) { setFeedback({ message: "Client name is required.", type: "error" }); return Promise.resolve(); }
    if (String(editingClient.contactName || "").trim()) body.contactName = editingClient.contactName.trim();
    return act(async () => { await apiRequest(`/staffing/clients/${editingClient._id}`, { method: "PUT", body: JSON.stringify(body) }); setEditingClient(null); }, "Client updated.");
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
                <li key={cl._id} className="rounded border border-slate-100 bg-slate-50/70 px-2 py-1">
                  {editingClient && editingClient._id === cl._id ? (
                    <div className="space-y-1 py-1">
                      <input
                        aria-label="Edit client name"
                        className="w-full rounded border p-1 text-xs"
                        value={editingClient.name}
                        onChange={(e) => setEditingClient({ ...editingClient, name: e.target.value })}
                      />
                      <input
                        aria-label="Edit client contact name"
                        className="w-full rounded border p-1 text-xs"
                        placeholder="Contact name"
                        value={editingClient.contactName || ""}
                        onChange={(e) => setEditingClient({ ...editingClient, contactName: e.target.value })}
                      />
                      <div className="flex gap-2">
                        <button type="button" className="rounded bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white" onClick={saveClientEdit}>Save</button>
                        <button type="button" className="rounded border border-slate-300 px-2 py-0.5 text-[11px] font-semibold text-slate-700" onClick={() => setEditingClient(null)}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <span>{cl.name}</span>
                      <button
                        type="button"
                        className="rounded border border-slate-300 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                        onClick={() => setEditingClient({ _id: cl._id, name: cl.name || "", contactName: cl.contactName || "" })}
                      >
                        Edit
                      </button>
                    </div>
                  )}
                </li>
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

        <div id="timesheets" className="min-w-0">
          <SectionBlock title="Timesheets — approve and invoice">
            {timesheets.length ? (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Consultant</th>
                      <th className="px-3 py-2">Period</th>
                      <th className="px-3 py-2">Hours</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {timesheets.map((t) => (
                      <tr key={t._id} className="border-t border-slate-100">
                        <td className="px-3 py-2">{t.placementId?.employeeId?.userId?.name || t.placementId?.role || "—"}</td>
                        <td className="px-3 py-2">
                          {t.periodStart ? new Date(t.periodStart).toLocaleDateString() : "—"} → {t.periodEnd ? new Date(t.periodEnd).toLocaleDateString() : "—"}
                        </td>
                        <td className="px-3 py-2">{t.hours}</td>
                        <td className="px-3 py-2">{t.status}</td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap gap-1">
                            {t.status !== "Approved" ? (
                              <button type="button" className="rounded bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white" onClick={() => setTimesheetStatus(t._id, "Approved")}>
                                Approve
                              </button>
                            ) : null}
                            {t.status !== "Rejected" && t.status !== "Approved" ? (
                              <button type="button" className="rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-700" onClick={() => setTimesheetStatus(t._id, "Rejected")}>
                                Reject
                              </button>
                            ) : null}
                            {t.status === "Approved" ? (
                              <button type="button" className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white" onClick={() => generateInvoice(t._id)}>
                                Generate invoice
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-600">No timesheets yet. Log one above, then approve it to raise a client invoice.</p>
            )}
          </SectionBlock>
        </div>

        <div id="submissions" className="min-w-0">
          <SectionBlock title="Submissions to clients">
            <div className="space-y-2">
              <select aria-label="Client for submission" className="w-full rounded border p-2 text-xs" value={subForm.clientId} onChange={(e) => setSubForm({ ...subForm, clientId: e.target.value })}>
                <option value="">Client…</option>
                {clients.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
              </select>
              <select aria-label="Candidate for submission" className="w-full rounded border p-2 text-xs" value={subForm.candidateId} onChange={(e) => setSubForm({ ...subForm, candidateId: e.target.value })}>
                <option value="">Candidate (optional)…</option>
                {candidates.map((c) => <option key={c._id} value={c._id}>{c.fullName}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input aria-label="Role submitted for" className="rounded border p-2 text-xs" placeholder="Role" value={subForm.role} onChange={(e) => setSubForm({ ...subForm, role: e.target.value })} />
                <input aria-label="Submitted bill rate" className="rounded border p-2 text-xs" placeholder="Bill rate" value={subForm.submittedBillRate} onChange={(e) => setSubForm({ ...subForm, submittedBillRate: e.target.value })} />
              </div>
              <button type="button" className="rounded bg-slate-900 px-3 py-2 text-xs font-semibold text-white" onClick={addSubmission}>
                Submit to client
              </button>
            </div>
            <ul className="mt-3 space-y-2 text-xs">
              {submissions.length ? submissions.map((s) => (
                <li key={s._id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-100 bg-slate-50/80 px-2 py-1">
                  <span className="text-slate-800">
                    {s.candidateId?.fullName || s.consultantName || "Consultant"} → {s.clientId?.name || "Client"} · {s.role} · <span className="font-semibold">{s.status}</span>
                  </span>
                  <select
                    aria-label={`Status for submission ${s.role}`}
                    className="rounded border p-1 text-[11px]"
                    value={s.status}
                    onChange={(e) => setSubmissionStatus(s._id, e.target.value)}
                  >
                    {["Submitted", "Interviewing", "Selected", "Rejected", "Onboarded"].map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </li>
              )) : <li className="text-slate-600">No submissions yet.</li>}
            </ul>
          </SectionBlock>
        </div>

        <div id="vendors" className="min-w-0">
          <SectionBlock title="Vendors">
            <div className="grid gap-2 sm:grid-cols-3">
              <input aria-label="Vendor name" className="rounded border p-2 text-xs" placeholder="Vendor name" value={vendorForm.name} onChange={(e) => setVendorForm({ ...vendorForm, name: e.target.value })} />
              <input aria-label="Vendor contact name" className="rounded border p-2 text-xs" placeholder="Contact name" value={vendorForm.contactName} onChange={(e) => setVendorForm({ ...vendorForm, contactName: e.target.value })} />
              <input aria-label="Vendor contact email" className="rounded border p-2 text-xs" placeholder="Contact email" value={vendorForm.contactEmail} onChange={(e) => setVendorForm({ ...vendorForm, contactEmail: e.target.value })} />
            </div>
            <button type="button" className="mt-2 rounded bg-slate-900 px-3 py-2 text-xs font-semibold text-white" onClick={addVendor}>
              Add vendor
            </button>
            <ul className="mt-3 space-y-1 text-xs">
              {vendors.length ? vendors.map((v) => (
                <li key={v._id} className="rounded border border-slate-100 bg-slate-50/80 px-2 py-1 text-slate-800">
                  {v.name}{v.contactName ? ` · ${v.contactName}` : ""}{v.status ? ` · ${v.status}` : ""}
                </li>
              )) : <li className="text-slate-600">No vendors yet.</li>}
            </ul>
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
                      <td className="px-3 py-2">
                        <select
                          aria-label={`Status for invoice ${inv.number}`}
                          className="rounded border p-1 text-[11px]"
                          value={inv.status}
                          onChange={(e) => setInvoiceStatus(inv._id, e.target.value)}
                        >
                          {["Draft", "Sent", "Paid"].map((v) => <option key={v} value={v}>{v}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              No client invoices yet. Log a timesheet, approve it in the Timesheets section, then choose Generate invoice.
            </p>
          )}
        </SectionBlock>
      </div>
    </DashboardShell>
  );
}
