"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import DashboardShell from "@/components/DashboardShell";
import SectionBlock from "@/components/SectionBlock";
import KanbanBoard from "@/components/KanbanBoard";
import { apiRequest } from "@/lib/api";
import { asApiList } from "@/lib/apiList";
import FeedbackBanner from "@/components/FeedbackBanner";
import { getUser } from "@/lib/auth";
import InfoCard from "@/components/InfoCard";
import ValidatedInput from "@/components/ValidatedInput";
import ActionListSection from "@/components/ActionListSection";

export default function RecruiterDashboard() {
  const [jobs, setJobs] = useState([]);
  const [jobForm, setJobForm] = useState({ title: "", description: "", department: "" });
  const [board, setBoard] = useState([]);
  const [jd, setJd] = useState("");
  const [questions, setQuestions] = useState([]);
  const [interviews, setInterviews] = useState([]);
  const [offers, setOffers] = useState([]);
  const [bulkResult, setBulkResult] = useState(null);
  const [feedback, setFeedback] = useState({ message: "", type: "info" });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [interviewSearch, setInterviewSearch] = useState("");
  const [offerSearch, setOfferSearch] = useState("");
  const [interviewPage, setInterviewPage] = useState(1);
  const [offerPage, setOfferPage] = useState(1);
  const pageSize = 5;
  const [interviewForm, setInterviewForm] = useState({
    candidateId: "",
    jobId: "",
    interviewerId: "",
    scheduledAt: "",
    mode: "Virtual",
    meetingLink: ""
  });
  const [offerForm, setOfferForm] = useState({
    candidateId: "",
    offeredRole: "",
    ctc: "",
    joiningDate: "",
    content: ""
  });
  const [bulkRaw, setBulkRaw] = useState(
    '[{"jobId":"","fullName":"John Doe","email":"john@doe.com","phone":"9999999999","skills":["Node"],"experienceYears":2}]'
  );
  const interviewErrors = {
    candidateId: interviewForm.candidateId ? "" : "Required",
    jobId: interviewForm.jobId ? "" : "Required",
    interviewerId: interviewForm.interviewerId ? "" : "Required",
    scheduledAt: interviewForm.scheduledAt ? "" : "Required"
  };
  const offerErrors = {
    candidateId: offerForm.candidateId ? "" : "Required",
    offeredRole: offerForm.offeredRole ? "" : "Required",
    ctc: offerForm.ctc ? "" : "Required",
    joiningDate: offerForm.joiningDate ? "" : "Required",
    content: offerForm.content ? "" : "Required"
  };
  const role = getUser()?.role;
  const canManageAts = ["Admin", "HR", "Recruiter"].includes(role);

  const loadJobs = async () => {
    try {
      const res = await apiRequest("/jobs");
      setJobs(res?.data || []);
    } catch {
      setJobs([]);
    }
  };

  const createJob = async () => {
    if (!jobForm.title.trim() || !jobForm.description.trim()) {
      setFeedback({ message: "Job title and description are required.", type: "error" });
      return;
    }
    await apiRequest("/jobs", {
      method: "POST",
      body: JSON.stringify({
        title: jobForm.title.trim(),
        description: jobForm.description.trim(),
        department: jobForm.department.trim()
      })
    });
    setJobForm({ title: "", description: "", department: "" });
    await loadJobs();
    setFeedback({ message: "Job created. Copy its ID below for candidates and interviews.", type: "success" });
  };

  const loadBoard = async () => {
    try {
      const response = await apiRequest("/pipeline");
      setBoard(response);
    } catch (error) {
      setBoard([]);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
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

      const [pipelineRes, interviewsRes, offersRes, jobsRes] = await Promise.all([
        safe("/pipeline", []),
        safe("/interviews", []),
        safe("/offers", []),
        safe("/jobs", { data: [] })
      ]);

      if (cancelled) return;
      setBoard(pipelineRes);
      setInterviews(asApiList(interviewsRes));
      setOffers(asApiList(offersRes));
      setJobs(jobsRes?.data || []);
      setLoading(false);
      if (hadFailure) setLoadError("Some recruiter dashboard data could not be loaded.");
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const loadInterviewsAndOffers = async () => {
    const [allInterviews, allOffers] = await Promise.all([apiRequest("/interviews"), apiRequest("/offers")]);
    setInterviews(asApiList(allInterviews));
    setOffers(asApiList(allOffers));
  };

  const onMove = async (candidateId, toStage) => {
    try {
      await apiRequest("/pipeline/move", {
        method: "POST",
        body: JSON.stringify({ candidateId, toStage, note: "Moved from Kanban drag-drop" })
      });
      setFeedback({ message: "Pipeline updated.", type: "success" });
    } catch (error) {
      setFeedback({ message: error.message || "Could not move candidate", type: "error" });
    } finally {
      await loadBoard();
    }
  };

  const generateAI = async () => {
    const jdRes = await apiRequest("/ai/jd-generate", {
      method: "POST",
      body: JSON.stringify({
        title: "Senior Recruiter",
        department: "Talent",
        responsibilities: ["Manage ATS pipeline", "Drive hiring velocity"],
        mustHaveSkills: ["Sourcing", "Interviewing", "Stakeholder management"]
      })
    });
    setJd(jdRes.jd);
    const qRes = await apiRequest("/ai/interview-questions", {
      method: "POST",
      body: JSON.stringify({ role: "Senior Recruiter", skills: ["Sourcing", "Negotiation", "ATS"] })
    });
    setQuestions(qRes.questions || []);
  };

  const createInterview = async () => {
    if (!interviewForm.candidateId || !interviewForm.jobId || !interviewForm.interviewerId || !interviewForm.scheduledAt) {
      setFeedback({ message: "Interview form is incomplete.", type: "error" });
      return;
    }
    await apiRequest("/interviews", {
      method: "POST",
      body: JSON.stringify(interviewForm)
    });
    await loadInterviewsAndOffers();
    setFeedback({ message: "Interview scheduled successfully.", type: "success" });
  };

  const markInterviewStatus = async (id, status) => {
    await apiRequest(`/interviews/${id}/status`, {
      method: "PUT",
      body: JSON.stringify({ status })
    });
    await loadInterviewsAndOffers();
    setFeedback({ message: `Interview marked as ${status}.`, type: "success" });
  };

  const createOffer = async () => {
    if (!offerForm.candidateId || !offerForm.offeredRole || !offerForm.ctc || !offerForm.joiningDate || !offerForm.content) {
      setFeedback({ message: "Offer form is incomplete.", type: "error" });
      return;
    }
    await apiRequest("/offers", { method: "POST", body: JSON.stringify(offerForm) });
    await loadInterviewsAndOffers();
    setFeedback({ message: "Offer letter created.", type: "success" });
  };

  const markOfferStatus = async (id, status) => {
    await apiRequest(`/offers/${id}/status`, {
      method: "PUT",
      body: JSON.stringify({ status })
    });
    await loadInterviewsAndOffers();
    setFeedback({ message: `Offer marked as ${status}.`, type: "success" });
  };

  const runBulkUpload = async () => {
    try {
      const parsed = JSON.parse(bulkRaw);
      if (!Array.isArray(parsed)) {
        setFeedback({ message: "Bulk payload must be a JSON array.", type: "error" });
        return;
      }
      const response = await apiRequest("/candidates/bulk-upload", {
        method: "POST",
        body: JSON.stringify({ candidates: parsed })
      });
      setBulkResult(response);
      await loadBoard();
      setFeedback({ message: "Bulk upload completed.", type: "success" });
    } catch (error) {
      setFeedback({ message: error.message || "Bulk upload failed.", type: "error" });
    }
  };

  const filteredInterviews = interviews.filter((item) =>
    `${item.candidateId?.fullName || item.candidateId || ""} ${item.status}`.toLowerCase().includes(interviewSearch.toLowerCase())
  );
  const filteredOffers = offers.filter((item) =>
    `${item.candidateId?.fullName || item.candidateId || ""} ${item.status}`.toLowerCase().includes(offerSearch.toLowerCase())
  );
  const pagedInterviews = filteredInterviews.slice((interviewPage - 1) * pageSize, interviewPage * pageSize);
  const pagedOffers = filteredOffers.slice((offerPage - 1) * pageSize, offerPage * pageSize);
  const pipelineSnapshot = board.map((column) => ({
    stage: column.stage,
    count: typeof column.totalCount === "number" ? column.totalCount : column.items?.length || 0
  }));
  const interviewsToday = interviews.filter((item) => item.scheduledAt && new Date(item.scheduledAt).toDateString() === new Date().toDateString());
  const pendingFeedback = interviews.filter((item) => ["Scheduled", "Pending"].includes(item.status));
  const offersPending = offers.filter((item) => ["Draft", "Sent", "Pending"].includes(item.status));
  const candidatesThisWeek = board.reduce((sum, column) => sum + (column.items?.length || 0), 0);
  const stuckCandidates = board.flatMap((column) => (column.items || []).filter((item) => ["Interview", "Offer"].includes(column.stage)).map((item) => ({ ...item, stage: column.stage })));

  return (
    <DashboardShell
      title="Recruiter dashboard"
      description="Run hiring from job creation through pipeline movement, interviews, offers, and recruiter follow-ups."
      primaryAction={{ label: "Create Job", href: "#jobs" }}
      breadcrumbs={[{ label: "Dashboard" }, { label: "Recruiter" }]}
      allowedRoles={["Admin", "HR", "Recruiter"]}
    >
      <div className="space-y-4">
        {loading ? <p className="text-sm text-slate-600">Loading recruiter dashboard…</p> : null}
        {loadError ? <FeedbackBanner message={loadError} type="error" /> : null}
        <FeedbackBanner message={feedback.message} type={feedback.type} />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <InfoCard title="Open jobs" value={jobs.length} subtitle="Roles being hired for" />
          <InfoCard title="Candidates this week" value={candidatesThisWeek} subtitle="Across pipeline stages" />
          <InfoCard title="Interviews scheduled" value={interviews.length} subtitle={`${interviewsToday.length} today`} />
          <InfoCard title="Offers pending" value={offersPending.length} subtitle="Awaiting send or decision" />
          <InfoCard title="Candidates by stage" value={pipelineSnapshot.length} subtitle="Visible pipeline columns" />
        </div>

        <SectionBlock title="Quick actions">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Create Job", "#jobs"],
              ["Add Candidate", "#candidates"],
              ["Open Pipeline", "#pipeline"],
              ["Schedule Interview", "#interviews"]
            ].map(([label, href]) => (
              <Link key={label} href={href} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-sm font-medium text-slate-800 transition hover:bg-white">
                {label}
              </Link>
            ))}
          </div>
        </SectionBlock>

        <div className="grid gap-6 xl:grid-cols-[1.1fr,0.9fr]">
          <SectionBlock title="Pipeline snapshot">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              {loading ? (
                <p className="text-sm text-slate-500 sm:col-span-2 xl:col-span-5">Loading pipeline…</p>
              ) : pipelineSnapshot.length ? (
                pipelineSnapshot.map((item) => (
                  <div key={item.stage} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{item.stage}</p>
                    <p className="mt-2 text-2xl font-semibold text-slate-900">{item.count}</p>
                  </div>
                ))
              ) : (
                <p className="text-sm text-slate-500">No candidates in the pipeline yet.</p>
              )}
            </div>
          </SectionBlock>

          <SectionBlock title="Follow-ups">
            <div className="space-y-3">
              {[
                { label: "Interviews today", value: interviewsToday.length, href: "#interviews" },
                { label: "Pending feedback", value: pendingFeedback.length, href: "#interviews" },
                { label: "Candidates stuck in stage", value: stuckCandidates.length, href: "#pipeline" }
              ].map((item) => (
                <Link key={item.label} href={item.href} className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
                  <span>{item.label}</span>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-900">{item.value}</span>
                </Link>
              ))}
            </div>
          </SectionBlock>
        </div>

        <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <strong>Your User ID</strong> (for the “Interviewer User ID” field when scheduling):{" "}
          <span className="font-mono font-medium text-slate-900">{getUser()?.id || "—"}</span>
          <span className="text-slate-500"> — Other teammates can copy theirs after they log in.</span>
        </p>

        <SectionBlock title="Open jobs (create roles you are hiring for)" rightSlot={<span id="jobs" className="text-xs text-slate-500">Jobs</span>}>
          <p className="mb-2 text-xs text-slate-600">
            Every candidate and interview must belong to a job. Create a job first, then copy its <strong>Job ID</strong> into bulk upload or interview forms.
          </p>
          <div className="mb-4 grid gap-2 md:grid-cols-2">
            <ValidatedInput placeholder="Job title" value={jobForm.title} onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })} />
            <ValidatedInput placeholder="Department (optional)" value={jobForm.department} onChange={(e) => setJobForm({ ...jobForm, department: e.target.value })} />
            <textarea
              className="md:col-span-2 min-h-[72px] rounded border border-slate-200 p-2 text-xs"
              placeholder="Job description (required)"
              value={jobForm.description}
              onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })}
            />
            <button type="button" disabled={!canManageAts} className="rounded bg-slate-900 p-2 text-xs text-white md:col-span-2 disabled:opacity-40" onClick={createJob}>
              Create job
            </button>
          </div>
          <ul className="max-h-40 space-y-2 overflow-y-auto text-xs">
            {jobs.map((j) => (
              <li key={j._id} className="flex flex-wrap items-baseline justify-between gap-2 rounded border border-slate-100 bg-slate-50/80 px-2 py-1">
                <span className="font-medium text-slate-800">{j.title}</span>
                <span className="font-mono text-[10px] text-slate-500">Job ID: {j._id}</span>
              </li>
            ))}
            {!jobs.length ? <li className="text-slate-500">No jobs yet — create one above.</li> : null}
          </ul>
        </SectionBlock>

        <SectionBlock
          title="ATS Kanban Pipeline"
          rightSlot={
            <div className="flex items-center gap-2">
              <span id="pipeline" className="text-xs text-slate-500">Jobs to offers</span>
              <button disabled={!canManageAts} onClick={loadBoard} className="rounded bg-slate-800 px-3 py-1 text-xs text-white disabled:opacity-40">
                Refresh
              </button>
            </div>
          }
        >
          <KanbanBoard board={board} onMove={onMove} />
        </SectionBlock>

        <SectionBlock
          title="AI Assistant (JD + Interview Questions)"
          rightSlot={
            <button onClick={generateAI} className="rounded bg-slate-800 px-3 py-1 text-xs text-white">
              Generate
            </button>
          }
        >
          <div className="grid gap-3 md:grid-cols-2">
            <pre className="overflow-auto rounded bg-slate-50 p-3 text-xs text-slate-700">{jd || "No JD generated yet."}</pre>
            <div className="rounded bg-slate-50 p-3 text-xs text-slate-700">
              {(questions || []).length ? (
                <ul className="space-y-2">
                  {questions.map((q) => (
                    <li key={q}>- {q}</li>
                  ))}
                </ul>
              ) : (
                <p>No questions generated yet.</p>
              )}
            </div>
          </div>
        </SectionBlock>

        <div className="grid gap-4 xl:grid-cols-2">
          <SectionBlock title="Interview Scheduling System" rightSlot={<span id="interviews" className="text-xs text-slate-500">Today and upcoming</span>}>
            <ActionListSection
              formSlot={
                <div className="grid gap-2 md:grid-cols-2">
                  <ValidatedInput placeholder="Candidate ID" value={interviewForm.candidateId} error={interviewErrors.candidateId} onChange={(e) => setInterviewForm({ ...interviewForm, candidateId: e.target.value })} />
                  <ValidatedInput placeholder="Job ID" value={interviewForm.jobId} error={interviewErrors.jobId} onChange={(e) => setInterviewForm({ ...interviewForm, jobId: e.target.value })} />
                  <ValidatedInput placeholder="Interviewer User ID" value={interviewForm.interviewerId} error={interviewErrors.interviewerId} onChange={(e) => setInterviewForm({ ...interviewForm, interviewerId: e.target.value })} />
                  <ValidatedInput type="datetime-local" value={interviewForm.scheduledAt} error={interviewErrors.scheduledAt} onChange={(e) => setInterviewForm({ ...interviewForm, scheduledAt: e.target.value })} />
                  <ValidatedInput placeholder="Meeting Link" value={interviewForm.meetingLink} onChange={(e) => setInterviewForm({ ...interviewForm, meetingLink: e.target.value })} />
                  <button disabled={!canManageAts} className="rounded bg-slate-900 p-2 text-xs text-white disabled:opacity-40" onClick={createInterview}>Schedule Interview</button>
                </div>
              }
              searchValue={interviewSearch}
              onSearchChange={(e) => {
                setInterviewPage(1);
                setInterviewSearch(e.target.value);
              }}
              searchPlaceholder="Search interviews..."
              items={pagedInterviews}
              page={interviewPage}
              pageSize={pageSize}
              onPrev={() => setInterviewPage((p) => Math.max(1, p - 1))}
              onNext={() => setInterviewPage((p) => p + 1)}
              renderItem={(item) => (
                <div key={item._id} className="flex items-center justify-between rounded border p-2 text-xs">
                  <span>{item.candidateId?.fullName || item.candidateId} - {item.status}</span>
                  <div className="space-x-2">
                    <button disabled={!canManageAts} className="rounded bg-emerald-700 px-2 py-1 text-white disabled:opacity-40" onClick={() => markInterviewStatus(item._id, "Completed")}>Complete</button>
                    <button disabled={!canManageAts} className="rounded bg-rose-700 px-2 py-1 text-white disabled:opacity-40" onClick={() => markInterviewStatus(item._id, "Cancelled")}>Cancel</button>
                  </div>
                </div>
              )}
              emptyMessage="No interviews scheduled yet."
            />
          </SectionBlock>

          <SectionBlock title="Offer Letter Generation" rightSlot={<span id="offers" className="text-xs text-slate-500">Offer status</span>}>
            <ActionListSection
              formSlot={
                <div className="grid gap-2 md:grid-cols-2">
                  <ValidatedInput placeholder="Candidate ID" value={offerForm.candidateId} error={offerErrors.candidateId} onChange={(e) => setOfferForm({ ...offerForm, candidateId: e.target.value })} />
                  <ValidatedInput placeholder="Offered Role" value={offerForm.offeredRole} error={offerErrors.offeredRole} onChange={(e) => setOfferForm({ ...offerForm, offeredRole: e.target.value })} />
                  <ValidatedInput placeholder="CTC" value={offerForm.ctc} error={offerErrors.ctc} onChange={(e) => setOfferForm({ ...offerForm, ctc: e.target.value })} />
                  <ValidatedInput type="date" value={offerForm.joiningDate} error={offerErrors.joiningDate} onChange={(e) => setOfferForm({ ...offerForm, joiningDate: e.target.value })} />
                  <textarea className="rounded border p-2 text-xs md:col-span-2" placeholder="Offer content" value={offerForm.content} onChange={(e) => setOfferForm({ ...offerForm, content: e.target.value })} />
                  <button disabled={!canManageAts} className="rounded bg-slate-900 p-2 text-xs text-white md:col-span-2 disabled:opacity-40" onClick={createOffer}>Create Offer Letter</button>
                </div>
              }
              searchValue={offerSearch}
              onSearchChange={(e) => {
                setOfferPage(1);
                setOfferSearch(e.target.value);
              }}
              searchPlaceholder="Search offers..."
              items={pagedOffers}
              page={offerPage}
              pageSize={pageSize}
              onPrev={() => setOfferPage((p) => Math.max(1, p - 1))}
              onNext={() => setOfferPage((p) => p + 1)}
              renderItem={(item) => (
                <div key={item._id} className="flex items-center justify-between rounded border p-2 text-xs">
                  <span>{item.candidateId?.fullName || item.candidateId} - {item.status}</span>
                  <div className="space-x-2">
                    <button disabled={!canManageAts} className="rounded bg-blue-700 px-2 py-1 text-white disabled:opacity-40" onClick={() => markOfferStatus(item._id, "Sent")}>Send</button>
                    <button disabled={!canManageAts} className="rounded bg-emerald-700 px-2 py-1 text-white disabled:opacity-40" onClick={() => markOfferStatus(item._id, "Accepted")}>Accept</button>
                    <button disabled={!canManageAts} className="rounded bg-rose-700 px-2 py-1 text-white disabled:opacity-40" onClick={() => markOfferStatus(item._id, "Declined")}>Decline</button>
                  </div>
                </div>
              )}
              emptyMessage="No offers found."
            />
          </SectionBlock>
        </div>

        <SectionBlock title="Bulk Candidate Upload" rightSlot={<span id="candidates" className="text-xs text-slate-500">Candidate intake</span>}>
          <textarea className="h-40 w-full rounded border p-2 text-xs" value={bulkRaw} onChange={(e) => setBulkRaw(e.target.value)} />
          <div className="mt-2 flex items-center gap-2">
            <button disabled={!canManageAts} className="rounded bg-slate-900 px-3 py-1 text-xs text-white disabled:opacity-40" onClick={runBulkUpload}>Upload</button>
            {bulkResult ? (
              <span className="text-xs text-slate-600">
                Created: {bulkResult.created}, Skipped: {bulkResult.skipped}
              </span>
            ) : null}
          </div>
        </SectionBlock>

        <SectionBlock title="Recruitment analytics" rightSlot={<span id="analytics" className="text-xs text-slate-500">Summary</span>}>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <InfoCard title="Jobs" value={jobs.length} subtitle="Open requisitions" />
            <InfoCard title="Pipeline total" value={candidatesThisWeek} subtitle="Tracked candidates" />
            <InfoCard title="Interviews" value={interviews.length} subtitle="Scheduled stages" />
            <InfoCard title="Offers" value={offers.length} subtitle="Draft to accepted" />
          </div>
        </SectionBlock>

        <div id="follow-ups" />
      </div>
    </DashboardShell>
  );
}
