"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import DashboardShell from "@/components/DashboardShell";
import SectionBlock from "@/components/SectionBlock";
import { getUser } from "@/lib/auth";
import { apiRequest } from "@/lib/api";
import { asApiList } from "@/lib/apiList";
import InfoCard from "@/components/InfoCard";
import FeedbackBanner from "@/components/FeedbackBanner";

export default function EmployeeDashboard() {
  const [employee, setEmployee] = useState(null);
  const [shifts, setShifts] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [reimbursements, setReimbursements] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [payroll, setPayroll] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [okrs, setOkrs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setLoadError("");

      const user = getUser();
      if (!user) {
        setLoading(false);
        return;
      }

      try {
        const response = await apiRequest("/employees");
        const records = response?.data || [];
        const self = records.find((item) => item.userId?._id === user.id);
        if (cancelled) return;

        setEmployee(self || null);
        if (!self) {
          setShifts([]);
          setLeaves([]);
          setReimbursements([]);
          setAttendance([]);
          setPayroll([]);
          setHolidays([]);
          setOkrs([]);
          setLoading(false);
          return;
        }

        const [allShifts, allLeaves, allReim, allAttendance, allPayroll, allHolidays, allOkrs] = await Promise.all([
          apiRequest("/shifts"),
          apiRequest("/leaves"),
          apiRequest("/reimbursements"),
          apiRequest("/attendance").catch(() => ({ data: [] })),
          apiRequest("/payroll").catch(() => ({ data: [] })),
          apiRequest("/holidays").catch(() => ({ data: [] })),
          apiRequest("/performance/okrs").catch(() => ({ data: [] }))
        ]);

        if (cancelled) return;
        setShifts(asApiList(allShifts).filter((item) => String(item.employeeId) === String(self._id)));
        setLeaves((allLeaves?.data || []).filter((item) => item.employeeId === self._id));
        setReimbursements(asApiList(allReim).filter((item) => String(item.employeeId) === String(self._id)));
        setAttendance((allAttendance?.data || []).filter((item) => String(item.employeeId) === String(self._id)));
        setPayroll((allPayroll?.data || []).filter((item) => String(item.employeeId) === String(self._id)));
        setHolidays(asApiList(allHolidays));
        setOkrs(asApiList(allOkrs).filter((item) => String(item.employeeId) === String(self._id)));
      } catch (e) {
        if (cancelled) return;
        setLoadError(e?.message || "Unable to load employee dashboard.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, []);

  const pendingLeaves = leaves.filter((item) => item.status === "Pending");
  const pendingReimbursements = reimbursements.filter((item) => item.status === "Pending");
  const todayAttendance = attendance.find((item) => item.date && new Date(item.date).toDateString() === new Date().toDateString());
  const upcomingHoliday = holidays
    .filter((item) => item.date && new Date(item.date) >= new Date(new Date().toDateString()))
    .sort((a, b) => new Date(a.date) - new Date(b.date))[0];
  const latestPayslip = [...payroll].sort((a, b) => new Date(b.createdAt || b.updatedAt || 0) - new Date(a.createdAt || a.updatedAt || 0))[0];

  return (
    <DashboardShell
      title="Employee dashboard"
      description="Your self-service workspace for attendance, leave, reimbursement, payslips, and performance visibility."
      primaryAction={{ label: "Apply Leave", href: "#leaves" }}
      breadcrumbs={[{ label: "Dashboard" }, { label: "Employee" }]}
      allowedRoles={["Employee"]}
    >
      <div className="space-y-6">
        {loading ? <p className="text-sm text-slate-600">Loading your dashboard…</p> : null}
        {loadError ? <FeedbackBanner message={loadError} type="error" /> : null}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <InfoCard title="Attendance today" value={todayAttendance?.status || "Not marked"} subtitle="Today's status" />
          <InfoCard title="Leave balance" value={leaves.length} subtitle="Total leave records" />
          <InfoCard title="Pending leave requests" value={pendingLeaves.length} subtitle="Awaiting approval" />
          <InfoCard title="Pending reimbursements" value={pendingReimbursements.length} subtitle="Claims in progress" />
          <InfoCard title="Latest payslip" value={latestPayslip?.month || "Not available"} subtitle={latestPayslip?.status || "No payroll yet"} />
          <InfoCard title="Next holiday" value={upcomingHoliday?.name || "Not available"} subtitle={upcomingHoliday?.date ? new Date(upcomingHoliday.date).toLocaleDateString() : "No upcoming holiday"} />
        </div>

        <SectionBlock title="Quick actions">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Apply Leave", "#leaves"],
              ["Submit Reimbursement", "#reimbursements"],
              ["View Payslip", "#payslips"],
              ["View Attendance", "#attendance"]
            ].map(([label, href]) => (
              <Link key={label} href={href} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-sm font-medium text-slate-800 transition hover:bg-white">
                {label}
              </Link>
            ))}
          </div>
        </SectionBlock>

        <div className="grid gap-6 xl:grid-cols-2">
          <div id="profile">
            <SectionBlock title="My profile">
              <p className="text-sm text-slate-600">{employee ? `Employee Code: ${employee.employeeCode}` : "Profile loading..."}</p>
              <p className="mt-2 text-sm text-slate-600">Department: {employee?.department || "Not available"}</p>
              <p className="mt-2 text-sm text-slate-600">Designation: {employee?.designation || "Not available"}</p>
            </SectionBlock>
          </div>

          <div id="attendance">
            <SectionBlock title="My attendance">
              {attendance.length ? (
                <div className="space-y-3">
                  {attendance.slice(0, 5).map((row) => (
                    <div key={row._id} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-sm font-medium text-slate-900">{row.status || "Marked"}</p>
                      <p className="mt-1 text-xs text-slate-500">{row.date ? new Date(row.date).toLocaleDateString() : "Date unavailable"}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">No attendance records found.</p>
              )}
            </SectionBlock>
          </div>
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          <div id="leaves">
            <SectionBlock title="My leaves">
              {leaves.length ? (
                <div className="space-y-3">
                  {leaves.slice(0, 5).map((item) => (
                    <div key={item._id} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-sm font-medium text-slate-900">{item.leaveType || "Leave request"}</p>
                      <p className="mt-1 text-xs text-slate-500">{item.status || "Pending"}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">No leave requests found.</p>
              )}
            </SectionBlock>
          </div>

          <div id="reimbursements">
            <SectionBlock title="My reimbursements">
              {reimbursements.length ? (
                <div className="space-y-3">
                  {reimbursements.slice(0, 5).map((item) => (
                    <div key={item._id} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-sm font-medium text-slate-900">{item.title || "Claim"}</p>
                      <p className="mt-1 text-xs text-slate-500">{item.status || "Pending"} · {item.amount || 0}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">No reimbursement claims found.</p>
              )}
            </SectionBlock>
          </div>
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          <div id="payslips">
            <SectionBlock title="My payslips">
              {payroll.length ? (
                <div className="space-y-3">
                  {payroll.slice(0, 5).map((item) => (
                    <div key={item._id} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-sm font-medium text-slate-900">{item.month || "Payroll cycle"}</p>
                      <p className="mt-1 text-xs text-slate-500">{item.status || "Processed"}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">
                  No payroll runs yet. Payslips will appear here once payroll is generated.
                </p>
              )}
            </SectionBlock>
          </div>

          <div id="performance">
            <SectionBlock title="My performance">
              {okrs.length ? (
                <div className="space-y-3">
                  {okrs.slice(0, 5).map((item) => (
                    <div key={item._id} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-sm font-medium text-slate-900">{item.title}</p>
                      <p className="mt-1 text-xs text-slate-500">{item.quarter || "Current cycle"}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">No performance updates available yet.</p>
              )}
            </SectionBlock>
          </div>
        </div>

        <div id="holidays">
          <SectionBlock title="Holidays">
            {holidays.length ? (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {holidays.slice(0, 6).map((item) => (
                  <div key={item._id} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                    <p className="text-sm font-medium text-slate-900">{item.name}</p>
                    <p className="mt-1 text-xs text-slate-500">{item.date ? new Date(item.date).toLocaleDateString() : "Date unavailable"}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">No holidays published yet.</p>
            )}
          </SectionBlock>
        </div>
      </div>
    </DashboardShell>
  );
}
