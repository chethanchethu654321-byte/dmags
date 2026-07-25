"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import DashboardShell from "@/components/DashboardShell";
import SectionBlock from "@/components/SectionBlock";
import { apiRequest } from "@/lib/api";
import { asApiList } from "@/lib/apiList";
import FeedbackBanner from "@/components/FeedbackBanner";
import DashboardAnalytics from "@/components/DashboardAnalytics";
import InfoCard from "@/components/InfoCard";
import ValidatedInput from "@/components/ValidatedInput";
import EmployeeSelect from "@/components/EmployeeSelect";
import ActionListSection from "@/components/ActionListSection";

const EMPLOYMENT_TYPES = ["Permanent", "Contract", "C2H", "Intern", "Consultant"];

function buildStaffingMeta(workforceCategory, employmentType, staffingForm) {
  const needs =
    workforceCategory === "client" || employmentType === "C2H";
  if (!needs) return undefined;
  const m = {
    clientCompany: String(staffingForm.clientCompany || "").trim(),
    vendorCompany: String(staffingForm.vendorCompany || "").trim(),
    deploymentStatus: String(staffingForm.deploymentStatus || "").trim(),
    contractStart: staffingForm.contractStart ? String(staffingForm.contractStart).trim() : "",
    contractEnd: staffingForm.contractEnd ? String(staffingForm.contractEnd).trim() : "",
    billingRate: staffingForm.billingRate,
    payoutSalary: staffingForm.payoutSalary,
    marginNote: String(staffingForm.marginNote || "").trim(),
    workLocation: String(staffingForm.workLocation || "").trim(),
    reportingContact: String(staffingForm.reportingContact || "").trim()
  };
  const has = Object.entries(m).some(([, v]) => v !== undefined && v !== "");
  return has ? m : undefined;
}

export default function HRDashboard() {
  const [reimbursements, setReimbursements] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [policy, setPolicy] = useState(null);
  const [attendance, setAttendance] = useState([]);
  // Attendance had no marking UI: POST /attendance/bulk and GET
  // /attendance/:employeeId were API-only, so the "Mark Attendance" anchor and
  // the daily summary had no way to actually record anything.
  const [attendanceDate, setAttendanceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [attendanceMarks, setAttendanceMarks] = useState({}); // { employeeId: status }
  const [historyEmpId, setHistoryEmpId] = useState("");
  const [attendanceHistory, setAttendanceHistory] = useState([]);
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
  const [policyForm, setPolicyForm] = useState({
    leavePolicy: { annual: 12, sick: 8, casual: 6 },
    attendancePolicy: { checkInGraceMinutes: 15, minWorkHours: 8 },
    reimbursementPolicy: { monthlyLimit: 10000, requiresReceiptAbove: 1000 }
  });
  const [employees, setEmployees] = useState([]);
  const [offers, setOffers] = useState([]);
  const [manualTab, setManualTab] = useState("single");
  const [workforceCategoryManual, setWorkforceCategoryManual] = useState("internal");
  const [workforceCategoryConvert, setWorkforceCategoryConvert] = useState("internal");
  const [staffingForm, setStaffingForm] = useState({
    clientCompany: "",
    vendorCompany: "",
    deploymentStatus: "",
    contractStart: "",
    contractEnd: "",
    billingRate: "",
    payoutSalary: "",
    marginNote: "",
    workLocation: "",
    reportingContact: ""
  });
  const [staffingFormConvert, setStaffingFormConvert] = useState({
    clientCompany: "",
    vendorCompany: "",
    deploymentStatus: "",
    contractStart: "",
    contractEnd: "",
    billingRate: "",
    payoutSalary: "",
    marginNote: "",
    workLocation: "",
    reportingContact: ""
  });
  const [manualForm, setManualForm] = useState({
    fullName: "",
    email: "",
    employeeCode: "",
    joinDate: "",
    designation: "",
    department: "",
    salary: "",
    employmentType: "Permanent",
    password: ""
  });
  const [manualUseCustomPassword, setManualUseCustomPassword] = useState(false);
  const [bulkRaw, setBulkRaw] = useState(
    `fullName,email,employeeCode,joinDate,designation,department,salary,employmentType
Priya Sharma,priya@company.com,EMP-101,2026-05-01,Analyst,Finance,55000,Permanent`
  );
  const [hireForm, setHireForm] = useState({
    candidateId: "",
    employeeCode: "",
    joinDate: "",
    designation: "",
    department: "",
    salary: "",
    employmentType: "Permanent",
    email: "",
    password: ""
  });
  const [hireUseCustomPassword, setHireUseCustomPassword] = useState(false);
  const [credentialNote, setCredentialNote] = useState("");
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
  const manualErrors = {
    fullName: manualForm.fullName ? "" : "Required",
    email: manualForm.email ? "" : "Required",
    employeeCode: manualForm.employeeCode ? "" : "Required",
    joinDate: manualForm.joinDate ? "" : "Required"
  };

  const acceptedOffers = useMemo(() => offers.filter((o) => o.status === "Accepted"), [offers]);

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

    const [reim, hol, sh, pol, emp, attendanceRows, jobsRows, pipelineRows, interviewRows, payrollRows, leaveRows, perfCycles, perfOkrs, offersRes] =
      await Promise.all([
        safe("/reimbursements", []),
        safe("/holidays", []),
        safe("/shifts", []),
        safe("/policies", null),
        safe("/employees", { data: [] }),
        Promise.resolve({ data: [] }), // no list endpoint; GET /attendance 404s (QA-003)
        safe("/jobs", { data: [] }),
        safe("/pipeline", []),
        safe("/interviews", { data: [] }),
        safe("/payroll/statutory/payslips", { data: [] }),
        safe("/leaves", { data: [] }),
        safe("/performance/cycles", []),
        safe("/performance/okrs", []),
        safe("/offers?limit=100", { data: [] })
      ]);

    setReimbursements(asApiList(reim));
    setHolidays(asApiList(hol));
    setShifts(asApiList(sh));
    setPolicy(pol || null);
    setPolicyForm({
      leavePolicy: { annual: 12, sick: 8, casual: 6, ...(pol?.leavePolicy || {}) },
      attendancePolicy: { checkInGraceMinutes: 15, minWorkHours: 8, ...(pol?.attendancePolicy || {}) },
      reimbursementPolicy: { monthlyLimit: 10000, requiresReceiptAbove: 1000, ...(pol?.reimbursementPolicy || {}) }
    });
    setEmployees(emp?.data || []);
    setAttendance(attendanceRows?.data || []);
    setJobs(jobsRows?.data || []);
    setPipeline(Array.isArray(pipelineRows) ? pipelineRows : []);
    setInterviews(asApiList(interviewRows));
    setPayroll(payrollRows?.data || []);
    setLeaves(leaveRows?.data || []);
    setCycles(asApiList(perfCycles));
    setOkrs(asApiList(perfOkrs));
    setOffers(asApiList(offersRes));

    setLoading(false);
    if (hadFailure) {
      setLoadError("Some HR dashboard data could not be loaded. You can still manage items that did load.");
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const createReimbursement = async () => {
    // API rejections were unhandled here: a 4xx left the form silent with no
    // message to the user and an unhandled promise rejection in the console (P1-005).
    try {
      if (!reimbursementForm.employeeId || !reimbursementForm.title || !reimbursementForm.amount || !reimbursementForm.expenseDate) {
        setFeedback({ message: "Reimbursement form is incomplete.", type: "error" });
        return;
      }
      await apiRequest("/reimbursements", { method: "POST", body: JSON.stringify(reimbursementForm) });
      await loadAll();
      setFeedback({ message: "Reimbursement created.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Something went wrong. Please try again.", type: "error" });
    }
  };

  const ATTENDANCE_STATUSES = ["Present", "Absent", "WFH", "Leave"];

  const saveBulkAttendance = async () => {
    const entries = Object.entries(attendanceMarks)
      .filter(([, status]) => status)
      .map(([employeeId, status]) => ({ employeeId, status }));
    if (!entries.length) {
      setFeedback({ message: "Set a status for at least one employee.", type: "error" });
      return;
    }
    try {
      await apiRequest("/attendance/bulk", {
        method: "POST",
        body: JSON.stringify({ date: attendanceDate, entries })
      });
      setFeedback({ message: `Attendance recorded for ${entries.length} employee(s) on ${attendanceDate}.`, type: "success" });
      if (historyEmpId) await loadEmployeeAttendance(historyEmpId);
    } catch (e) {
      setFeedback({ message: e.message || "Could not save attendance.", type: "error" });
    }
  };

  const loadEmployeeAttendance = async (employeeId) => {
    setHistoryEmpId(employeeId);
    if (!employeeId) {
      setAttendanceHistory([]);
      return;
    }
    try {
      const res = await apiRequest(`/attendance/${employeeId}`);
      setAttendanceHistory(res.data || res || []);
    } catch (e) {
      setAttendanceHistory([]);
      setFeedback({ message: e.message || "Could not load attendance history.", type: "error" });
    }
  };

  // Leave approval had no UI at all: employees could request leave but nobody
  // could action it in the product (PUT /leaves/:id/status was API-only).
  const updateLeaveStatus = async (id, status) => {
    try {
      await apiRequest(`/leaves/${id}/status`, { method: "PUT", body: JSON.stringify({ status }) });
      await loadAll();
      setFeedback({ message: `Leave ${status.toLowerCase()}.`, type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Could not update the leave request.", type: "error" });
    }
  };

  const updateReimbursementStatus = async (id, status) => {
    // API rejections were unhandled here: a 4xx left the form silent with no
    // message to the user and an unhandled promise rejection in the console (P1-005).
    try {
      await apiRequest(`/reimbursements/${id}/status`, { method: "PUT", body: JSON.stringify({ status }) });
      await loadAll();
      setFeedback({ message: `Reimbursement marked ${status}.`, type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Something went wrong. Please try again.", type: "error" });
    }
  };

  const createHoliday = async () => {
    // API rejections were unhandled here: a 4xx left the form silent with no
    // message to the user and an unhandled promise rejection in the console (P1-005).
    try {
      if (!holidayForm.name || !holidayForm.date) {
        setFeedback({ message: "Holiday name and date are required.", type: "error" });
        return;
      }
      await apiRequest("/holidays", { method: "POST", body: JSON.stringify(holidayForm) });
      await loadAll();
      setFeedback({ message: "Holiday added.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Something went wrong. Please try again.", type: "error" });
    }
  };

  const deleteHoliday = async (id) => {
    // API rejections were unhandled here: a 4xx left the form silent with no
    // message to the user and an unhandled promise rejection in the console (P1-005).
    try {
      await apiRequest(`/holidays/${id}`, { method: "DELETE" });
      await loadAll();
      setFeedback({ message: "Holiday deleted.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Something went wrong. Please try again.", type: "error" });
    }
  };

  const assignShift = async () => {
    // API rejections were unhandled here: a 4xx left the form silent with no
    // message to the user and an unhandled promise rejection in the console (P1-005).
    try {
      if (!shiftForm.employeeId || !shiftForm.shiftDate || !shiftForm.startTime || !shiftForm.endTime) {
        setFeedback({ message: "Shift form is incomplete.", type: "error" });
        return;
      }
      await apiRequest("/shifts", { method: "POST", body: JSON.stringify(shiftForm) });
      await loadAll();
      setFeedback({ message: "Shift assigned.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Something went wrong. Please try again.", type: "error" });
    }
  };

  const createManualEmployee = async () => {
    if (!manualForm.fullName || !manualForm.email || !manualForm.employeeCode || !manualForm.joinDate) {
      setFeedback({ message: "Name, email, employee code, and join date are required.", type: "error" });
      return;
    }
    if (manualUseCustomPassword && manualForm.password.trim() && manualForm.password.trim().length < 12) {
      setFeedback({ message: "Custom passwords must be at least 12 characters with letters and numbers.", type: "error" });
      return;
    }
    setCredentialNote("");
    try {
      const staffingMeta = buildStaffingMeta(workforceCategoryManual, manualForm.employmentType, staffingForm);
      const body = {
        fullName: manualForm.fullName.trim(),
        email: manualForm.email.trim().toLowerCase(),
        employeeCode: manualForm.employeeCode.trim(),
        joinDate: manualForm.joinDate,
        designation: manualForm.designation.trim(),
        department: manualForm.department.trim(),
        salary: Number(manualForm.salary) || 0,
        employmentType: manualForm.employmentType,
        ...(staffingMeta ? { staffingMeta } : {}),
        ...(manualUseCustomPassword && manualForm.password.trim() ? { password: manualForm.password.trim() } : {})
      };
      const res = await apiRequest("/employees", { method: "POST", body: JSON.stringify(body) });
      await loadAll();
      setFeedback({ message: "Employee record created with Employee-role login.", type: "success" });
      if (res.initialPassword) {
        setCredentialNote(
          `Generated password for the new employee (copy now; it cannot be shown again): ${res.initialPassword}`
        );
      }
      setManualForm({
        fullName: "",
        email: "",
        employeeCode: "",
        joinDate: "",
        designation: "",
        department: "",
        salary: "",
        employmentType: workforceCategoryManual === "client" ? "C2H" : "Permanent",
        password: ""
      });
      setManualUseCustomPassword(false);
    } catch (e) {
      setFeedback({ message: e.message || "Could not create employee", type: "error" });
    }
  };

  // Accept a spreadsheet paste (CSV/TSV with a header row) OR a JSON array, so HR
  // can onboard a whole team from Excel without hand-writing JSON.
  const parseBulkInput = (raw) => {
    const text = String(raw || "").trim();
    if (!text) return [];
    if (text[0] === "[" || text[0] === "{") {
      const parsed = JSON.parse(text);
      return Array.isArray(parsed) ? parsed : [parsed];
    }
    const rows = text.split(/\r?\n/).filter((l) => l.trim());
    if (rows.length < 2) return [];
    const delim = rows[0].includes("\t") ? "\t" : ",";
    const headers = rows[0].split(delim).map((h) => h.trim());
    return rows.slice(1).map((line) => {
      const cells = line.split(delim);
      const row = {};
      headers.forEach((h, i) => {
        const v = (cells[i] == null ? "" : cells[i]).trim();
        if (v === "") return;
        row[h] = h === "salary" ? Number(v) || 0 : v;
      });
      return row;
    });
  };

  const runBulkEmployees = async () => {
    let parsed;
    try {
      parsed = parseBulkInput(bulkRaw);
    } catch (e) {
      setFeedback({ message: "Could not parse the list. Paste CSV with a header row, or a JSON array.", type: "error" });
      return;
    }
    if (!Array.isArray(parsed) || !parsed.length) {
      setFeedback({ message: "Add at least one employee row (CSV with headers, or a JSON array).", type: "error" });
      return;
    }
    try {
      const res = await apiRequest("/employees/bulk", { method: "POST", body: JSON.stringify({ employees: parsed }) });
      await loadAll();
      setFeedback({
        message: `Bulk import finished. Created: ${res.created}, skipped: ${res.skipped}.`,
        type: res.skipped ? "info" : "success"
      });
    } catch (e) {
      setFeedback({ message: e.message || "Bulk import failed.", type: "error" });
    }
  };

  const hireCandidate = async () => {
    if (!hireForm.candidateId || !hireForm.employeeCode || !hireForm.joinDate) {
      setFeedback({ message: "Choose a candidate, employee code, and join date.", type: "error" });
      return;
    }
    if (hireUseCustomPassword && hireForm.password.trim() && hireForm.password.trim().length < 12) {
      setFeedback({ message: "Custom passwords must be at least 12 characters with letters and numbers.", type: "error" });
      return;
    }
    setCredentialNote("");
    try {
      const staffingMeta = buildStaffingMeta(workforceCategoryConvert, hireForm.employmentType, staffingFormConvert);
      const body = {
        candidateId: hireForm.candidateId.trim(),
        employeeCode: hireForm.employeeCode.trim(),
        joinDate: hireForm.joinDate,
        designation: hireForm.designation.trim(),
        department: hireForm.department.trim(),
        salary: Number(hireForm.salary) || 0,
        employmentType: hireForm.employmentType,
        ...(staffingMeta ? { staffingMeta } : {}),
        ...(hireForm.email.trim() ? { email: hireForm.email.trim().toLowerCase() } : {}),
        ...(hireUseCustomPassword && hireForm.password.trim() ? { password: hireForm.password.trim() } : {})
      };
      const res = await apiRequest("/employees/convert", { method: "POST", body: JSON.stringify(body) });
      await loadAll();
      setFeedback({ message: "Candidate converted to employee — onboarding complete.", type: "success" });
      if (res.initialPassword) {
        setCredentialNote(
          `Generated password for the new employee (copy now; it cannot be shown again): ${res.initialPassword}`
        );
      }
      setHireForm({
        candidateId: "",
        employeeCode: "",
        joinDate: "",
        designation: "",
        department: "",
        salary: "",
        employmentType: workforceCategoryConvert === "client" ? "C2H" : "Permanent",
        email: "",
        password: ""
      });
      setHireUseCustomPassword(false);
    } catch (e) {
      setFeedback({ message: e.message || "Conversion failed", type: "error" });
    }
  };

  const setPolicyField = (group, key, value) =>
    setPolicyForm((prev) => ({ ...prev, [group]: { ...prev[group], [key]: Number(value) || 0 } }));

  const savePolicy = async () => {
    try {
      await apiRequest("/policies", { method: "PUT", body: JSON.stringify(policyForm) });
      await loadAll();
      setFeedback({ message: "Policy saved.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Could not save policy.", type: "error" });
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

  const showStaffingManual = workforceCategoryManual === "client" || manualForm.employmentType === "C2H";
  const showStaffingConvert = workforceCategoryConvert === "client" || hireForm.employmentType === "C2H";

  return (
    <DashboardShell
      title="HR dashboard"
      description="Manage daily HR operations, approvals, people records, and the hiring-to-employee handoff."
      primaryAction={{ label: "Employee onboarding", href: "#employee-onboarding" }}
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard/hr" },
        { label: "HR" }
      ]}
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
              ["Employee onboarding", "#employee-onboarding"],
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
                "Recruitment offer accepted → convert candidate to employee",
                "Employee profile → attendance, leave, payroll",
                "Reimbursements → approval and records",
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

        <div id="employee-onboarding" className="min-w-0">
          <SectionBlock title="Employee onboarding & workforce type">
            <p className="mb-4 text-sm text-slate-600">
              Add people who already work for your organization, import a list, or convert a hired candidate after the offer is accepted. Internal employees are on your payroll;
              client-deployed / C2H captures staffing fields for client billing (stored on the employee record).
            </p>
            <div className="grid gap-6 xl:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
                <h3 className="text-sm font-semibold text-slate-900">1. Add existing employee</h3>
                <p className="mt-1 text-xs text-slate-600">For people already on your team who need an employee profile and optional login in DMAG's TalentOS.</p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium ${manualTab === "single" ? "bg-slate-900 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`}
                    onClick={() => setManualTab("single")}
                  >
                    Single
                  </button>
                  <button
                    type="button"
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium ${manualTab === "bulk" ? "bg-slate-900 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`}
                    onClick={() => setManualTab("bulk")}
                  >
                    Bulk import
                  </button>
                </div>

                {manualTab === "single" ? (
                  <div className="mt-4 space-y-3">
                    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                      <p className="text-xs font-semibold text-slate-800">Workforce category</p>
                      <label className="flex items-center gap-2 text-xs text-slate-700">
                        <input
                          type="radio"
                          name="wf-manual"
                          checked={workforceCategoryManual === "internal"}
                          onChange={() => {
                            setWorkforceCategoryManual("internal");
                            setManualForm((f) => ({ ...f, employmentType: "Permanent" }));
                          }}
                        />
                        Internal employee (works for our company)
                      </label>
                      <label className="flex items-center gap-2 text-xs text-slate-700">
                        <input
                          type="radio"
                          name="wf-manual"
                          checked={workforceCategoryManual === "client"}
                          onChange={() => {
                            setWorkforceCategoryManual("client");
                            setManualForm((f) => ({ ...f, employmentType: "C2H" }));
                          }}
                        />
                        Client-deployed / C2H (staffing)
                      </label>
                    </div>
                    <div className="grid gap-2 md:grid-cols-2">
                      <ValidatedInput placeholder="Full legal name" value={manualForm.fullName} error={manualErrors.fullName} onChange={(e) => setManualForm({ ...manualForm, fullName: e.target.value })} />
                      <ValidatedInput placeholder="Work email (login)" value={manualForm.email} error={manualErrors.email} onChange={(e) => setManualForm({ ...manualForm, email: e.target.value })} />
                      <ValidatedInput placeholder="Employee code" value={manualForm.employeeCode} error={manualErrors.employeeCode} onChange={(e) => setManualForm({ ...manualForm, employeeCode: e.target.value })} />
                      <ValidatedInput type="date" aria-label="Join date" value={manualForm.joinDate} error={manualErrors.joinDate} onChange={(e) => setManualForm({ ...manualForm, joinDate: e.target.value })} />
                      <ValidatedInput placeholder="Designation" value={manualForm.designation} onChange={(e) => setManualForm({ ...manualForm, designation: e.target.value })} />
                      <ValidatedInput placeholder="Department" value={manualForm.department} onChange={(e) => setManualForm({ ...manualForm, department: e.target.value })} />
                      <ValidatedInput placeholder="Salary (number)" value={manualForm.salary} onChange={(e) => setManualForm({ ...manualForm, salary: e.target.value })} />
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600">Employment type (required)</label>
                        <select
                          aria-label="Employment type"
                          className="input-field w-full text-sm"
                          value={manualForm.employmentType}
                          onChange={(e) => setManualForm({ ...manualForm, employmentType: e.target.value })}
                        >
                          {EMPLOYMENT_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {showStaffingManual ? (
                      <div className="grid gap-2 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 md:grid-cols-2">
                        <p className="md:col-span-2 text-xs font-semibold text-indigo-900">Client / C2H staffing details</p>
                        <ValidatedInput placeholder="Client company" value={staffingForm.clientCompany} onChange={(e) => setStaffingForm({ ...staffingForm, clientCompany: e.target.value })} />
                        <ValidatedInput placeholder="Vendor company" value={staffingForm.vendorCompany} onChange={(e) => setStaffingForm({ ...staffingForm, vendorCompany: e.target.value })} />
                        <ValidatedInput placeholder="Deployment status" value={staffingForm.deploymentStatus} onChange={(e) => setStaffingForm({ ...staffingForm, deploymentStatus: e.target.value })} />
                        <ValidatedInput placeholder="Working location" value={staffingForm.workLocation} onChange={(e) => setStaffingForm({ ...staffingForm, workLocation: e.target.value })} />
                        <ValidatedInput type="date" placeholder="Contract start" value={staffingForm.contractStart} onChange={(e) => setStaffingForm({ ...staffingForm, contractStart: e.target.value })} />
                        <ValidatedInput type="date" placeholder="Contract end" value={staffingForm.contractEnd} onChange={(e) => setStaffingForm({ ...staffingForm, contractEnd: e.target.value })} />
                        <ValidatedInput placeholder="Billing rate (client)" value={staffingForm.billingRate} onChange={(e) => setStaffingForm({ ...staffingForm, billingRate: e.target.value })} />
                        <ValidatedInput placeholder="Payout / salary to employee" value={staffingForm.payoutSalary} onChange={(e) => setStaffingForm({ ...staffingForm, payoutSalary: e.target.value })} />
                        <ValidatedInput placeholder="Margin / profit note (placeholder)" value={staffingForm.marginNote} onChange={(e) => setStaffingForm({ ...staffingForm, marginNote: e.target.value })} />
                        <ValidatedInput placeholder="Reporting manager / client SPOC" value={staffingForm.reportingContact} onChange={(e) => setStaffingForm({ ...staffingForm, reportingContact: e.target.value })} />
                      </div>
                    ) : null}
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <label className="flex items-center gap-2 text-xs text-slate-700">
                        <input type="checkbox" checked={manualUseCustomPassword} onChange={(e) => setManualUseCustomPassword(e.target.checked)} />
                        Set a custom Employee login password now (12+ chars, letters and numbers). If unchecked, a secure password is generated after you save.
                      </label>
                      {manualUseCustomPassword ? (
                        <ValidatedInput
                          className="mt-2"
                          type="password"
                          placeholder="Password"
                          value={manualForm.password}
                          onChange={(e) => setManualForm({ ...manualForm, password: e.target.value })}
                        />
                      ) : null}
                    </div>
                    <button type="button" disabled={!canManageHr} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white disabled:opacity-40" onClick={createManualEmployee}>
                      Save employee
                    </button>
                  </div>
                ) : (
                  <div className="mt-4 space-y-2">
                    <p className="text-xs text-slate-600">
                      Paste CSV from a spreadsheet (first row = column headers) or a JSON array. Each row needs <code className="rounded bg-white px-1">fullName</code>, <code className="rounded bg-white px-1">email</code>,{" "}
                      <code className="rounded bg-white px-1">employeeCode</code>, <code className="rounded bg-white px-1">joinDate</code>. Optional:{" "}
                      <code className="rounded bg-white px-1">password</code> (otherwise auto-generated), <code className="rounded bg-white px-1">employmentType</code>,{" "}
                      <code className="rounded bg-white px-1">staffingMeta</code>.
                    </p>
                    <textarea className="h-40 w-full rounded-lg border border-slate-200 p-2 font-mono text-xs" value={bulkRaw} onChange={(e) => setBulkRaw(e.target.value)} />
                    <button type="button" disabled={!canManageHr} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white disabled:opacity-40" onClick={runBulkEmployees}>
                      Run bulk import
                    </button>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-900">2. Convert candidate to employee</h3>
                <p className="mt-1 text-xs text-slate-600">
                  Use after an offer is <strong>Accepted</strong> in Recruitment. This keeps the candidate → employee link and creates the Employee login.
                </p>
                {!acceptedOffers.length ? (
                  <p className="mt-3 rounded-lg border border-amber-100 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                    No accepted offers yet. Finalize an offer on the{" "}
                    <Link href="/dashboard/recruiter#offers" className="font-semibold underline">
                      Recruiter dashboard
                    </Link>
                    , then return here.
                  </p>
                ) : null}
                <div className="mt-4 space-y-3">
                  <div className="space-y-2 rounded-xl border border-slate-100 bg-slate-50 p-3">
                    <p className="text-xs font-semibold text-slate-800">Workforce category</p>
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="radio"
                        name="wf-convert"
                        checked={workforceCategoryConvert === "internal"}
                        onChange={() => {
                          setWorkforceCategoryConvert("internal");
                          setHireForm((f) => ({ ...f, employmentType: "Permanent" }));
                        }}
                      />
                      Internal employee
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="radio"
                        name="wf-convert"
                        checked={workforceCategoryConvert === "client"}
                        onChange={() => {
                          setWorkforceCategoryConvert("client");
                          setHireForm((f) => ({ ...f, employmentType: "C2H" }));
                        }}
                      />
                      Client-deployed / C2H
                    </label>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Candidate from accepted offer</label>
                    <select
                      className="input-field w-full text-sm"
                      aria-label="Accepted offer candidate"
                      value={hireForm.candidateId}
                      onChange={(e) => setHireForm({ ...hireForm, candidateId: e.target.value })}
                    >
                      <option value="">Select candidate…</option>
                      {acceptedOffers.map((o) => {
                        const cid = o.candidateId?._id || o.candidateId;
                        const label = o.candidateId?.fullName || cid;
                        return (
                          <option key={o._id} value={cid}>
                            {label}
                          </option>
                        );
                      })}
                    </select>
                    {hireErrors.candidateId && !hireForm.candidateId ? <p className="mt-1 text-xs text-rose-600">Required</p> : null}
                  </div>
                  <div className="grid gap-2 md:grid-cols-2">
                    <ValidatedInput placeholder="Employee code" value={hireForm.employeeCode} error={hireErrors.employeeCode} onChange={(e) => setHireForm({ ...hireForm, employeeCode: e.target.value })} />
                    <ValidatedInput type="date" aria-label="Join date" value={hireForm.joinDate} error={hireErrors.joinDate} onChange={(e) => setHireForm({ ...hireForm, joinDate: e.target.value })} />
                    <ValidatedInput placeholder="Designation" value={hireForm.designation} onChange={(e) => setHireForm({ ...hireForm, designation: e.target.value })} />
                    <ValidatedInput placeholder="Department" value={hireForm.department} onChange={(e) => setHireForm({ ...hireForm, department: e.target.value })} />
                    <ValidatedInput placeholder="Salary (number)" value={hireForm.salary} onChange={(e) => setHireForm({ ...hireForm, salary: e.target.value })} />
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Employment type (required)</label>
                      <select
                        className="input-field w-full text-sm"
                        aria-label="Employment type for new hire"
                        value={hireForm.employmentType}
                        onChange={(e) => setHireForm({ ...hireForm, employmentType: e.target.value })}
                      >
                        {EMPLOYMENT_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {showStaffingConvert ? (
                    <div className="grid gap-2 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 md:grid-cols-2">
                      <p className="md:col-span-2 text-xs font-semibold text-indigo-900">Client / C2H staffing details</p>
                      <ValidatedInput placeholder="Client company" value={staffingFormConvert.clientCompany} onChange={(e) => setStaffingFormConvert({ ...staffingFormConvert, clientCompany: e.target.value })} />
                      <ValidatedInput placeholder="Vendor company" value={staffingFormConvert.vendorCompany} onChange={(e) => setStaffingFormConvert({ ...staffingFormConvert, vendorCompany: e.target.value })} />
                      <ValidatedInput placeholder="Deployment status" value={staffingFormConvert.deploymentStatus} onChange={(e) => setStaffingFormConvert({ ...staffingFormConvert, deploymentStatus: e.target.value })} />
                      <ValidatedInput placeholder="Working location" value={staffingFormConvert.workLocation} onChange={(e) => setStaffingFormConvert({ ...staffingFormConvert, workLocation: e.target.value })} />
                      <ValidatedInput type="date" aria-label="Contract start" value={staffingFormConvert.contractStart} onChange={(e) => setStaffingFormConvert({ ...staffingFormConvert, contractStart: e.target.value })} />
                      <ValidatedInput type="date" aria-label="Contract end" value={staffingFormConvert.contractEnd} onChange={(e) => setStaffingFormConvert({ ...staffingFormConvert, contractEnd: e.target.value })} />
                      <ValidatedInput placeholder="Billing rate (client)" value={staffingFormConvert.billingRate} onChange={(e) => setStaffingFormConvert({ ...staffingFormConvert, billingRate: e.target.value })} />
                      <ValidatedInput placeholder="Payout / salary to employee" value={staffingFormConvert.payoutSalary} onChange={(e) => setStaffingFormConvert({ ...staffingFormConvert, payoutSalary: e.target.value })} />
                      <ValidatedInput placeholder="Margin / profit note (placeholder)" value={staffingFormConvert.marginNote} onChange={(e) => setStaffingFormConvert({ ...staffingFormConvert, marginNote: e.target.value })} />
                      <ValidatedInput placeholder="Reporting manager / client SPOC" value={staffingFormConvert.reportingContact} onChange={(e) => setStaffingFormConvert({ ...staffingFormConvert, reportingContact: e.target.value })} />
                    </div>
                  ) : null}
                  <ValidatedInput placeholder="Login email override (optional)" value={hireForm.email} onChange={(e) => setHireForm({ ...hireForm, email: e.target.value })} />
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <input type="checkbox" checked={hireUseCustomPassword} onChange={(e) => setHireUseCustomPassword(e.target.checked)} />
                      Set a custom Employee login password now (12+ chars, letters and numbers). If unchecked, a secure password is generated when you convert.
                    </label>
                    {hireUseCustomPassword ? (
                      <ValidatedInput
                        className="mt-2"
                        type="password"
                        placeholder="Password"
                        value={hireForm.password}
                        onChange={(e) => setHireForm({ ...hireForm, password: e.target.value })}
                      />
                    ) : null}
                  </div>
                  <button type="button" disabled={!canManageHr} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white disabled:opacity-40" onClick={hireCandidate}>
                    Convert candidate to employee
                  </button>
                </div>
              </div>
            </div>
          </SectionBlock>
        </div>

        <div id="analytics" className="min-w-0">
          <SectionBlock title="HR Analytics">
            <DashboardAnalytics />
          </SectionBlock>
        </div>

        <div id="performance" className="min-w-0">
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
          <div id="employee-directory" className="min-w-0">
            <SectionBlock title="Employee directory">
              <p className="mb-3 text-sm text-slate-600">Use these employee IDs when creating shifts, reimbursements, and payroll-related actions.</p>
              {/* tabIndex/role: a scrollable region must be reachable and
                  scrollable by keyboard alone (WCAG 2.1.1, QA-007). */}
              <div
                tabIndex={0}
                role="region"
                aria-label="Employee directory table"
                className="max-h-72 overflow-auto rounded-2xl border border-slate-200"
              >
                <table className="min-w-full text-left text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Employee ID</th>
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">Person</th>
                      <th className="px-4 py-3">Type</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees.map((row) => (
                      <tr key={row._id} className="border-t border-slate-100">
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">{row._id}</td>
                        <td className="px-4 py-3">{row.employeeCode || "—"}</td>
                        <td className="px-4 py-3">{row.userId?.name || "—"}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">{row.employmentType || "—"}</td>
                      </tr>
                    ))}
                    {!employees.length ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-slate-500">
                          No employees added yet. Use employee onboarding above to add your team.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </SectionBlock>
          </div>

          <div id="attendance" className="min-w-0">
            <SectionBlock title="Mark attendance">
              <div className="mb-3 flex flex-wrap items-end gap-2">
                <div>
                  <label htmlFor="att-date" className="mb-1 block text-xs font-medium text-slate-700">Date</label>
                  <input
                    id="att-date"
                    type="date"
                    className="rounded border p-2 text-xs"
                    value={attendanceDate}
                    onChange={(e) => setAttendanceDate(e.target.value)}
                  />
                </div>
                <button type="button" className="rounded bg-slate-900 px-3 py-2 text-xs font-semibold text-white" onClick={saveBulkAttendance}>
                  Save attendance
                </button>
              </div>
              <div className="max-h-72 space-y-1 overflow-auto">
                {employees.length ? employees.map((emp) => (
                  <div key={emp._id} className="flex items-center justify-between gap-2 rounded border border-slate-100 bg-slate-50/70 px-2 py-1">
                    <span className="min-w-0 truncate text-xs text-slate-800">{emp.userId?.name || emp.employeeCode}</span>
                    <select
                      aria-label={`Attendance status for ${emp.userId?.name || emp.employeeCode}`}
                      className="rounded border p-1 text-[11px]"
                      value={attendanceMarks[emp._id] || ""}
                      onChange={(e) => setAttendanceMarks({ ...attendanceMarks, [emp._id]: e.target.value })}
                    >
                      <option value="">—</option>
                      {ATTENDANCE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                )) : <p className="text-xs text-slate-500">No employees to mark.</p>}
              </div>
            </SectionBlock>

            <div className="mt-6">
              <SectionBlock title="Attendance history">
                <select
                  aria-label="Employee attendance history"
                  className="w-full rounded border p-2 text-xs"
                  value={historyEmpId}
                  onChange={(e) => loadEmployeeAttendance(e.target.value)}
                >
                  <option value="">Choose an employee…</option>
                  {employees.map((emp) => <option key={emp._id} value={emp._id}>{emp.userId?.name || emp.employeeCode}</option>)}
                </select>
                <ul className="mt-3 space-y-1">
                  {historyEmpId && attendanceHistory.length ? attendanceHistory.map((row) => (
                    <li key={row._id} className="flex justify-between rounded border border-slate-100 bg-slate-50/70 px-2 py-1 text-xs text-slate-700">
                      <span>{row.date ? new Date(row.date).toLocaleDateString() : "—"}</span>
                      <span className="font-medium">{row.status || "—"}</span>
                    </li>
                  )) : (
                    <li className="text-xs text-slate-500">{historyEmpId ? "No records for this employee." : "Select an employee to view their attendance."}</li>
                  )}
                </ul>
              </SectionBlock>
            </div>
          </div>
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          <div id="leaves" className="min-w-0">
            <SectionBlock title="Leave approvals">
              {pendingLeaves.length ? (
                <div className="space-y-3">
                  {pendingLeaves.slice(0, 5).map((item) => (
                    <div key={item._id} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900">{item.employeeId?.userId?.name || item.employeeId || "Leave request"}</p>
                          <p className="mt-1 text-xs text-slate-600">
                            {item.leaveType || "Leave"} · {item.status}
                            {item.fromDate ? ` · ${new Date(item.fromDate).toLocaleDateString()} → ${new Date(item.toDate).toLocaleDateString()}` : ""}
                            {item.days != null ? ` · ${item.days} day(s)` : ""}
                          </p>
                          {item.reason ? <p className="mt-1 text-xs text-slate-600">“{item.reason}”</p> : null}
                        </div>
                        {canManageHr ? (
                          <div className="flex shrink-0 gap-2">
                            <button
                              type="button"
                              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                              onClick={() => updateLeaveStatus(item._id, "Approved")}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700"
                              onClick={() => updateLeaveStatus(item._id, "Rejected")}
                            >
                              Reject
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">No leave requests found.</p>
              )}
            </SectionBlock>
          </div>

          <div id="payroll" className="min-w-0">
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
            {credentialNote ? (
              <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">{credentialNote}</p>
            ) : null}
          </div>

          <SectionBlock title="Reimbursements" rightSlot={<span id="reimbursements" className="text-xs text-slate-500">Approval queue</span>}>
            <ActionListSection
              formSlot={
                <div className="grid gap-2 md:grid-cols-2">
                  <EmployeeSelect ariaLabel="Reimbursement employee" employees={employees} value={reimbursementForm.employeeId} error={reimbursementErrors.employeeId} onChange={(e) => setReimbursementForm({ ...reimbursementForm, employeeId: e.target.value })} />
                  <ValidatedInput placeholder="Title" value={reimbursementForm.title} error={reimbursementErrors.title} onChange={(e) => setReimbursementForm({ ...reimbursementForm, title: e.target.value })} />
                  <ValidatedInput placeholder="Amount" value={reimbursementForm.amount} error={reimbursementErrors.amount} onChange={(e) => setReimbursementForm({ ...reimbursementForm, amount: e.target.value })} />
                  <ValidatedInput type="date" aria-label="Expense date" value={reimbursementForm.expenseDate} error={reimbursementErrors.expenseDate} onChange={(e) => setReimbursementForm({ ...reimbursementForm, expenseDate: e.target.value })} />
                  <ValidatedInput placeholder="Receipt URL" value={reimbursementForm.receiptUrl} onChange={(e) => setReimbursementForm({ ...reimbursementForm, receiptUrl: e.target.value })} />
                  <button disabled={!canManageHr} className="rounded bg-slate-900 p-2 text-xs text-white md:col-span-2 disabled:opacity-40" onClick={createReimbursement}>
                    Create Reimbursement
                  </button>
                </div>
              }
              searchValue={reimSearch}
              onSearchChange={(e) => {
                setReimPage(1);
                setReimSearch(e.target.value);
              }}
              searchPlaceholder="Search reimbursements…"
              items={pagedReim}
              page={reimPage}
              pageSize={pageSize}
              onPrev={() => setReimPage((p) => Math.max(1, p - 1))}
              onNext={() => setReimPage((p) => p + 1)}
              renderItem={(item) => (
                <div key={item._id} className="flex items-center justify-between rounded border p-2 text-xs">
                  <span>
                    {item.title} - {item.status}
                  </span>
                  <div className="space-x-2">
                    <button disabled={!canManageHr} className="rounded bg-emerald-700 px-2 py-1 text-white disabled:opacity-40" onClick={() => updateReimbursementStatus(item._id, "Approved")}>
                      Approve
                    </button>
                    <button disabled={!canManageHr} className="rounded bg-rose-700 px-2 py-1 text-white disabled:opacity-40" onClick={() => updateReimbursementStatus(item._id, "Rejected")}>
                      Reject
                    </button>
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
                  <ValidatedInput type="date" aria-label="Holiday date" value={holidayForm.date} error={holidayErrors.date} onChange={(e) => setHolidayForm({ ...holidayForm, date: e.target.value })} />
                  <ValidatedInput placeholder="Type" value={holidayForm.type} onChange={(e) => setHolidayForm({ ...holidayForm, type: e.target.value })} />
                  <ValidatedInput placeholder="Description" value={holidayForm.description} onChange={(e) => setHolidayForm({ ...holidayForm, description: e.target.value })} />
                  <button disabled={!canManageHr} className="rounded bg-slate-900 p-2 text-xs text-white md:col-span-2 disabled:opacity-40" onClick={createHoliday}>
                    Add Holiday
                  </button>
                </div>
              }
              searchValue={holidaySearch}
              onSearchChange={(e) => {
                setHolidayPage(1);
                setHolidaySearch(e.target.value);
              }}
              searchPlaceholder="Search holidays…"
              items={pagedHoliday}
              page={holidayPage}
              pageSize={pageSize}
              onPrev={() => setHolidayPage((p) => Math.max(1, p - 1))}
              onNext={() => setHolidayPage((p) => p + 1)}
              renderItem={(item) => (
                <div key={item._id} className="flex items-center justify-between rounded border p-2 text-xs">
                  <span>{item.name}</span>
                  <button disabled={!canManageHr} className="rounded bg-rose-700 px-2 py-1 text-white disabled:opacity-40" onClick={() => deleteHoliday(item._id)}>
                    Delete
                  </button>
                </div>
              )}
              emptyMessage="No holidays scheduled yet."
            />
          </SectionBlock>

          <SectionBlock title="Shift Scheduling" rightSlot={<span id="shifts" className="text-xs text-slate-500">Date-based planning</span>}>
            <div className="grid gap-2 md:grid-cols-2">
              <EmployeeSelect ariaLabel="Shift employee" employees={employees} value={shiftForm.employeeId} error={shiftErrors.employeeId} onChange={(e) => setShiftForm({ ...shiftForm, employeeId: e.target.value })} />
              <ValidatedInput type="date" aria-label="Shift date" value={shiftForm.shiftDate} error={shiftErrors.shiftDate} onChange={(e) => setShiftForm({ ...shiftForm, shiftDate: e.target.value })} />
              <ValidatedInput type="time" aria-label="Shift start time" value={shiftForm.startTime} error={shiftErrors.startTime} onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })} />
              <ValidatedInput type="time" aria-label="Shift end time" value={shiftForm.endTime} error={shiftErrors.endTime} onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })} />
              <button disabled={!canManageHr} className="rounded bg-slate-900 p-2 text-xs text-white md:col-span-2 disabled:opacity-40" onClick={assignShift}>
                Assign Shift
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-600">Assigned shifts: {shifts.length}</p>
          </SectionBlock>

          <SectionBlock title="HR Policy Configuration" rightSlot={<span className="text-xs text-slate-500">Workspace rules</span>}>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">Leave (days / year)</p>
                <label className="block text-[11px] text-slate-500">Annual
                  <input type="number" min="0" disabled={!canManageHr} className="mt-1 w-full rounded border border-slate-300 p-2 text-xs disabled:opacity-60" value={policyForm.leavePolicy.annual} onChange={(e) => setPolicyField("leavePolicy", "annual", e.target.value)} />
                </label>
                <label className="block text-[11px] text-slate-500">Sick
                  <input type="number" min="0" disabled={!canManageHr} className="mt-1 w-full rounded border border-slate-300 p-2 text-xs disabled:opacity-60" value={policyForm.leavePolicy.sick} onChange={(e) => setPolicyField("leavePolicy", "sick", e.target.value)} />
                </label>
                <label className="block text-[11px] text-slate-500">Casual
                  <input type="number" min="0" disabled={!canManageHr} className="mt-1 w-full rounded border border-slate-300 p-2 text-xs disabled:opacity-60" value={policyForm.leavePolicy.casual} onChange={(e) => setPolicyField("leavePolicy", "casual", e.target.value)} />
                </label>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">Attendance</p>
                <label className="block text-[11px] text-slate-500">Check-in grace (min)
                  <input type="number" min="0" disabled={!canManageHr} className="mt-1 w-full rounded border border-slate-300 p-2 text-xs disabled:opacity-60" value={policyForm.attendancePolicy.checkInGraceMinutes} onChange={(e) => setPolicyField("attendancePolicy", "checkInGraceMinutes", e.target.value)} />
                </label>
                <label className="block text-[11px] text-slate-500">Min work hours
                  <input type="number" min="0" disabled={!canManageHr} className="mt-1 w-full rounded border border-slate-300 p-2 text-xs disabled:opacity-60" value={policyForm.attendancePolicy.minWorkHours} onChange={(e) => setPolicyField("attendancePolicy", "minWorkHours", e.target.value)} />
                </label>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">Reimbursement (₹)</p>
                <label className="block text-[11px] text-slate-500">Monthly limit
                  <input type="number" min="0" disabled={!canManageHr} className="mt-1 w-full rounded border border-slate-300 p-2 text-xs disabled:opacity-60" value={policyForm.reimbursementPolicy.monthlyLimit} onChange={(e) => setPolicyField("reimbursementPolicy", "monthlyLimit", e.target.value)} />
                </label>
                <label className="block text-[11px] text-slate-500">Receipt required above
                  <input type="number" min="0" disabled={!canManageHr} className="mt-1 w-full rounded border border-slate-300 p-2 text-xs disabled:opacity-60" value={policyForm.reimbursementPolicy.requiresReceiptAbove} onChange={(e) => setPolicyField("reimbursementPolicy", "requiresReceiptAbove", e.target.value)} />
                </label>
              </div>
            </div>
            <div className="mt-2 flex gap-2">
              <button disabled={!canManageHr} className="rounded bg-slate-900 px-3 py-1 text-xs text-white disabled:opacity-40" onClick={savePolicy}>
                Save Policy
              </button>
              <button className="rounded border px-3 py-1 text-xs" onClick={() => setPolicyForm((prev) => ({ leavePolicy: { ...prev.leavePolicy, ...(policy?.leavePolicy || {}) }, attendancePolicy: { ...prev.attendancePolicy, ...(policy?.attendancePolicy || {}) }, reimbursementPolicy: { ...prev.reimbursementPolicy, ...(policy?.reimbursementPolicy || {}) } }))}>
                Reset
              </button>
            </div>
          </SectionBlock>
        </div>
      </div>
    </DashboardShell>
  );
}
