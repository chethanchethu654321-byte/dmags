"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import DashboardShell from "@/components/DashboardShell";
import SectionBlock from "@/components/SectionBlock";
import { apiRequest } from "@/lib/api";
import { asApiList } from "@/lib/apiList";
import FeedbackBanner from "@/components/FeedbackBanner";
import DashboardAnalytics from "@/components/DashboardAnalytics";
import InfoCard from "@/components/InfoCard";
import ValidatedInput from "@/components/ValidatedInput";
import ActionListSection from "@/components/ActionListSection";

export default function HRDashboard() {
  const [reimbursements, setReimbursements] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [policy, setPolicy] = useState(null);
  const [attendance, setAttendance] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [pipeline, setPipeline] = useState([]);
  const [interviews, setInterviews] = useState([]);
  const [payroll, setPayroll] = useState([]);
  const [leaves, setLeaves] = useState([]);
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
  const [employees, setEmployees] = useState([]);
  const [hireForm, setHireForm] = useState({
    candidateId: "",
    employeeCode: "",
    joinDate: "",
    designation: "",
    department: "",
    salary: "",
    email: "",
    password: ""
  });
  const [hireNote, setHireNote] = useState("");
  const [feedback, setFeedback] = useState({ message: "", type: "info" });
  const [reimSearch, setReimSearch] = useState("");
  const [holidaySearch, setHolidaySearch] = useState("");
  const [reimPage, setReimPage] = useState(1);
  const [holidayPage, setHolidayPage] = useState(1);
  const pageSize = 5;
  const canManageHr = true;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [cycles, setCycles] = useState([]);
  const [okrs, setOkrs] = useState([]);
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
  const hireErrors = {
    candidateId: hireForm.candidateId ? "" : "Required",
    employeeCode: hireForm.employeeCode ? "" : "Required",
    joinDate: hireForm.joinDate ? "" : "Required"
  };

  const loadAll = async () => {
    setLoading(true);
    setLoadError("");

    let hadFailure = false;
    const safe = async (path, fallback) => {
      try {
        return await apiRequest(path);
      } catch (e) {
        hadFailure = true;
        return fallback;
      }
    };

    const [reim, hol, sh, pol, emp, attendanceRows, jobsRows, pipelineRows, interviewRows, payrollRows, leaveRows, perfCycles, perfOkrs] = await Promise.all([
      safe("/reimbursements", []),
      safe("/holidays", []),
      safe("/shifts", []),
      safe("/policies", null),
      safe("/employees", { data: [] }),
      safe("/attendance", { data: [] }),
      safe("/jobs", { data: [] }),
      safe("/pipeline", []),
      safe("/interviews", { data: [] }),
      safe("/payroll", { data: [] }),
      safe("/leaves", { data: [] }),
      safe("/performance/cycles", []),
      safe("/performance/okrs", [])
    ]);

    setReimbursements(asApiList(reim));
    setHolidays(asApiList(hol));
    setShifts(asApiList(sh));
    setPolicy(pol || null);
    setPolicyDraft(JSON.stringify(pol || {}, null, 2));
    setEmployees(emp?.data || []);
    setAttendance(attendanceRows?.data || []);
    setJobs(jobsRows?.data || []);
    setPipeline(Array.isArray(pipelineRows) ? pipelineRows : []);
    setInterviews(asApiList(interviewRows));
    setPayroll(payrollRows?.data || []);
    setLeaves(leaveRows?.data || []);
    setCycles(asApiList(perfCycles));
    setOkrs(asApiList(perfOkrs));

    setLoading(false);
    if (hadFailure) {
      setLoadError("Some HR dashboard data could not be loaded. You can still manage items that did load.");
    }
  };

  useEffect(() => {
    loadAll();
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

  const hireCandidate = async () => {
    if (!hireForm.candidateId || !hireForm.employeeCode || !hireForm.joinDate) {
      setFeedback({ message: "Candidate ID, employee code, and join date are required.", type: "error" });
      return;
    }
    setHireNote("");
    try {
      const body = {
        candidateId: hireForm.candidateId.trim(),
        employeeCode: hireForm.employeeCode.trim(),
        joinDate: hireForm.joinDate,
        designation: hireForm.designation.trim(),
        department: hireForm.department.trim(),
        salary: Number(hireForm.salary) || 0,
        ...(hireForm.email.trim() ? { email: hireForm.email.trim().toLowerCase() } : {}),
        ...(hireForm.password.trim() ? { password: hireForm.password } : {})
      };
      const res = await apiRequest("/employees/convert", { method: "POST", body: JSON.stringify(body) });
      await loadAll();
      setFeedback({ message: "Candidate hired — employee record and login created.", type: "success" });
      if (res.initialPassword) {
        setHireNote(`Generated password for the new hire (copy now; it cannot be shown again): ${res.initialPassword}`);
      }
      setHireForm({
        candidateId: "",
        employeeCode: "",
        joinDate: "",
        designation: "",
        department: "",
        salary: "",
        email: "",
        password: ""
      });
    } catch (e) {
      setFeedback({ message: e.message || "Hire failed", type: "error" });
    }
  };

  const savePolicy = async () => {
    try {
      const parsed = JSON.parse(policyDraft);
      await apiRequest("/policies", { method: "PUT", body: JSON.stringify(parsed) });
      await loadAll();
      setFeedback({ message: "Policy saved.", type: "success" });
    } catch {
      setFeedback({ message: "Invalid policy JSON.", type: "error" });
    }
  };

  const filteredReimbursements = reimbursements.filter((item) => `${item.title} ${item.status}`.toLowerCase().includes(reimSearch.toLowerCase()));
  const filteredHolidays = holidays.filter((item) => `${item.name} ${item.type}`.toLowerCase().includes(holidaySearch.toLowerCase()));
  const pagedReim = filteredReimbursements.slice((reimPage - 1) * pageSize, reimPage * pageSize);
  const pagedHoliday = filteredHolidays.slice((holidayPage - 1) * pageSize, holidayPage * pageSize);
  const pendingLeaves = leaves.filter((item) => item.status === "Pending");
  const pendingReimbursements = reimbursements.filter((item) => item.status === "Pending");
  const todayAttendance = attendance.filter((item) => item.date && new Date(item.date).toDateString() === new Date().toDateString());
  const absentees = todayAttendance.filter((item) => String(item.status || "").toLowerCase() !== "present");
  const onboardingCandidates = pipeline.reduce((sum, column) => sum + (column.items?.length || 0), 0);
  const payrollPending = payroll.filter((item) => String(item.month || "").startsWith(new Date().toISOString().slice(0, 7))).length === 0;
  const interviewsToday = interviews.filter((item) => item.scheduledAt && new Date(item.scheduledAt).toDateString() === new Date().toDateString());

  return (
    <DashboardShell
      title="HR dashboard"
      description="Manage daily HR operations, approvals, people records, and the hiring-to-employee handoff."
      primaryAction={{ label: "Add Employee", href: "#employees" }}
      breadcrumbs={[{ label: "Dashboard" }, { label: "HR" }]}
      allowedRoles={["Admin", "HR"]}
    >
      <div className="space-y-6">
        {loading ? <p className="text-sm text-slate-600">Loading HR dashboard…</p> : null}
        {loadError ? <FeedbackBanner message={loadError} type="error" /> : null}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <InfoCard title="Employees" value={employees.length} subtitle="People directory" />
          <InfoCard title="Attendance today" value={todayAttendance.length} subtitle={`${absentees.length} need attention`} />
          <InfoCard title="Pending leave requests" value={pendingLeaves.length} subtitle="Approvals queue" />
          <InfoCard title="Pending reimbursements" value={pendingReimbursements.length} subtitle="Claims to review" />
          <InfoCard title="Onboarding candidates" value={onboardingCandidates} subtitle={`${jobs.length} active jobs`} />
          <InfoCard title="Payroll pending" value={payrollPending ? "Yes" : "No"} subtitle={new Date().toLocaleString(undefined, { month: "long", year: "numeric" })} />
        </div>

        <SectionBlock title="Quick actions">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {[
              ["Add Candidate", "/dashboard/recruiter#candidates"],
              ["Add Employee", "#employees"],
              ["Mark Attendance", "#attendance"],
              ["Review Leave Requests", "#leaves"],
              ["Review Reimbursements", "#reimbursements"]
            ].map(([label, href]) => (
              <Link key={label} href={href} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-sm font-medium text-slate-800 transition hover:bg-white">
                {label}
              </Link>
            ))}
          </div>
        </SectionBlock>

        <div className="grid gap-6 xl:grid-cols-[1.15fr,0.85fr]">
          <SectionBlock title="Today's work">
            <div className="space-y-3">
              {[
                { label: "Absentees", value: absentees.length, href: "#attendance" },
                { label: "Leave approvals", value: pendingLeaves.length, href: "#leaves" },
                { label: "Interviews today", value: interviewsToday.length, href: "/dashboard/recruiter#interviews" },
                { label: "Payroll reminder", value: payrollPending ? "Pending" : "Up to date", href: "#payroll" }
              ].map((item) => (
                <Link key={item.label} href={item.href} className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
                  <span>{item.label}</span>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-900">{item.value}</span>
                </Link>
              ))}
            </div>
          </SectionBlock>

          <SectionBlock title="Module relationships">
            <div className="space-y-3 text-sm text-slate-600">
              {[
                "Candidate to employee handoff",
                "Employee profile to attendance and leave",
                "Reimbursements to approval and records",
                "Payroll readiness from operations data"
              ].map((item, index) => (
                <div key={item} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white">{index + 1}</span>
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </SectionBlock>
        </div>

        <div id="analytics">
          <SectionBlock title="HR Analytics">
            <DashboardAnalytics />
          </SectionBlock>
        </div>

        <div id="performance">
          <SectionBlock title="Performance">
            {cycles.length || okrs.length ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <InfoCard title="Appraisal cycles" value={cycles.length} subtitle="Planning & review windows" />
                <InfoCard title="OKRs created" value={okrs.length} subtitle="Goal tracking across quarters" />
                <InfoCard title="Review readiness" value="In progress" subtitle="Use Admin for rating & reviews" />
              </div>
            ) : (
              <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">
                No performance cycles or OKRs yet. Create them from the Admin dashboard to start planning and reviews.
              </p>
            )}
          </SectionBlock>
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          <div id="employees">
            <SectionBlock title="Employee directory">
              <p className="mb-3 text-sm text-slate-600">Use these employee IDs when creating shifts, reimbursements, and payroll-related actions.</p>
              <div className="max-h-72 overflow-auto rounded-2xl border border-slate-200">
                <table className="min-w-full text-left text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Employee ID</th>
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">Person</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees.map((row) => (
                      <tr key={row._id} className="border-t border-slate-100">
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">{row._id}</td>
                        <td className="px-4 py-3">{row.employeeCode || "—"}</td>
                        <td className="px-4 py-3">{row.userId?.name || "—"}</td>
                      </tr>
                    ))}
                    {!employees.length ? (
                      <tr>
                        <td colSpan={3} className="px-4 py-6 text-slate-500">
                          No employees added yet. Convert a hired candidate or add an employee to begin people operations.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </SectionBlock>
          </div>

          <div id="attendance">
            <SectionBlock title="Attendance summary">
              {todayAttendance.length ? (
                <div className="space-y-3">
                  {todayAttendance.slice(0, 5).map((row) => (
                    <div key={row._id} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-sm font-medium text-slate-900">{row.employeeId?.userId?.name || row.employeeId || "Attendance record"}</p>
                      <p className="mt-1 text-xs text-slate-500">{row.status || "Marked"} · {row.date ? new Date(row.date).toLocaleDateString() : "Today"}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">
                  No attendance records for today yet. Mark attendance to start the daily summary.
                </p>
              )}
            </SectionBlock>
          </div>
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          <div id="leaves">
            <SectionBlock title="Leave approvals">
              {pendingLeaves.length ? (
                <div className="space-y-3">
                  {pendingLeaves.slice(0, 5).map((item) => (
                    <div key={item._id} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-sm font-medium text-slate-900">{item.employeeId?.userId?.name || item.employeeId || "Leave request"}</p>
                      <p className="mt-1 text-xs text-slate-500">{item.leaveType || "Leave"} · {item.status}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">No leave requests found.</p>
              )}
            </SectionBlock>
          </div>

          <div id="payroll">
            <SectionBlock title="Payroll readiness">
              <p className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-600">
                {payrollPending
                  ? "No payroll runs found for the current month. Review attendance, leaves, and reimbursements before generating payroll."
                  : "Payroll already has records for the current month. Review exceptions before finalizing payslips."}
              </p>
            </SectionBlock>
          </div>
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          <div className="xl:col-span-2">
            <FeedbackBanner message={feedback.message} type={feedback.type} />
            {hireNote ? (
              <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">{hireNote}</p>
            ) : null}
          </div>

          <div className="xl:col-span-2">
            <SectionBlock title="Hire a candidate (create employee + login)">
              <p className="mb-3 text-xs text-slate-600">
                Turns a <strong>candidate</strong> into an <strong>employee</strong> and creates an <strong>Employee</strong> role login.
              </p>
              <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
                <ValidatedInput placeholder="Candidate ID (from pipeline)" value={hireForm.candidateId} error={hireErrors.candidateId} onChange={(e) => setHireForm({ ...hireForm, candidateId: e.target.value })} />
                <ValidatedInput placeholder="Employee code (e.g. EMP001)" value={hireForm.employeeCode} error={hireErrors.employeeCode} onChange={(e) => setHireForm({ ...hireForm, employeeCode: e.target.value })} />
                <ValidatedInput type="date" value={hireForm.joinDate} error={hireErrors.joinDate} onChange={(e) => setHireForm({ ...hireForm, joinDate: e.target.value })} />
                <ValidatedInput placeholder="Designation (optional)" value={hireForm.designation} onChange={(e) => setHireForm({ ...hireForm, designation: e.target.value })} />
                <ValidatedInput placeholder="Department (optional)" value={hireForm.department} onChange={(e) => setHireForm({ ...hireForm, department: e.target.value })} />
                <ValidatedInput placeholder="Salary (number)" value={hireForm.salary} onChange={(e) => setHireForm({ ...hireForm, salary: e.target.value })} />
                <ValidatedInput placeholder="Login email override (optional)" value={hireForm.email} onChange={(e) => setHireForm({ ...hireForm, email: e.target.value })} />
                <ValidatedInput type="password" placeholder="Password (optional)" value={hireForm.password} onChange={(e) => setHireForm({ ...hireForm, password: e.target.value })} />
                <button type="button" disabled={!canManageHr} className="rounded bg-slate-900 p-2 text-xs text-white disabled:opacity-40 lg:col-span-3" onClick={hireCandidate}>
                  Hire candidate
                </button>
              </div>
            </SectionBlock>
          </div>

          <SectionBlock title="Reimbursements" rightSlot={<span id="reimbursements" className="text-xs text-slate-500">Approval queue</span>}>
            <ActionListSection
              formSlot={
                <div className="grid gap-2 md:grid-cols-2">
                  <ValidatedInput placeholder="Employee ID" value={reimbursementForm.employeeId} error={reimbursementErrors.employeeId} onChange={(e) => setReimbursementForm({ ...reimbursementForm, employeeId: e.target.value })} />
                  <ValidatedInput placeholder="Title" value={reimbursementForm.title} error={reimbursementErrors.title} onChange={(e) => setReimbursementForm({ ...reimbursementForm, title: e.target.value })} />
                  <ValidatedInput placeholder="Amount" value={reimbursementForm.amount} error={reimbursementErrors.amount} onChange={(e) => setReimbursementForm({ ...reimbursementForm, amount: e.target.value })} />
                  <ValidatedInput type="date" value={reimbursementForm.expenseDate} error={reimbursementErrors.expenseDate} onChange={(e) => setReimbursementForm({ ...reimbursementForm, expenseDate: e.target.value })} />
                  <ValidatedInput placeholder="Receipt URL" value={reimbursementForm.receiptUrl} onChange={(e) => setReimbursementForm({ ...reimbursementForm, receiptUrl: e.target.value })} />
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
              emptyMessage="No reimbursement claims found."
            />
          </SectionBlock>

          <SectionBlock title="Holiday Calendar" rightSlot={<span id="holidays" className="text-xs text-slate-500">Upcoming holidays</span>}>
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
              emptyMessage="No holidays scheduled yet."
            />
          </SectionBlock>

          <SectionBlock title="Shift Scheduling" rightSlot={<span id="shifts" className="text-xs text-slate-500">Date-based planning</span>}>
            <div className="grid gap-2 md:grid-cols-2">
              <ValidatedInput placeholder="Employee ID" value={shiftForm.employeeId} error={shiftErrors.employeeId} onChange={(e) => setShiftForm({ ...shiftForm, employeeId: e.target.value })} />
              <ValidatedInput type="date" value={shiftForm.shiftDate} error={shiftErrors.shiftDate} onChange={(e) => setShiftForm({ ...shiftForm, shiftDate: e.target.value })} />
              <ValidatedInput type="time" value={shiftForm.startTime} error={shiftErrors.startTime} onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })} />
              <ValidatedInput type="time" value={shiftForm.endTime} error={shiftErrors.endTime} onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })} />
              <button disabled={!canManageHr} className="rounded bg-slate-900 p-2 text-xs text-white md:col-span-2 disabled:opacity-40" onClick={assignShift}>Assign Shift</button>
            </div>
            <p className="mt-2 text-xs text-slate-600">Assigned shifts: {shifts.length}</p>
          </SectionBlock>

          <SectionBlock title="HR Policy Configuration" rightSlot={<span className="text-xs text-slate-500">Workspace rules</span>}>
            <textarea className="h-48 w-full rounded bg-slate-50 p-3 text-xs text-slate-700" value={policyDraft} onChange={(e) => setPolicyDraft(e.target.value)} />
            <div className="mt-2 flex gap-2">
              <button disabled={!canManageHr} className="rounded bg-slate-900 px-3 py-1 text-xs text-white disabled:opacity-40" onClick={savePolicy}>Save Policy</button>
              <button className="rounded border px-3 py-1 text-xs" onClick={() => setPolicyDraft(JSON.stringify(policy || {}, null, 2))}>Reset</button>
            </div>
          </SectionBlock>
        </div>
      </div>
    </DashboardShell>
  );
}
