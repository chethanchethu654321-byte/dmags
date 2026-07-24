"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import DashboardShell from "@/components/DashboardShell";
import DashboardAnalytics from "@/components/DashboardAnalytics";
import SectionBlock from "@/components/SectionBlock";
import FeedbackBanner from "@/components/FeedbackBanner";
import InfoCard from "@/components/InfoCard";
import { apiRequest } from "@/lib/api";
import { asApiList } from "@/lib/apiList";
import { getCompany } from "@/lib/auth";

function startOfToday() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function formatDate(value) {
  if (!value) return "Not available";
  return new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function StatGrid({ items }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((item) => (
        <InfoCard key={item.title} title={item.title} value={item.value} subtitle={item.subtitle} />
      ))}
    </div>
  );
}

function QuickActions({ actions }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {actions.map((action) => (
        <Link key={action.label} href={action.href} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow-md">
          <p className="text-sm font-semibold text-slate-900">{action.label}</p>
          <p className="mt-1 text-sm text-slate-600">{action.description}</p>
        </Link>
      ))}
    </div>
  );
}

function EmptyState({ message }) {
  return <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">{message}</p>;
}

export default function AdminDashboard() {
  const [data, setData] = useState({
    loading: true,
    error: "",
    employees: [],
    jobs: [],
    pipeline: [],
    leaves: [],
    reimbursements: [],
    payroll: [],
    interviews: [],
    cycles: [],
    okrs: [],
    ratings: [],
    billing: null
  });
  const [feedback, setFeedback] = useState({ message: "", type: "info" });
  // Performance was read-only: cycles, OKRs and ratings could be listed but
  // none could be created in the product (all three POSTs were API-only).
  const [selectedCycleId, setSelectedCycleId] = useState("");
  const [cycleForm, setCycleForm] = useState({ name: "", startDate: "", endDate: "" });
  const [ratingForm, setRatingForm] = useState({ employeeId: "", score: "", feedback: "" });
  const [okrForm, setOkrForm] = useState({ employeeId: "", title: "", quarter: "" });

  const reload = useCallback(async (cycleIdForRatings) => {
    try {
      const [
        employees, jobs, pipeline, leaves, reimbursements, payroll, interviews, cycles, okrs, billing, pendingLeaveRes, pendingReimbRes
      ] = await Promise.all([
        apiRequest("/employees").catch(() => ({ data: [] })),
        apiRequest("/jobs").catch(() => ({ data: [] })),
        apiRequest("/pipeline").catch(() => []),
        apiRequest("/leaves").catch(() => ({ data: [] })),
        apiRequest("/reimbursements").catch(() => ({ data: [] })),
        apiRequest("/payroll/statutory/payslips").catch(() => ({ data: [] })),
        apiRequest("/interviews").catch(() => ({ data: [] })),
        apiRequest("/performance/cycles").catch(() => ({ data: [] })),
        apiRequest("/performance/okrs").catch(() => ({ data: [] })),
        apiRequest("/billing/state").catch(() => null),
        apiRequest("/leaves?status=Pending&limit=1").catch(() => ({ total: 0 })),
        apiRequest("/reimbursements?status=Pending&limit=1").catch(() => ({ total: 0 }))
      ]);

      const cycleRows = asApiList(cycles);
      const ratingCycleId = cycleIdForRatings || cycleRows[0]?._id;
      const ratings = ratingCycleId ? await apiRequest(`/performance/ratings/${ratingCycleId}`).catch(() => ({ data: [] })) : { data: [] };

      setSelectedCycleId(ratingCycleId || "");
      setData({
        loading: false,
        error: "",
        employees: employees?.data || [],
        employeeTotal: employees?.total ?? (employees?.data?.length || 0),
        jobTotal: jobs?.total ?? (jobs?.data?.length || 0),
        pendingLeaveCount: pendingLeaveRes?.total ?? 0,
        pendingReimbCount: pendingReimbRes?.total ?? 0,
        jobs: jobs?.data || [],
        pipeline: Array.isArray(pipeline) ? pipeline : [],
        leaves: leaves?.data || [],
        reimbursements: asApiList(reimbursements),
        payroll: payroll?.data || [],
        interviews: asApiList(interviews),
        cycles: cycleRows,
        okrs: asApiList(okrs),
        ratings: asApiList(ratings),
        billing
      });
    } catch (error) {
      setData((current) => ({ ...current, loading: false, error: error.message || "Unable to load dashboard." }));
    }
  }, []);

  const createCycle = async () => {
    if (!cycleForm.name.trim() || !cycleForm.startDate || !cycleForm.endDate) {
      setFeedback({ message: "Cycle name, start and end dates are required.", type: "error" });
      return;
    }
    try {
      await apiRequest("/performance/cycles", {
        method: "POST",
        body: JSON.stringify({ name: cycleForm.name.trim(), startDate: cycleForm.startDate, endDate: cycleForm.endDate, status: "Active" })
      });
      setCycleForm({ name: "", startDate: "", endDate: "" });
      await reload();
      setFeedback({ message: "Appraisal cycle created (Active).", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Could not create the appraisal cycle.", type: "error" });
    }
  };

  const submitRating = async () => {
    if (!selectedCycleId || !ratingForm.employeeId || ratingForm.score === "") {
      setFeedback({ message: "Pick a cycle, an employee and a score.", type: "error" });
      return;
    }
    try {
      await apiRequest("/performance/ratings", {
        method: "POST",
        body: JSON.stringify({
          cycleId: selectedCycleId,
          employeeId: ratingForm.employeeId,
          score: Number(ratingForm.score),
          ...(ratingForm.feedback.trim() ? { feedback: ratingForm.feedback.trim() } : {})
        })
      });
      setRatingForm({ employeeId: "", score: "", feedback: "" });
      await reload(selectedCycleId);
      setFeedback({ message: "Rating submitted.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Could not submit the rating.", type: "error" });
    }
  };

  const createOkr = async () => {
    if (!okrForm.employeeId || !okrForm.title.trim() || !okrForm.quarter.trim()) {
      setFeedback({ message: "Pick an employee, a title and a quarter.", type: "error" });
      return;
    }
    try {
      await apiRequest("/performance/okrs", {
        method: "POST",
        body: JSON.stringify({ employeeId: okrForm.employeeId, title: okrForm.title.trim(), quarter: okrForm.quarter.trim() })
      });
      setOkrForm({ employeeId: "", title: "", quarter: "" });
      await reload(selectedCycleId);
      setFeedback({ message: "OKR created.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Could not create the OKR.", type: "error" });
    }
  };

  useEffect(() => {
    let active = true;
    reload().finally(() => {
      if (!active) return;
    });
    return () => {
      active = false;
    };
  }, [reload]);

  const company = getCompany();
  const pipelineTotal = useMemo(
    () => data.pipeline.reduce((sum, column) => sum + (typeof column.totalCount === "number" ? column.totalCount : column.items?.length || 0), 0),
    [data.pipeline]
  );
  const pendingLeaves = data.leaves.filter((item) => item.status === "Pending");
  const pendingReimbursements = data.reimbursements.filter((item) => item.status === "Pending");
  const todayStart = startOfToday();
  const interviewsToday = data.interviews.filter((item) => item.scheduledAt && new Date(item.scheduledAt) >= todayStart);
  const currentMonth = new Date().toISOString().slice(0, 7);
  const payrollThisMonth = data.payroll.filter((item) => String(item.month || "").startsWith(currentMonth));
  const subscriptionStatus = data.billing?.company?.subscriptionStatus || company?.subscriptionStatus || "Unknown";
  const planSlug = data.billing?.company?.planSlug || company?.planSlug || "Trial";

  const kpis = [
    { title: "Total employees", value: data.loading ? "…" : data.employeeTotal ?? 0, subtitle: "Active people records" },
    { title: "Active jobs", value: data.loading ? "…" : data.jobTotal ?? 0, subtitle: "Open hiring requirements" },
    { title: "Candidates in pipeline", value: data.loading ? "…" : pipelineTotal, subtitle: "Across all stages" },
    { title: "Pending leaves", value: data.loading ? "…" : data.pendingLeaveCount ?? 0, subtitle: "Needs approval review" },
    { title: "Pending reimbursements", value: data.loading ? "…" : data.pendingReimbCount ?? 0, subtitle: "Awaiting finance action" },
    { title: "Payroll this month", value: data.loading ? "…" : payrollThisMonth.length ? "Generated" : "Pending", subtitle: currentMonth },
    { title: "Subscription", value: data.loading ? "…" : subscriptionStatus, subtitle: `Plan: ${planSlug}` },
    { title: "Performance cycles", value: data.loading ? "…" : data.cycles.length, subtitle: `${data.okrs.length} OKRs, ${data.ratings.length} ratings` }
  ];

  const attentionItems = [
    { label: "Pending leave approvals", value: pendingLeaves.length, href: "/dashboard/hr#leaves" },
    { label: "Pending reimbursement approvals", value: pendingReimbursements.length, href: "/dashboard/hr#reimbursements" },
    { label: "Payroll not generated", value: payrollThisMonth.length ? 0 : 1, href: "#payroll" },
    { label: "Interviews scheduled today", value: interviewsToday.length, href: "/dashboard/recruiter#interviews" },
    { label: "Subscription health", value: subscriptionStatus, href: "/dashboard/billing" }
  ];

  const recentActivity = [
    ...data.interviews.slice(0, 3).map((item) => ({
      title: item.candidateId?.fullName || "Interview scheduled",
      detail: `${item.status || "Scheduled"} · ${formatDate(item.scheduledAt)}`
    })),
    ...data.payroll.slice(0, 2).map((item) => ({
      title: item.employeeId?.userId?.name || item.employeeId || "Payroll record",
      detail: `${item.month || "Current cycle"} · ${item.status || "Processed"}`
    }))
  ].slice(0, 5);

  return (
    <DashboardShell
      title="Admin dashboard"
      description="Business control center for recruitment, people operations, payroll readiness, performance, and subscription health."
      primaryAction={{ label: "Employee onboarding", href: "/dashboard/hr#employee-onboarding" }}
      breadcrumbs={[{ label: "Dashboard" }, { label: "Admin" }]}
      allowedRoles={["Admin"]}
    >
      <div className="space-y-6">
        <FeedbackBanner message={data.error} type="error" />
        <FeedbackBanner message={feedback.message} type={feedback.type} />

        <section className="rounded-3xl border border-slate-200 bg-gradient-to-r from-slate-900 to-slate-800 px-6 py-6 text-white shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-sm text-slate-200">{company?.name || "DMAG's TalentOS"}</p>
              <h2 className="mt-2 text-2xl font-semibold">Welcome back</h2>
              <p className="mt-2 max-w-2xl text-sm text-slate-300">
                Today is {new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}.
                Monitor critical HR operations, hiring, payroll, and billing from one place.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white">Plan: {planSlug}</span>
              <span className="rounded-full bg-emerald-400/15 px-3 py-1 text-xs font-medium text-emerald-100">
                Subscription: {subscriptionStatus}
              </span>
            </div>
          </div>
        </section>

        <StatGrid items={kpis} />

        <SectionBlock title="Quick actions">
          <QuickActions
            actions={[
              { label: "Employee onboarding", description: "Add employees, bulk import, or convert hired candidates.", href: "/dashboard/hr#employee-onboarding" },
              { label: "Create Job", description: "Open a new hiring requirement for recruiters.", href: "/dashboard/recruiter#jobs" },
              { label: "Add Candidate", description: "Move new applicants into the ATS pipeline.", href: "/dashboard/recruiter#candidates" },
              { label: "Run Payroll", description: "Review payroll readiness and current month status.", href: "#payroll" },
              { label: "Add User", description: "Create a new workspace login with the right role.", href: "/dashboard/settings#users-roles" },
              { label: "View Billing", description: "Review plan, invoices, and subscription warnings.", href: "/dashboard/billing" }
            ]}
          />
        </SectionBlock>

        <div className="grid gap-6 xl:grid-cols-[1.2fr,0.8fr]">
          <SectionBlock title="Attention required">
            <div className="space-y-3">
              {attentionItems.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 transition hover:bg-slate-100"
                >
                  <span>{item.label}</span>
                  <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-900">{item.value}</span>
                </Link>
              ))}
            </div>
          </SectionBlock>

          <SectionBlock title="Recent activity">
            {recentActivity.length ? (
              <div className="space-y-3">
                {recentActivity.map((item) => (
                  <div key={`${item.title}-${item.detail}`} className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                    <p className="text-sm font-medium text-slate-900">{item.title}</p>
                    <p className="mt-1 text-xs text-slate-500">{item.detail}</p>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState message="No recent activity yet. As you add jobs, hires, payroll runs, and reviews, updates will appear here." />
            )}
          </SectionBlock>
        </div>

        <div className="grid gap-6 xl:grid-cols-3">
          <SectionBlock title="Recruitment workflow">
            <div id="recruitment" className="space-y-3 text-sm text-slate-600">
              {["Jobs", "Candidates", "Pipeline", "Interviews", "Offers", "Convert to Employee"].map((step, index) => (
                <div key={step} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">{index + 1}</span>
                  <span>{step}</span>
                </div>
              ))}
            </div>
          </SectionBlock>

          <SectionBlock title="Employee lifecycle">
            <div className="space-y-3 text-sm text-slate-600">
              {["Employee Profile", "Attendance", "Leaves", "Payroll", "Performance"].map((step, index) => (
                <div key={step} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white">{index + 1}</span>
                  <span>{step}</span>
                </div>
              ))}
            </div>
          </SectionBlock>

          <SectionBlock title="Business admin">
            <div className="space-y-3 text-sm text-slate-600">
              {["Company", "Users & Roles", "Subscription", "Audit Logs"].map((step, index) => (
                <div key={step} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600 text-xs font-semibold text-white">{index + 1}</span>
                  <span>{step}</span>
                </div>
              ))}
            </div>
          </SectionBlock>
        </div>

        <div id="analytics">
          <SectionBlock title="Analytics overview">
            <DashboardAnalytics />
          </SectionBlock>
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          <div id="payroll">
            <SectionBlock title="Payroll status">
              {data.payroll.length ? (
                <div className="space-y-3">
                  {data.payroll.slice(0, 5).map((item) => (
                    <div key={item._id || `${item.employeeId}-${item.month}`} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-sm font-medium text-slate-900">{item.employeeId?.userId?.name || item.employeeId || "Payroll record"}</p>
                      <p className="mt-1 text-xs text-slate-500">{item.month || "Current month"} · {item.status || "Processed"}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState message="No payroll runs yet. Generate payroll for this month to keep salary processing on track." />
              )}
            </SectionBlock>
          </div>

          <div id="performance">
            <SectionBlock title="Performance — cycles, ratings & OKRs">
              <div className="space-y-4">
                {/* Create an appraisal cycle (ratings require an Active cycle). */}
                <div className="rounded-2xl border border-slate-200 bg-white p-3">
                  <p className="text-xs font-semibold text-slate-700">New appraisal cycle</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <input aria-label="Cycle name" className="rounded border p-2 text-xs" placeholder="e.g. FY25 H1 Review" value={cycleForm.name} onChange={(e) => setCycleForm({ ...cycleForm, name: e.target.value })} />
                    <div className="grid grid-cols-2 gap-2">
                      <input aria-label="Cycle start date" type="date" className="rounded border p-2 text-xs" value={cycleForm.startDate} onChange={(e) => setCycleForm({ ...cycleForm, startDate: e.target.value })} />
                      <input aria-label="Cycle end date" type="date" className="rounded border p-2 text-xs" value={cycleForm.endDate} onChange={(e) => setCycleForm({ ...cycleForm, endDate: e.target.value })} />
                    </div>
                  </div>
                  <button type="button" className="mt-2 rounded bg-slate-900 px-3 py-2 text-xs font-semibold text-white" onClick={createCycle}>
                    Create cycle
                  </button>
                </div>

                {data.cycles.length ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-3">
                    <p className="text-xs font-semibold text-slate-700">Submit a rating</p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <select aria-label="Rating cycle" className="rounded border p-2 text-xs" value={selectedCycleId} onChange={(e) => { setSelectedCycleId(e.target.value); reload(e.target.value); }}>
                        {data.cycles.map((c) => <option key={c._id} value={c._id}>{c.name} ({c.status})</option>)}
                      </select>
                      <select aria-label="Rating employee" className="rounded border p-2 text-xs" value={ratingForm.employeeId} onChange={(e) => setRatingForm({ ...ratingForm, employeeId: e.target.value })}>
                        <option value="">Employee…</option>
                        {data.employees.map((e) => <option key={e._id} value={e._id}>{e.userId?.name || e.employeeCode}</option>)}
                      </select>
                      <input aria-label="Rating score (0-10)" type="number" min="0" max="10" className="rounded border p-2 text-xs" placeholder="Score 0–10" value={ratingForm.score} onChange={(e) => setRatingForm({ ...ratingForm, score: e.target.value })} />
                      <input aria-label="Rating feedback" className="rounded border p-2 text-xs" placeholder="Feedback (optional)" value={ratingForm.feedback} onChange={(e) => setRatingForm({ ...ratingForm, feedback: e.target.value })} />
                    </div>
                    <button type="button" className="mt-2 rounded bg-slate-900 px-3 py-2 text-xs font-semibold text-white" onClick={submitRating}>
                      Submit rating
                    </button>
                    <p className="mt-2 text-xs text-slate-600">{data.ratings.length} rating(s) in the selected cycle.</p>
                  </div>
                ) : (
                  <EmptyState message="No appraisal cycles yet. Create one above (it will be Active) to start submitting ratings." />
                )}

                <div className="rounded-2xl border border-slate-200 bg-white p-3">
                  <p className="text-xs font-semibold text-slate-700">New OKR</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <select aria-label="OKR employee" className="rounded border p-2 text-xs" value={okrForm.employeeId} onChange={(e) => setOkrForm({ ...okrForm, employeeId: e.target.value })}>
                      <option value="">Employee…</option>
                      {data.employees.map((e) => <option key={e._id} value={e._id}>{e.userId?.name || e.employeeCode}</option>)}
                    </select>
                    <input aria-label="OKR title" className="rounded border p-2 text-xs" placeholder="Objective title" value={okrForm.title} onChange={(e) => setOkrForm({ ...okrForm, title: e.target.value })} />
                    <input aria-label="OKR quarter" className="rounded border p-2 text-xs" placeholder="Quarter (e.g. Q1 FY26)" value={okrForm.quarter} onChange={(e) => setOkrForm({ ...okrForm, quarter: e.target.value })} />
                  </div>
                  <button type="button" className="mt-2 rounded bg-slate-900 px-3 py-2 text-xs font-semibold text-white" onClick={createOkr}>
                    Create OKR
                  </button>
                  <p className="mt-2 text-xs text-slate-600">{data.okrs.length} OKR(s) defined.</p>
                </div>
              </div>
            </SectionBlock>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
