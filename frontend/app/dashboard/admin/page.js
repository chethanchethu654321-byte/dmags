"use client";

import { useEffect, useState } from "react";
import DashboardShell from "@/components/DashboardShell";
import DashboardAnalytics from "@/components/DashboardAnalytics";
import SectionBlock from "@/components/SectionBlock";
import { apiRequest } from "@/lib/api";
import { asApiList } from "@/lib/apiList";
import FeedbackBanner from "@/components/FeedbackBanner";
import { getUser } from "@/lib/auth";
import ValidatedInput from "@/components/ValidatedInput";
import ActionListSection from "@/components/ActionListSection";

export default function AdminDashboard() {
  const [payrollData, setPayrollData] = useState([]);
  const [cycles, setCycles] = useState([]);
  const [okrs, setOkrs] = useState([]);
  const [ratings, setRatings] = useState([]);
  const [payrollForm, setPayrollForm] = useState({
    employeeId: "",
    month: "",
    name: "",
    componentType: "Earning",
    amount: ""
  });
  const [bonusForm, setBonusForm] = useState({
    employeeId: "",
    month: "",
    amount: "",
    reason: ""
  });
  const [revisionForm, setRevisionForm] = useState({
    employeeId: "",
    revisedSalary: "",
    effectiveFrom: "",
    reason: ""
  });
  const [cycleForm, setCycleForm] = useState({
    name: "",
    startDate: "",
    endDate: "",
    status: "Planned"
  });
  const [okrForm, setOkrForm] = useState({
    employeeId: "",
    title: "",
    quarter: "",
    keyResults: [{ title: "", targetValue: 100, currentValue: 0 }]
  });
  const [ratingForm, setRatingForm] = useState({
    cycleId: "",
    employeeId: "",
    score: 3,
    feedback: ""
  });
  const [feedback, setFeedback] = useState({ message: "", type: "info" });
  const [cycleSearch, setCycleSearch] = useState("");
  const [okrSearch, setOkrSearch] = useState("");
  const [cyclePage, setCyclePage] = useState(1);
  const [okrPage, setOkrPage] = useState(1);
  const pageSize = 5;
  const role = getUser()?.role;
  const canManageAdmin = role === "Admin";
  const payrollErrors = {
    employeeId: payrollForm.employeeId ? "" : "Required",
    month: payrollForm.month ? "" : "Required",
    name: payrollForm.name ? "" : "Required",
    amount: payrollForm.amount ? "" : "Required"
  };
  const cycleErrors = {
    name: cycleForm.name ? "" : "Required",
    startDate: cycleForm.startDate ? "" : "Required",
    endDate: cycleForm.endDate ? "" : "Required"
  };
  const okrErrors = {
    employeeId: okrForm.employeeId ? "" : "Required",
    title: okrForm.title ? "" : "Required",
    quarter: okrForm.quarter ? "" : "Required"
  };

  const loadAll = async () => {
    const [payroll, appraisalCycles, allOkrs] = await Promise.all([
      apiRequest("/payroll"),
      apiRequest("/performance/cycles"),
      apiRequest("/performance/okrs")
    ]);
    setPayrollData(payroll?.data || []);
    const cycleRows = asApiList(appraisalCycles);
    setCycles(cycleRows);
    setOkrs(asApiList(allOkrs));
    if (cycleRows.length) {
      const list = await apiRequest(`/performance/ratings/${cycleRows[0]._id}`);
      setRatings(asApiList(list));
    }
  };

  useEffect(() => {
    loadAll().catch(() => null);
  }, []);

  const addPayrollComponent = async () => {
    if (!payrollForm.employeeId || !payrollForm.month || !payrollForm.name || !payrollForm.amount) {
      setFeedback({ message: "Payroll component form is incomplete.", type: "error" });
      return;
    }
    await apiRequest("/payroll-advanced/components", {
      method: "POST",
      body: JSON.stringify(payrollForm)
    });
    setFeedback({ message: "Variable payroll component added.", type: "success" });
  };

  const addBonus = async () => {
    if (!bonusForm.employeeId || !bonusForm.month || !bonusForm.amount) {
      setFeedback({ message: "Bonus form is incomplete.", type: "error" });
      return;
    }
    await apiRequest("/payroll-advanced/bonus", {
      method: "POST",
      body: JSON.stringify(bonusForm)
    });
    setFeedback({ message: "Bonus granted.", type: "success" });
  };

  const reviseSalary = async () => {
    if (!revisionForm.employeeId || !revisionForm.revisedSalary || !revisionForm.effectiveFrom) {
      setFeedback({ message: "Salary revision form is incomplete.", type: "error" });
      return;
    }
    await apiRequest("/payroll-advanced/salary-revision", {
      method: "POST",
      body: JSON.stringify(revisionForm)
    });
    setFeedback({ message: "Salary revision saved.", type: "success" });
  };

  const createCycle = async () => {
    if (!cycleForm.name || !cycleForm.startDate || !cycleForm.endDate) {
      setFeedback({ message: "Cycle form is incomplete.", type: "error" });
      return;
    }
    await apiRequest("/performance/cycles", {
      method: "POST",
      body: JSON.stringify(cycleForm)
    });
    await loadAll();
    setFeedback({ message: "Appraisal cycle created.", type: "success" });
  };

  const createOKR = async () => {
    if (!okrForm.employeeId || !okrForm.title || !okrForm.quarter) {
      setFeedback({ message: "OKR form is incomplete.", type: "error" });
      return;
    }
    await apiRequest("/performance/okrs", {
      method: "POST",
      body: JSON.stringify(okrForm)
    });
    await loadAll();
    setFeedback({ message: "OKR created.", type: "success" });
  };

  const submitRating = async () => {
    if (!ratingForm.cycleId || !ratingForm.employeeId || !ratingForm.score) {
      setFeedback({ message: "Rating form is incomplete.", type: "error" });
      return;
    }
    await apiRequest("/performance/ratings", {
      method: "POST",
      body: JSON.stringify(ratingForm)
    });
    await loadAll();
    setFeedback({ message: "Rating submitted.", type: "success" });
  };

  const filteredCycles = cycles.filter((item) => item.name?.toLowerCase().includes(cycleSearch.toLowerCase()));
  const filteredOkrs = okrs.filter((item) => item.title?.toLowerCase().includes(okrSearch.toLowerCase()));
  const pagedCycles = filteredCycles.slice((cyclePage - 1) * pageSize, cyclePage * pageSize);
  const pagedOkrs = filteredOkrs.slice((okrPage - 1) * pageSize, okrPage * pageSize);

  return (
    <DashboardShell title="Admin Dashboard">
      <div className="space-y-4">
        <FeedbackBanner message={feedback.message} type={feedback.type} />
        <SectionBlock title="Enterprise Analytics">
          <DashboardAnalytics />
        </SectionBlock>
        <div className="grid gap-4 xl:grid-cols-3">
          <SectionBlock title="Payroll Advanced">
            <div className="space-y-2">
              <ValidatedInput placeholder="Employee ID" value={payrollForm.employeeId} error={payrollErrors.employeeId} onChange={(e) => setPayrollForm({ ...payrollForm, employeeId: e.target.value })} />
              <ValidatedInput placeholder="Month (YYYY-MM)" value={payrollForm.month} error={payrollErrors.month} onChange={(e) => setPayrollForm({ ...payrollForm, month: e.target.value })} />
              <ValidatedInput placeholder="Component Name" value={payrollForm.name} error={payrollErrors.name} onChange={(e) => setPayrollForm({ ...payrollForm, name: e.target.value })} />
              <ValidatedInput placeholder="Amount" value={payrollForm.amount} error={payrollErrors.amount} onChange={(e) => setPayrollForm({ ...payrollForm, amount: e.target.value })} />
              <button disabled={!canManageAdmin} className="w-full rounded bg-slate-900 p-2 text-xs text-white disabled:opacity-40" onClick={addPayrollComponent}>Add Variable Component</button>
              <ValidatedInput placeholder="Bonus Employee ID" value={bonusForm.employeeId} onChange={(e) => setBonusForm({ ...bonusForm, employeeId: e.target.value })} />
              <ValidatedInput placeholder="Bonus Month" value={bonusForm.month} onChange={(e) => setBonusForm({ ...bonusForm, month: e.target.value })} />
              <ValidatedInput placeholder="Bonus Amount" value={bonusForm.amount} onChange={(e) => setBonusForm({ ...bonusForm, amount: e.target.value })} />
              <button disabled={!canManageAdmin} className="w-full rounded bg-slate-900 p-2 text-xs text-white disabled:opacity-40" onClick={addBonus}>Grant Bonus</button>
              <ValidatedInput placeholder="Revision Employee ID" value={revisionForm.employeeId} onChange={(e) => setRevisionForm({ ...revisionForm, employeeId: e.target.value })} />
              <ValidatedInput placeholder="Revised Salary" value={revisionForm.revisedSalary} onChange={(e) => setRevisionForm({ ...revisionForm, revisedSalary: e.target.value })} />
              <ValidatedInput type="date" value={revisionForm.effectiveFrom} onChange={(e) => setRevisionForm({ ...revisionForm, effectiveFrom: e.target.value })} />
              <button disabled={!canManageAdmin} className="w-full rounded bg-slate-900 p-2 text-xs text-white disabled:opacity-40" onClick={reviseSalary}>Save Salary Revision</button>
            </div>
            <p className="mt-2 text-xs text-slate-600">Recent payroll records: {payrollData.length}</p>
          </SectionBlock>
          <SectionBlock title="Appraisal Cycles">
            <ActionListSection
              formSlot={
                <div className="space-y-2">
                  <ValidatedInput placeholder="Cycle Name" value={cycleForm.name} error={cycleErrors.name} onChange={(e) => setCycleForm({ ...cycleForm, name: e.target.value })} />
                  <ValidatedInput type="date" value={cycleForm.startDate} error={cycleErrors.startDate} onChange={(e) => setCycleForm({ ...cycleForm, startDate: e.target.value })} />
                  <ValidatedInput type="date" value={cycleForm.endDate} error={cycleErrors.endDate} onChange={(e) => setCycleForm({ ...cycleForm, endDate: e.target.value })} />
                  <button disabled={!canManageAdmin} className="w-full rounded bg-slate-900 p-2 text-xs text-white disabled:opacity-40" onClick={createCycle}>Create Cycle</button>
                </div>
              }
              searchValue={cycleSearch}
              onSearchChange={(e) => {
                setCyclePage(1);
                setCycleSearch(e.target.value);
              }}
              searchPlaceholder="Search cycles..."
              items={pagedCycles}
              page={cyclePage}
              pageSize={pageSize}
              onPrev={() => setCyclePage((p) => Math.max(1, p - 1))}
              onNext={() => setCyclePage((p) => p + 1)}
              renderItem={(item) => <p key={item._id} className="text-xs text-slate-600">{item.name} ({item.status})</p>}
            />
          </SectionBlock>
          <SectionBlock title="OKR Coverage">
            <ActionListSection
              formSlot={
                <div className="space-y-2">
                  <ValidatedInput placeholder="Employee ID" value={okrForm.employeeId} error={okrErrors.employeeId} onChange={(e) => setOkrForm({ ...okrForm, employeeId: e.target.value })} />
                  <ValidatedInput placeholder="OKR Title" value={okrForm.title} error={okrErrors.title} onChange={(e) => setOkrForm({ ...okrForm, title: e.target.value })} />
                  <ValidatedInput placeholder="Quarter (e.g. 2026-Q2)" value={okrForm.quarter} error={okrErrors.quarter} onChange={(e) => setOkrForm({ ...okrForm, quarter: e.target.value })} />
                  <button disabled={!canManageAdmin} className="w-full rounded bg-slate-900 p-2 text-xs text-white disabled:opacity-40" onClick={createOKR}>Create OKR</button>
                  <ValidatedInput placeholder="Rating Cycle ID" value={ratingForm.cycleId} onChange={(e) => setRatingForm({ ...ratingForm, cycleId: e.target.value })} />
                  <ValidatedInput placeholder="Rating Employee ID" value={ratingForm.employeeId} onChange={(e) => setRatingForm({ ...ratingForm, employeeId: e.target.value })} />
                  <ValidatedInput placeholder="Score (1-5)" value={ratingForm.score} onChange={(e) => setRatingForm({ ...ratingForm, score: Number(e.target.value) })} />
                  <button disabled={!canManageAdmin} className="w-full rounded bg-slate-900 p-2 text-xs text-white disabled:opacity-40" onClick={submitRating}>Submit Rating</button>
                </div>
              }
              searchValue={okrSearch}
              onSearchChange={(e) => {
                setOkrPage(1);
                setOkrSearch(e.target.value);
              }}
              searchPlaceholder="Search OKRs..."
              items={pagedOkrs}
              page={okrPage}
              pageSize={pageSize}
              onPrev={() => setOkrPage((p) => Math.max(1, p - 1))}
              onNext={() => setOkrPage((p) => p + 1)}
              renderItem={(item) => <p key={item._id} className="text-xs text-slate-600">{item.title} ({item.quarter})</p>}
            />
            <p className="mt-2 text-xs text-slate-600">Ratings submitted: {ratings.length}</p>
          </SectionBlock>
        </div>
      </div>
    </DashboardShell>
  );
}
