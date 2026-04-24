"use client";

import { useEffect, useState } from "react";
import DashboardShell from "@/components/DashboardShell";
import SectionBlock from "@/components/SectionBlock";
import { apiRequest } from "@/lib/api";
import { asApiList } from "@/lib/apiList";
import FeedbackBanner from "@/components/FeedbackBanner";
import { getUser } from "@/lib/auth";
import ValidatedInput from "@/components/ValidatedInput";
import ActionListSection from "@/components/ActionListSection";

export default function HRDashboard() {
  const [reimbursements, setReimbursements] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [policy, setPolicy] = useState(null);
  const [reimbursementForm, setReimbursementForm] = useState({
    employeeId: "",
    title: "",
    amount: "",
    expenseDate: "",
    receiptUrl: ""
  });
  const [holidayForm, setHolidayForm] = useState({ name: "", date: "", type: "Company", description: "" });
  const [shiftForm, setShiftForm] = useState({ employeeId: "", shiftDate: "", startTime: "09:00", endTime: "18:00", shiftType: "General" });
  const [policyDraft, setPolicyDraft] = useState(JSON.stringify({}, null, 2));
  const [feedback, setFeedback] = useState({ message: "", type: "info" });
  const [reimSearch, setReimSearch] = useState("");
  const [holidaySearch, setHolidaySearch] = useState("");
  const [reimPage, setReimPage] = useState(1);
  const [holidayPage, setHolidayPage] = useState(1);
  const pageSize = 5;
  const role = getUser()?.role;
  const canManageHr = ["Admin", "HR"].includes(role);
  const reimbursementErrors = {
    employeeId: reimbursementForm.employeeId ? "" : "Required",
    title: reimbursementForm.title ? "" : "Required",
    amount: reimbursementForm.amount ? "" : "Required",
    expenseDate: reimbursementForm.expenseDate ? "" : "Required"
  };
  const holidayErrors = {
    name: holidayForm.name ? "" : "Required",
    date: holidayForm.date ? "" : "Required"
  };
  const shiftErrors = {
    employeeId: shiftForm.employeeId ? "" : "Required",
    shiftDate: shiftForm.shiftDate ? "" : "Required",
    startTime: shiftForm.startTime ? "" : "Required",
    endTime: shiftForm.endTime ? "" : "Required"
  };

  const loadAll = async () => {
    const [reim, hol, sh, pol] = await Promise.all([
      apiRequest("/reimbursements"),
      apiRequest("/holidays"),
      apiRequest("/shifts"),
      apiRequest("/policies")
    ]);
    setReimbursements(asApiList(reim));
    setHolidays(asApiList(hol));
    setShifts(asApiList(sh));
    setPolicy(pol || null);
    setPolicyDraft(JSON.stringify(pol || {}, null, 2));
  };

  useEffect(() => {
    loadAll().catch(() => null);
  }, []);

  const createReimbursement = async () => {
    if (!reimbursementForm.employeeId || !reimbursementForm.title || !reimbursementForm.amount || !reimbursementForm.expenseDate) {
      setFeedback({ message: "Reimbursement form is incomplete.", type: "error" });
      return;
    }
    await apiRequest("/reimbursements", { method: "POST", body: JSON.stringify(reimbursementForm) });
    await loadAll();
    setFeedback({ message: "Reimbursement created.", type: "success" });
  };

  const updateReimbursementStatus = async (id, status) => {
    await apiRequest(`/reimbursements/${id}/status`, { method: "PUT", body: JSON.stringify({ status }) });
    await loadAll();
    setFeedback({ message: `Reimbursement marked ${status}.`, type: "success" });
  };

  const createHoliday = async () => {
    if (!holidayForm.name || !holidayForm.date) {
      setFeedback({ message: "Holiday name and date are required.", type: "error" });
      return;
    }
    await apiRequest("/holidays", { method: "POST", body: JSON.stringify(holidayForm) });
    await loadAll();
    setFeedback({ message: "Holiday added.", type: "success" });
  };

  const deleteHoliday = async (id) => {
    await apiRequest(`/holidays/${id}`, { method: "DELETE" });
    await loadAll();
    setFeedback({ message: "Holiday deleted.", type: "success" });
  };

  const assignShift = async () => {
    if (!shiftForm.employeeId || !shiftForm.shiftDate || !shiftForm.startTime || !shiftForm.endTime) {
      setFeedback({ message: "Shift form is incomplete.", type: "error" });
      return;
    }
    await apiRequest("/shifts", { method: "POST", body: JSON.stringify(shiftForm) });
    await loadAll();
    setFeedback({ message: "Shift assigned.", type: "success" });
  };

  const savePolicy = async () => {
    try {
      const parsed = JSON.parse(policyDraft);
      await apiRequest("/policies", { method: "PUT", body: JSON.stringify(parsed) });
      await loadAll();
      setFeedback({ message: "Policy saved.", type: "success" });
    } catch (error) {
      setFeedback({ message: "Invalid policy JSON.", type: "error" });
    }
  };

  const filteredReimbursements = reimbursements.filter((item) =>
    `${item.title} ${item.status}`.toLowerCase().includes(reimSearch.toLowerCase())
  );
  const filteredHolidays = holidays.filter((item) =>
    `${item.name} ${item.type}`.toLowerCase().includes(holidaySearch.toLowerCase())
  );
  const pagedReim = filteredReimbursements.slice((reimPage - 1) * pageSize, reimPage * pageSize);
  const pagedHoliday = filteredHolidays.slice((holidayPage - 1) * pageSize, holidayPage * pageSize);

  return (
    <DashboardShell title="HR Dashboard">
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="xl:col-span-2">
          <FeedbackBanner message={feedback.message} type={feedback.type} />
        </div>
        <SectionBlock title="Reimbursements">
          <ActionListSection
            formSlot={
              <div className="grid gap-2 md:grid-cols-2">
                <ValidatedInput placeholder="Employee ID" value={reimbursementForm.employeeId} error={reimbursementErrors.employeeId} onChange={(e) => setReimbursementForm({ ...reimbursementForm, employeeId: e.target.value })} />
                <ValidatedInput placeholder="Title" value={reimbursementForm.title} error={reimbursementErrors.title} onChange={(e) => setReimbursementForm({ ...reimbursementForm, title: e.target.value })} />
                <ValidatedInput placeholder="Amount" value={reimbursementForm.amount} error={reimbursementErrors.amount} onChange={(e) => setReimbursementForm({ ...reimbursementForm, amount: e.target.value })} />
                <ValidatedInput type="date" value={reimbursementForm.expenseDate} error={reimbursementErrors.expenseDate} onChange={(e) => setReimbursementForm({ ...reimbursementForm, expenseDate: e.target.value })} />
                <ValidatedInput className="md:col-span-2" placeholder="Receipt URL" value={reimbursementForm.receiptUrl} onChange={(e) => setReimbursementForm({ ...reimbursementForm, receiptUrl: e.target.value })} />
                <button disabled={!canManageHr} className="rounded bg-slate-900 p-2 text-xs text-white md:col-span-2 disabled:opacity-40" onClick={createReimbursement}>Create Reimbursement</button>
              </div>
            }
            searchValue={reimSearch}
            onSearchChange={(e) => {
              setReimPage(1);
              setReimSearch(e.target.value);
            }}
            searchPlaceholder="Search reimbursements..."
            items={pagedReim}
            page={reimPage}
            pageSize={pageSize}
            onPrev={() => setReimPage((p) => Math.max(1, p - 1))}
            onNext={() => setReimPage((p) => p + 1)}
            renderItem={(item) => (
              <div key={item._id} className="flex items-center justify-between rounded border p-2 text-xs">
                <span>{item.title} - {item.status}</span>
                <div className="space-x-2">
                  <button disabled={!canManageHr} className="rounded bg-emerald-700 px-2 py-1 text-white disabled:opacity-40" onClick={() => updateReimbursementStatus(item._id, "Approved")}>Approve</button>
                  <button disabled={!canManageHr} className="rounded bg-rose-700 px-2 py-1 text-white disabled:opacity-40" onClick={() => updateReimbursementStatus(item._id, "Rejected")}>Reject</button>
                </div>
              </div>
            )}
          />
        </SectionBlock>
        <SectionBlock title="Holiday Calendar">
          <ActionListSection
            formSlot={
              <div className="grid gap-2 md:grid-cols-2">
                <ValidatedInput placeholder="Name" value={holidayForm.name} error={holidayErrors.name} onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })} />
                <ValidatedInput type="date" value={holidayForm.date} error={holidayErrors.date} onChange={(e) => setHolidayForm({ ...holidayForm, date: e.target.value })} />
                <ValidatedInput placeholder="Type" value={holidayForm.type} onChange={(e) => setHolidayForm({ ...holidayForm, type: e.target.value })} />
                <ValidatedInput placeholder="Description" value={holidayForm.description} onChange={(e) => setHolidayForm({ ...holidayForm, description: e.target.value })} />
                <button disabled={!canManageHr} className="rounded bg-slate-900 p-2 text-xs text-white md:col-span-2 disabled:opacity-40" onClick={createHoliday}>Add Holiday</button>
              </div>
            }
            searchValue={holidaySearch}
            onSearchChange={(e) => {
              setHolidayPage(1);
              setHolidaySearch(e.target.value);
            }}
            searchPlaceholder="Search holidays..."
            items={pagedHoliday}
            page={holidayPage}
            pageSize={pageSize}
            onPrev={() => setHolidayPage((p) => Math.max(1, p - 1))}
            onNext={() => setHolidayPage((p) => p + 1)}
            renderItem={(item) => (
              <div key={item._id} className="flex items-center justify-between rounded border p-2 text-xs">
                <span>{item.name}</span>
                <button disabled={!canManageHr} className="rounded bg-rose-700 px-2 py-1 text-white disabled:opacity-40" onClick={() => deleteHoliday(item._id)}>Delete</button>
              </div>
            )}
          />
        </SectionBlock>
        <SectionBlock title="Shift Scheduling">
          <div className="grid gap-2 md:grid-cols-2">
            <ValidatedInput placeholder="Employee ID" value={shiftForm.employeeId} error={shiftErrors.employeeId} onChange={(e) => setShiftForm({ ...shiftForm, employeeId: e.target.value })} />
            <ValidatedInput type="date" value={shiftForm.shiftDate} error={shiftErrors.shiftDate} onChange={(e) => setShiftForm({ ...shiftForm, shiftDate: e.target.value })} />
            <ValidatedInput type="time" value={shiftForm.startTime} error={shiftErrors.startTime} onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })} />
            <ValidatedInput type="time" value={shiftForm.endTime} error={shiftErrors.endTime} onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })} />
            <button disabled={!canManageHr} className="rounded bg-slate-900 p-2 text-xs text-white md:col-span-2 disabled:opacity-40" onClick={assignShift}>Assign Shift</button>
          </div>
          <p className="mt-2 text-xs text-slate-600">Assigned shifts: {shifts.length}</p>
        </SectionBlock>
        <SectionBlock title="HR Policy Configuration">
          <textarea className="h-48 w-full rounded bg-slate-50 p-3 text-xs text-slate-700" value={policyDraft} onChange={(e) => setPolicyDraft(e.target.value)} />
          <div className="mt-2 flex gap-2">
            <button disabled={!canManageHr} className="rounded bg-slate-900 px-3 py-1 text-xs text-white disabled:opacity-40" onClick={savePolicy}>Save Policy</button>
            <button className="rounded border px-3 py-1 text-xs" onClick={() => setPolicyDraft(JSON.stringify(policy || {}, null, 2))}>Reset</button>
          </div>
        </SectionBlock>
      </div>
    </DashboardShell>
  );
}
