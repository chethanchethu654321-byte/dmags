"use client";

import { useEffect, useState } from "react";
import DashboardShell from "@/components/DashboardShell";
import SectionBlock from "@/components/SectionBlock";
import FeedbackBanner from "@/components/FeedbackBanner";
import { apiRequest, apiDownloadBlob } from "@/lib/api";

const thisMonth = () => new Date().toISOString().slice(0, 7);
const money = (n) => Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function PayrollPage() {
  const [employees, setEmployees] = useState([]);
  const [policy, setPolicy] = useState(null);
  // PUT /payroll/statutory/policy had no UI ("a settings UI is coming"). The
  // salary-derivation split is the safe field to expose; raw PF/ESI rates stay
  // read-only (they are provisional and need a CA's sign-off).
  const [derivation, setDerivation] = useState({ basicPercent: "", hraPercentOfBasic: "" });
  const [payslips, setPayslips] = useState([]);
  const [month, setMonth] = useState(thisMonth());
  const [form, setForm] = useState({ employeeId: "", monthlyCtc: "", basic: "", hra: "", specialAllowance: "" });
  const [feedback, setFeedback] = useState({ message: "", type: "info" });
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);

  const loadPayslips = async (m) => {
    const res = await apiRequest(`/payroll/statutory/payslips?month=${m}&limit=100`).catch(() => ({ data: [] }));
    setPayslips(res.data || []);
  };

  const savePolicyDerivation = async () => {
    const body = { derivation: {} };
    if (derivation.basicPercent !== "") body.derivation.basicPercent = Number(derivation.basicPercent);
    if (derivation.hraPercentOfBasic !== "") body.derivation.hraPercentOfBasic = Number(derivation.hraPercentOfBasic);
    if (!Object.keys(body.derivation).length) {
      setFeedback({ message: "Enter at least one derivation percentage.", type: "error" });
      return;
    }
    try {
      const updated = await apiRequest("/payroll/statutory/policy", { method: "PUT", body: JSON.stringify(body) });
      if (updated?.policy) setPolicy(updated);
      setFeedback({ message: "Salary derivation updated.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Could not update the policy.", type: "error" });
    }
  };

  useEffect(() => {
    (async () => {
      const emp = await apiRequest("/employees?limit=100").catch(() => ({ data: [] }));
      setEmployees(emp.data || []);
      const pol = await apiRequest("/payroll/statutory/policy").catch(() => null);
      setPolicy(pol);
      const d = pol?.policy?.derivation || {};
      setDerivation({
        basicPercent: d.basicPercent != null ? String(d.basicPercent) : "",
        hraPercentOfBasic: d.hraPercentOfBasic != null ? String(d.hraPercentOfBasic) : ""
      });
      await loadPayslips(month);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async () => {
    if (!form.employeeId) {
      setFeedback({ message: "Select an employee.", type: "error" });
      return;
    }
    const usingStructure = form.basic || form.hra || form.specialAllowance;
    if (!usingStructure && !form.monthlyCtc) {
      setFeedback({ message: "Enter a monthly CTC or a salary structure.", type: "error" });
      return;
    }
    setBusy(true);
    setFeedback({ message: "", type: "info" });
    try {
      const body = { employeeId: form.employeeId, month };
      if (usingStructure) {
        body.structure = {
          basic: Number(form.basic) || 0,
          hra: Number(form.hra) || 0,
          specialAllowance: Number(form.specialAllowance) || 0
        };
      } else {
        body.monthlyCtc = Number(form.monthlyCtc);
      }
      const res = await apiRequest("/payroll/statutory/run", { method: "POST", body: JSON.stringify(body) });
      setPreview(res.payslip);
      await loadPayslips(month);
      setFeedback({ message: "Payslip computed (Draft). Review below, then finalize.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message, type: "error" });
    } finally {
      setBusy(false);
    }
  };

  const finalize = async (id) => {
    try {
      await apiRequest(`/payroll/statutory/payslips/${id}/finalize`, { method: "POST" });
      await loadPayslips(month);
      setFeedback({ message: "Payslip finalized and locked.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message, type: "error" });
    }
  };

  const download = async (path, filename) => {
    try {
      const blob = await apiDownloadBlob(path);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setFeedback({ message: e.message, type: "error" });
    }
  };

  const empName = (p) => p.employeeId?.userId?.name || p.employeeId?.employeeCode || "—";

  return (
    <DashboardShell
      title="Statutory payroll"
      description="Run India statutory payroll (PF, ESI, Professional Tax, TDS), generate payslips, and export statutory registers."
      allowedRoles={["Admin", "HR"]}
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/admin" }, { label: "Payroll" }]}
    >
      <div className="space-y-6">
        <FeedbackBanner message={feedback.message} type={feedback.type} />

        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          ⚠️ Statutory figures use configurable FY2025-26 defaults and are <strong>not tax advice</strong>. TDS is a
          provisional monthly estimate. Validate all rates and outputs with a qualified payroll professional / CA before
          disbursing salaries or filing returns.
        </p>

        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-slate-600">
            Pay month
            <input
              type="month"
              className="mt-1 block rounded border p-2 text-sm"
              value={month}
              onChange={(e) => {
                setMonth(e.target.value);
                loadPayslips(e.target.value);
              }}
            />
          </label>
        </div>

        <SectionBlock title="Run payroll for an employee">
          <div className="grid gap-2 md:grid-cols-2">
            <select
              aria-label="Employee"
              className="rounded border p-2 text-sm"
              value={form.employeeId}
              onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
            >
              <option value="">Select employee…</option>
              {employees.map((e) => (
                <option key={e._id} value={e._id}>
                  {e.userId?.name || e.employeeCode} ({e.employeeCode})
                </option>
              ))}
            </select>
            <input
              className="rounded border p-2 text-sm"
              type="number"
              placeholder="Monthly CTC (auto-split)"
              value={form.monthlyCtc}
              onChange={(e) => setForm({ ...form, monthlyCtc: e.target.value })}
            />
          </div>
          <p className="mt-3 text-xs text-slate-500">Or enter an explicit monthly structure (overrides CTC):</p>
          <div className="mt-1 grid gap-2 md:grid-cols-3">
            <input className="rounded border p-2 text-sm" type="number" placeholder="Basic" value={form.basic} onChange={(e) => setForm({ ...form, basic: e.target.value })} />
            <input className="rounded border p-2 text-sm" type="number" placeholder="HRA" value={form.hra} onChange={(e) => setForm({ ...form, hra: e.target.value })} />
            <input className="rounded border p-2 text-sm" type="number" placeholder="Special allowance" value={form.specialAllowance} onChange={(e) => setForm({ ...form, specialAllowance: e.target.value })} />
          </div>
          <button className="mt-3 rounded bg-slate-900 px-4 py-2 text-xs text-white disabled:opacity-40" disabled={busy} onClick={run}>
            {busy ? "Computing…" : "Compute payslip"}
          </button>

          {preview ? (
            <div className="mt-4 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-2">
              <div>
                <p className="font-semibold text-slate-700">Earnings</p>
                <p>Gross: {money(preview.earnings.gross)}</p>
                <p>Basic: {money(preview.earnings.basic)} · HRA: {money(preview.earnings.hra)}</p>
              </div>
              <div>
                <p className="font-semibold text-slate-700">Deductions</p>
                <p>PF: {money(preview.deductions.pfEmployee)} · ESI: {money(preview.deductions.esiEmployee)}</p>
                <p>PT: {money(preview.deductions.professionalTax)} · TDS: {money(preview.deductions.tds)}</p>
              </div>
              <div className="sm:col-span-2 border-t border-slate-200 pt-2 text-sm font-semibold text-slate-900">
                Net pay: {money(preview.netPay)} · Employer cost: {money(preview.ctcMonthly)}
              </div>
            </div>
          ) : null}
        </SectionBlock>

        <SectionBlock
          title={`Payslips — ${month}`}
          rightSlot={
            <div className="flex flex-wrap gap-2">
              {["pf", "esi", "pt", "tds"].map((t) => (
                <button
                  key={t}
                  className="rounded border border-slate-300 px-2 py-1 text-xs uppercase text-slate-600"
                  onClick={() => download(`/payroll/statutory/registers/${t}?month=${month}`, `${t}-register-${month}.csv`)}
                >
                  {t} register
                </button>
              ))}
            </div>
          }
        >
          {payslips.length ? (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Employee</th>
                    <th className="px-3 py-2">Gross</th>
                    <th className="px-3 py-2">Deductions</th>
                    <th className="px-3 py-2">Net</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {payslips.map((p) => (
                    <tr key={p._id} className="border-t border-slate-100">
                      <td className="px-3 py-2">{empName(p)}</td>
                      <td className="px-3 py-2">{money(p.earnings?.gross)}</td>
                      <td className="px-3 py-2">{money(p.deductions?.total)}</td>
                      <td className="px-3 py-2 font-semibold">{money(p.netPay)}</td>
                      <td className="px-3 py-2">
                        {p.status}
                        {p.locked ? " 🔒" : ""}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="flex justify-end gap-2">
                          <button
                            className="rounded border border-slate-300 px-2 py-1"
                            onClick={() => download(`/payroll/statutory/payslips/${p._id}/pdf`, `payslip-${p.month}.pdf`)}
                          >
                            PDF
                          </button>
                          {!p.locked ? (
                            <button className="rounded bg-emerald-700 px-2 py-1 text-white" onClick={() => finalize(p._id)}>
                              Finalize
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
            <p className="text-xs text-slate-500">No payslips for {month} yet. Run payroll above.</p>
          )}
        </SectionBlock>

        {policy ? (
          <SectionBlock title="Statutory configuration">
            <div className="grid gap-2 text-xs text-slate-600 sm:grid-cols-2">
              <p>PF: {policy.policy.pf.employeePercent}% employee, ceiling ₹{policy.policy.pf.wageCeiling}</p>
              <p>ESI: {policy.policy.esi.employeePercent}% / {policy.policy.esi.employerPercent}% up to ₹{policy.policy.esi.grossCeiling}</p>
              <p>TDS regime: {policy.policy.tds.regime}, std deduction ₹{policy.policy.tds.standardDeduction}</p>
              <p>PT: {policy.policy.professionalTax.enabled ? "configured slabs" : "disabled"}</p>
            </div>
            <p className="mt-3 mb-1 text-xs text-slate-500">
              Statutory rates are provisional FY defaults — validate with a CA before disbursement. You can configure how gross salary derives basic and HRA:
            </p>
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label htmlFor="pol-basic" className="mb-1 block text-[11px] font-medium text-slate-700">Basic % of gross</label>
                <input id="pol-basic" type="number" min="1" max="100" className="w-28 rounded border p-2 text-xs" value={derivation.basicPercent} onChange={(e) => setDerivation({ ...derivation, basicPercent: e.target.value })} />
              </div>
              <div>
                <label htmlFor="pol-hra" className="mb-1 block text-[11px] font-medium text-slate-700">HRA % of basic</label>
                <input id="pol-hra" type="number" min="0" max="100" className="w-28 rounded border p-2 text-xs" value={derivation.hraPercentOfBasic} onChange={(e) => setDerivation({ ...derivation, hraPercentOfBasic: e.target.value })} />
              </div>
              <button type="button" className="rounded bg-slate-900 px-3 py-2 text-xs font-semibold text-white" onClick={savePolicyDerivation}>
                Save derivation
              </button>
            </div>
          </SectionBlock>
        ) : null}
      </div>
    </DashboardShell>
  );
}
