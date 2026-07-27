"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import DashboardShell from "@/components/DashboardShell";
import SectionBlock from "@/components/SectionBlock";
import KanbanBoard from "@/components/KanbanBoard";
import { apiRequest, apiUpload, apiDownloadBlob } from "@/lib/api";
import { asApiList } from "@/lib/apiList";
import FeedbackBanner from "@/components/FeedbackBanner";
import { getUser } from "@/lib/auth";
import InfoCard from "@/components/InfoCard";
import ValidatedInput from "@/components/ValidatedInput";
import ActionListSection from "@/components/ActionListSection";

export default function RecruiterDashboard() {
  const [jobs, setJobs] = useState([]);
  const [jobForm, setJobForm] = useState({ title: "", description: "", department: "", clientId: "" });
  const [clients, setClients] = useState([]);
  const [jdFile, setJdFile] = useState(null); // held JD file, attached to the job after it's created
  const [jdBusy, setJdBusy] = useState(false);
  // Editing/deleting a job had no UI: PUT and DELETE /jobs/:id were API-only, so
  // a posted job could never be corrected or removed from the product.
  const [editingJob, setEditingJob] = useState(null); // { _id, title, department, status }
  const [pendingJobDelete, setPendingJobDelete] = useState(null); // { job, message } — 409 confirm
  const [board, setBoard] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [screeningItems, setScreeningItems] = useState([]);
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
  const [candidatesFlat, setCandidatesFlat] = useState([]);
  const [selectedJobId, setSelectedJobId] = useState("");
  const [assistantBusy, setAssistantBusy] = useState("");
  const [rankRows, setRankRows] = useState([]);
  const [resumeMatch, setResumeMatch] = useState(null);
  const [resumeYears, setResumeYears] = useState("");
  const [candidateForm, setCandidateForm] = useState({ fullName: "", email: "", phone: "", skills: "", experienceYears: "" });
  const [candidateBusy, setCandidateBusy] = useState(false);
  const [resumeDrafts, setResumeDrafts] = useState([]);
  const [resumeUploadBusy, setResumeUploadBusy] = useState(false);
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
  const [recruiterOptions, setRecruiterOptions] = useState([]);
  const [assigningJobId, setAssigningJobId] = useState(null);
  const [assignSel, setAssignSel] = useState([]);
  const [myJobs, setMyJobs] = useState([]);
  const role = getUser()?.role;
  const canManageAts = ["Admin", "HR", "Recruiter"].includes(role);
  // Job authoring (create / edit / delete / JD tooling) belongs to the HR
  // Manager and Admin only — recruiters view jobs to source against them.
  const canManageJobs = ["Admin", "HR"].includes(role);
  const isRecruiter = role === "Recruiter";

  const selectedJob = useMemo(() => jobs.find((j) => j._id === selectedJobId) || null, [jobs, selectedJobId]);

  const loadJobs = async () => {
    try {
      const res = await apiRequest("/jobs");
      setJobs(res?.data || []);
    } catch {
      setJobs([]);
    }
  };

  // Recruiter assignment (HR Manager / Admin) + a recruiter's own assigned jobs.
  useEffect(() => {
    if (canManageJobs) {
      apiRequest("/jobs/assignable-recruiters")
        .then((res) => setRecruiterOptions(res?.data || []))
        .catch(() => setRecruiterOptions([]));
    }
    if (isRecruiter) {
      apiRequest("/jobs/mine")
        .then((res) => setMyJobs(res?.data || []))
        .catch(() => setMyJobs([]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  const openAssign = (job) => {
    setAssigningJobId(job._id);
    setAssignSel((job.assignedRecruiters || []).map((r) => String(r._id || r)));
  };

  const toggleAssign = (recruiterId) => {
    setAssignSel((prev) =>
      prev.includes(recruiterId) ? prev.filter((id) => id !== recruiterId) : [...prev, recruiterId]
    );
  };

  const saveAssign = async (jobId) => {
    try {
      await apiRequest(`/jobs/${jobId}/recruiters`, { method: "PUT", body: JSON.stringify({ recruiterIds: assignSel }) });
      setAssigningJobId(null);
      await loadJobs();
      setFeedback({ message: "Recruiters assigned.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Could not assign recruiters.", type: "error" });
    }
  };

  const saveJobEdit = async () => {
    if (!editingJob) return;
    try {
      const body = {
        title: String(editingJob.title || "").trim(),
        department: String(editingJob.department || "").trim(),
        status: editingJob.status
      };
      if (!body.title) {
        setFeedback({ message: "Job title is required.", type: "error" });
        return;
      }
      if (!body.department) delete body.department;
      await apiRequest(`/jobs/${editingJob._id}`, { method: "PUT", body: JSON.stringify(body) });
      setEditingJob(null);
      await loadJobs();
      setFeedback({ message: "Job updated.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Could not update the job.", type: "error" });
    }
  };

  const removeJob = async (job, force = false) => {
    try {
      await apiRequest(`/jobs/${job._id}${force ? "?force=true" : ""}`, { method: "DELETE" });
      await loadJobs();
      setFeedback({ message: `Job “${job.title}” deleted.`, type: "success" });
    } catch (e) {
      // The API returns 409 JOB_HAS_REFERENCES when candidates still point at it,
      // so surface that as a deliberate confirm rather than a dead end.
      if (/candidate\(s\)/i.test(e.message || "")) {
        setPendingJobDelete({ job, message: e.message });
        return;
      }
      setFeedback({ message: e.message || "Could not delete the job.", type: "error" });
    }
  };

  // Generate a JD from the title (works even without a paid AI key via the local
  // fallback), so "Generate JD" is useful right when you create the job.
  const generateJdForForm = async () => {
    if (!jobForm.title.trim()) {
      setFeedback({ message: "Enter a job title first, then generate the description.", type: "error" });
      return;
    }
    setJdBusy(true);
    try {
      const res = await apiRequest("/ai/jd-generate", {
        method: "POST",
        body: JSON.stringify({ title: jobForm.title.trim(), department: jobForm.department.trim() })
      });
      if (res?.jd) setJobForm((f) => ({ ...f, description: res.jd }));
      setFeedback({ message: "Draft description generated — review and edit before creating the job.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Could not generate a description.", type: "error" });
    } finally {
      setJdBusy(false);
    }
  };

  // Upload a JD file (PDF/DOCX/TXT): read its text to prefill the description and
  // hold the file so it's stored on the job when saved.
  const onJdFile = async (file) => {
    if (!file) return;
    setJdBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiUpload("/jobs/jd-extract", fd);
      if (res?.text) setJobForm((f) => ({ ...f, description: res.text }));
      setJdFile(file);
      setFeedback({ message: `Read "${file.name}" — description filled. Edit if needed, then create the job.`, type: "success" });
    } catch (e) {
      setJdFile(null);
      setFeedback({ message: e.message || "Could not read that file.", type: "error" });
    } finally {
      setJdBusy(false);
    }
  };

  const createJob = async () => {
    // API rejections were unhandled here: a 4xx left the form silent with no
    // message to the user and an unhandled promise rejection in the console (P1-005).
    try {
      if (!jobForm.title.trim() || !jobForm.description.trim()) {
        setFeedback({ message: "Job title and description are required.", type: "error" });
        return;
      }
      const created = await apiRequest("/jobs", {
        method: "POST",
        body: JSON.stringify({
          title: jobForm.title.trim(),
          description: jobForm.description.trim(),
          department: jobForm.department.trim(),
          ...(jobForm.clientId ? { clientId: jobForm.clientId } : {})
        })
      });
      // Attach the original JD file to the job so the client's shared file isn't lost.
      let attachNote = "";
      if (jdFile && created?._id) {
        try {
          const fd = new FormData();
          fd.append("file", jdFile);
          await apiUpload(`/jobs/${created._id}/jd-file`, fd);
        } catch (err) {
          attachNote = ` (the JD file couldn't be attached: ${err.message})`;
        }
      }
      setJobForm({ title: "", description: "", department: "", clientId: "" });
      setJdFile(null);
      await loadJobs();
      if (created?._id) {
        setSelectedJobId(created._id);
      }
      setFeedback({
        message: `Job created. It is now selected in the recruitment assistant.${attachNote}`,
        type: attachNote ? "info" : "success"
      });
    } catch (e) {
      setFeedback({ message: e.message || "Something went wrong. Please try again.", type: "error" });
    }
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

      const [pipelineRes, interviewsRes, offersRes, jobsRes, candRes, clientsRes] = await Promise.all([
        safe("/pipeline", []),
        safe("/interviews", []),
        safe("/offers", []),
        safe("/jobs", { data: [] }),
        safe("/candidates?limit=100", { data: [] }),
        safe("/staffing/clients", { data: [] })
      ]);

      if (cancelled) return;
      setBoard(pipelineRes);
      setInterviews(asApiList(interviewsRes));
      setOffers(asApiList(offersRes));
      setJobs(jobsRes?.data || []);
      setCandidatesFlat(candRes?.data || []);
      setClients(clientsRes?.data || []);
      setLoading(false);
      if (hadFailure) setLoadError("Some recruiter dashboard data could not be loaded.");
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedJobId && jobs.length === 1) {
      setSelectedJobId(jobs[0]._id);
    }
  }, [jobs, selectedJobId]);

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

  const runScreeningQuestions = async () => {
    if (!selectedJob) {
      setFeedback({ message: "Select a job first.", type: "error" });
      return;
    }
    setAssistantBusy("screening");
    setFeedback({ message: "", type: "info" });
    try {
      const qRes = await apiRequest("/ai/interview-questions", {
        method: "POST",
        body: JSON.stringify({
          mode: "screening",
          jobTitle: selectedJob.title,
          department: selectedJob.department || "",
          description: selectedJob.description || "",
          skills: []
        })
      });
      setScreeningItems(Array.isArray(qRes.screeningItems) ? qRes.screeningItems : []);
      setQuestions(Array.isArray(qRes.questions) ? qRes.questions : []);
      setFeedback({ message: "Screening questions ready for recruiters.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Could not generate screening questions.", type: "error" });
    } finally {
      setAssistantBusy("");
    }
  };

  const runRankCandidates = async () => {
    if (!selectedJobId) {
      setFeedback({ message: "Select a job first.", type: "error" });
      return;
    }
    setAssistantBusy("rank");
    setRankRows([]);
    setFeedback({ message: "", type: "info" });
    try {
      const forJob = candidatesFlat.filter((c) => String(c.jobId?._id || c.jobId) === String(selectedJobId));
      if (!forJob.length) {
        setFeedback({ message: "No saved candidates for this job yet. Add candidates to the job first.", type: "info" });
        setAssistantBusy("");
        return;
      }
      const rows = [];
      for (const c of forJob) {
        try {
          const r = await apiRequest(`/ai/candidate-score/${c._id}`, { method: "POST", body: JSON.stringify({}) });
          rows.push({
            id: c._id,
            name: c.fullName,
            score: r.score,
            rationale: r.rationale || {}
          });
        } catch {
          rows.push({ id: c._id, name: c.fullName, score: "—", rationale: { explanation: "Score unavailable" } });
        }
      }
      rows.sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
      setRankRows(rows);
      setFeedback({ message: `Ranked ${rows.length} candidate(s) for this job.`, type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Ranking failed.", type: "error" });
    } finally {
      setAssistantBusy("");
    }
  };

  const onResumeFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !selectedJobId) {
      setFeedback({ message: "Select a job and a resume file (PDF, Word, or TXT).", type: "error" });
      return;
    }
    setResumeMatch(null);
    setAssistantBusy("resume");
    setFeedback({ message: "", type: "info" });
    try {
      // PDF/DOCX go to the server for text extraction; plain text reads locally.
      let text;
      const lowerName = (file.name || "").toLowerCase();
      if (lowerName.endsWith(".pdf") || lowerName.endsWith(".docx")) {
        const formData = new FormData();
        formData.append("file", file);
        const extracted = await apiUpload("/ai/resume-parse-file", formData);
        text = extracted.rawText || "";
      } else {
        text = await file.text();
      }
      if (!text.trim()) {
        throw new Error("No text could be read from this file.");
      }
      const res = await apiRequest("/ai/resume-match-job", {
        method: "POST",
        body: JSON.stringify({
          jobId: selectedJobId,
          rawText: text.slice(0, 120000),
          experienceYears: resumeYears ? Number(resumeYears) : undefined
        })
      });
      setResumeMatch(res);
      setFeedback({ message: "Resume compared to the selected job.", type: "success" });
    } catch (err) {
      setFeedback({ message: err.message || "Resume match failed.", type: "error" });
    } finally {
      setAssistantBusy("");
      e.target.value = "";
    }
  };

  const createInterview = async () => {
    // API rejections were unhandled here: a 4xx left the form silent with no
    // message to the user and an unhandled promise rejection in the console (P1-005).
    try {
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
    } catch (e) {
      setFeedback({ message: e.message || "Something went wrong. Please try again.", type: "error" });
    }
  };

  const markInterviewStatus = async (id, status) => {
    // API rejections were unhandled here: a 4xx left the form silent with no
    // message to the user and an unhandled promise rejection in the console (P1-005).
    try {
      await apiRequest(`/interviews/${id}/status`, {
        method: "PUT",
        body: JSON.stringify({ status })
      });
      await loadInterviewsAndOffers();
      setFeedback({ message: `Interview marked as ${status}.`, type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Something went wrong. Please try again.", type: "error" });
    }
  };

  const createOffer = async () => {
    // API rejections were unhandled here: a 4xx left the form silent with no
    // message to the user and an unhandled promise rejection in the console (P1-005).
    try {
      if (!offerForm.candidateId || !offerForm.offeredRole || !offerForm.ctc || !offerForm.joiningDate || !offerForm.content) {
        setFeedback({ message: "Offer form is incomplete.", type: "error" });
        return;
      }
      // Only Admin generates offer letters directly. HR Manager / Recruiter
      // raise a request that is reviewed (HR) and generated by Admin.
      const isAdmin = role === "Admin";
      await apiRequest(isAdmin ? "/offers" : "/offers/requests", { method: "POST", body: JSON.stringify(offerForm) });
      await loadInterviewsAndOffers();
      setFeedback({
        message: isAdmin ? "Offer letter created." : "Offer request submitted for review.",
        type: "success"
      });
    } catch (e) {
      setFeedback({ message: e.message || "Something went wrong. Please try again.", type: "error" });
    }
  };

  const downloadOfferPdf = async (id) => {
    try {
      const blob = await apiDownloadBlob(`/offers/${id}/pdf`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `offer-${id}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setFeedback({ message: e.message || "Could not download offer PDF.", type: "error" });
    }
  };

  const markOfferStatus = async (id, status) => {
    // API rejections were unhandled here: a 4xx left the form silent with no
    // message to the user and an unhandled promise rejection in the console (P1-005).
    try {
      await apiRequest(`/offers/${id}/status`, {
        method: "PUT",
        body: JSON.stringify({ status })
      });
      await loadInterviewsAndOffers();
      setFeedback({ message: `Offer marked as ${status}.`, type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Something went wrong. Please try again.", type: "error" });
    }
  };

  const refreshCandidateData = async () => {
    await loadBoard();
    const candRes = await apiRequest("/candidates?limit=100").catch(() => ({ data: [] }));
    setCandidatesFlat(candRes?.data || []);
  };

  // Observation A: create a single candidate from a form.
  const createCandidateManual = async () => {
    if (!selectedJobId) {
      setFeedback({ message: "Select a job before adding a candidate.", type: "error" });
      return;
    }
    if (!candidateForm.fullName.trim() || !candidateForm.email.trim()) {
      setFeedback({ message: "Full name and email are required.", type: "error" });
      return;
    }
    setCandidateBusy(true);
    setFeedback({ message: "", type: "info" });
    try {
      const body = {
        jobId: selectedJobId,
        fullName: candidateForm.fullName.trim(),
        email: candidateForm.email.trim(),
        ...(candidateForm.phone.trim() ? { phone: candidateForm.phone.trim() } : {}),
        ...(candidateForm.skills.trim()
          ? { skills: candidateForm.skills.split(",").map((s) => s.trim()).filter(Boolean) }
          : {}),
        ...(candidateForm.experienceYears !== "" ? { experienceYears: Number(candidateForm.experienceYears) } : {})
      };
      await apiRequest("/candidates", { method: "POST", body: JSON.stringify(body) });
      setCandidateForm({ fullName: "", email: "", phone: "", skills: "", experienceYears: "" });
      await refreshCandidateData();
      setFeedback({ message: "Candidate added.", type: "success" });
    } catch (error) {
      // 409 = duplicate; surface the server's message.
      setFeedback({ message: error.message || "Could not add candidate.", type: "error" });
    } finally {
      setCandidateBusy(false);
    }
  };

  // Observation B: parse dropped resume files into editable drafts.
  const onResumeFilesSelected = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    if (!selectedJobId) {
      setFeedback({ message: "Select a job before uploading resumes.", type: "error" });
      return;
    }
    setResumeUploadBusy(true);
    setFeedback({ message: "", type: "info" });
    try {
      const formData = new FormData();
      files.forEach((f) => formData.append("files", f));
      const res = await apiUpload("/candidates/parse-resumes", formData);
      const drafts = (res.drafts || []).map((d) => ({
        fileName: d.fileName,
        error: d.error || "",
        include: !d.error,
        fullName: d.draft?.fullName || "",
        email: d.draft?.email || "",
        phone: d.draft?.phone || "",
        skills: (d.draft?.skills || []).join(", ")
      }));
      setResumeDrafts(drafts);
      setFeedback({
        message: `Parsed ${res.parsed}/${res.total} resume(s). Review and confirm below.`,
        type: res.parsed ? "success" : "error"
      });
    } catch (error) {
      setFeedback({ message: error.message || "Resume parsing failed.", type: "error" });
    } finally {
      setResumeUploadBusy(false);
    }
  };

  const updateDraft = (idx, patch) =>
    setResumeDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));

  const confirmResumeDrafts = async () => {
    const chosen = resumeDrafts.filter((d) => d.include && !d.error && d.fullName.trim() && d.email.trim());
    if (!chosen.length) {
      setFeedback({ message: "No complete drafts selected (need name + email).", type: "error" });
      return;
    }
    setResumeUploadBusy(true);
    try {
      const candidates = chosen.map((d) => ({
        jobId: selectedJobId,
        fullName: d.fullName.trim(),
        email: d.email.trim(),
        ...(d.phone.trim() ? { phone: d.phone.trim() } : {}),
        ...(d.skills.trim() ? { skills: d.skills.split(",").map((s) => s.trim()).filter(Boolean) } : {})
      }));
      const response = await apiRequest("/candidates/bulk-upload", {
        method: "POST",
        body: JSON.stringify({ candidates })
      });
      setBulkResult(response);
      setResumeDrafts([]);
      await refreshCandidateData();
      setFeedback({
        message: `Created ${response.created}, skipped ${response.skipped}.`,
        type: "success"
      });
    } catch (error) {
      setFeedback({ message: error.message || "Could not create candidates.", type: "error" });
    } finally {
      setResumeUploadBusy(false);
    }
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
      const candRes = await apiRequest("/candidates?limit=100").catch(() => ({ data: [] }));
      setCandidatesFlat(candRes?.data || []);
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
  const stuckCandidates = board.flatMap((column) =>
    (column.items || []).filter((item) => ["Interview", "Offer"].includes(column.stage)).map((item) => ({ ...item, stage: column.stage }))
  );

  return (
    <DashboardShell
      title="Recruiter dashboard"
      description="Run hiring from job creation through pipeline movement, interviews, offers, and recruiter follow-ups."
      primaryAction={{ label: "Create Job", href: "#jobs" }}
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard/recruiter" },
        { label: "Recruiter" }
      ]}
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
            Every candidate and interview must belong to a job. Create a job first, then select it in the recruitment assistant below.
          </p>
          {canManageJobs ? (
          <div className="mb-4 grid gap-2 md:grid-cols-2">
            <ValidatedInput placeholder="Job title" value={jobForm.title} onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })} />
            <ValidatedInput placeholder="Department (optional)" value={jobForm.department} onChange={(e) => setJobForm({ ...jobForm, department: e.target.value })} />
            <select
              aria-label="Client (optional)"
              className="rounded border border-slate-200 p-2 text-xs md:col-span-2"
              value={jobForm.clientId}
              onChange={(e) => setJobForm({ ...jobForm, clientId: e.target.value })}
            >
              <option value="">Client (optional)</option>
              {clients.map((c) => (
                <option key={c._id} value={c._id}>{c.name}</option>
              ))}
            </select>
            <div className="flex flex-wrap items-center gap-2 md:col-span-2">
              <button
                type="button"
                disabled={jdBusy || !canManageAts}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                onClick={generateJdForForm}
                title="Draft a job description from the title"
              >
                {jdBusy ? "Working…" : "Generate JD"}
              </button>
              <label className="cursor-pointer rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                Upload JD file
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.txt"
                  className="hidden"
                  disabled={jdBusy || !canManageAts}
                  onChange={(e) => onJdFile(e.target.files && e.target.files[0])}
                />
              </label>
              {jdFile ? <span className="text-xs text-slate-500">Attached: {jdFile.name}</span> : null}
            </div>
            <textarea
              className="md:col-span-2 min-h-[72px] rounded border border-slate-200 p-2 text-xs"
              placeholder="Job description (required) — type it, generate it, or upload a JD file"
              value={jobForm.description}
              onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })}
            />
            <button type="button" disabled={!canManageJobs} className="rounded bg-slate-900 p-2 text-xs text-white md:col-span-2 disabled:opacity-40" onClick={createJob}>
              Create job
            </button>
          </div>
          ) : (
            <p className="mb-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              You can view jobs and source candidates against them. Job creation and editing are managed by the HR Manager.
            </p>
          )}
          <ul className="max-h-40 space-y-2 overflow-y-auto text-xs">
            {jobs.map((j) => (
              <li key={j._id} className="rounded border border-slate-100 bg-slate-50/80 px-2 py-1">
                {editingJob && editingJob._id === j._id ? (
                  <div className="space-y-2 py-1">
                    <ValidatedInput
                      aria-label="Edit job title"
                      placeholder="Job title"
                      value={editingJob.title}
                      onChange={(e) => setEditingJob({ ...editingJob, title: e.target.value })}
                    />
                    <ValidatedInput
                      aria-label="Edit job department"
                      placeholder="Department"
                      value={editingJob.department}
                      onChange={(e) => setEditingJob({ ...editingJob, department: e.target.value })}
                    />
                    <select
                      aria-label="Job status"
                      className="w-full rounded border p-2 text-xs"
                      value={editingJob.status}
                      onChange={(e) => setEditingJob({ ...editingJob, status: e.target.value })}
                    >
                      {["Open", "Paused", "Closed"].map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <div className="flex gap-2">
                      <button type="button" className="rounded bg-slate-900 px-3 py-1 text-[11px] font-semibold text-white" onClick={saveJobEdit}>
                        Save
                      </button>
                      <button type="button" className="rounded border border-slate-300 px-3 py-1 text-[11px] font-semibold text-slate-700" onClick={() => setEditingJob(null)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium text-slate-800">
                        {j.title}
                        {j.status && j.status !== "Open" ? <span className="ml-2 text-[10px] uppercase text-slate-500">{j.status}</span> : null}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="font-mono text-[10px] text-slate-500">Job ID: {j._id}</span>
                        {canManageJobs ? (
                          <>
                            <button
                              type="button"
                              className="rounded border border-slate-300 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                              onClick={() => setEditingJob({ _id: j._id, title: j.title || "", department: j.department || "", status: j.status || "Open" })}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="rounded border border-indigo-300 px-2 py-0.5 text-[11px] font-semibold text-indigo-700"
                              onClick={() => openAssign(j)}
                            >
                              Assign
                            </button>
                            <button
                              type="button"
                              className="rounded border border-rose-300 px-2 py-0.5 text-[11px] font-semibold text-rose-700"
                              onClick={() => removeJob(j)}
                            >
                              Delete
                            </button>
                          </>
                        ) : null}
                      </span>
                    </div>
                    {j.assignedRecruiters?.length ? (
                      <p className="mt-1 text-[10px] text-slate-500">
                        Recruiters: {j.assignedRecruiters.map((r) => r.name).filter(Boolean).join(", ")}
                      </p>
                    ) : null}
                    {canManageJobs && assigningJobId === j._id ? (
                      <div className="mt-2 rounded border border-indigo-200 bg-indigo-50/60 p-2">
                        <p className="mb-1 text-[11px] font-semibold text-slate-700">Assign recruiters</p>
                        {recruiterOptions.length ? (
                          <div className="flex flex-wrap gap-2">
                            {recruiterOptions.map((r) => (
                              <label key={r._id} className="flex items-center gap-1 text-[11px] text-slate-700">
                                <input
                                  type="checkbox"
                                  checked={assignSel.includes(String(r._id))}
                                  onChange={() => toggleAssign(String(r._id))}
                                />
                                {r.name}
                              </label>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[11px] text-slate-500">No recruiters in this workspace yet.</p>
                        )}
                        <div className="mt-2 flex gap-2">
                          <button type="button" className="rounded bg-slate-900 px-3 py-1 text-[11px] font-semibold text-white" onClick={() => saveAssign(j._id)}>
                            Save
                          </button>
                          <button type="button" className="rounded border border-slate-300 px-3 py-1 text-[11px] font-semibold text-slate-700" onClick={() => setAssigningJobId(null)}>
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}
                {pendingJobDelete && pendingJobDelete.job._id === j._id ? (
                  <div className="mt-2 rounded border border-amber-300 bg-amber-50 p-2" role="alert">
                    <p className="text-[11px] text-amber-900">{pendingJobDelete.message}</p>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        className="rounded bg-rose-700 px-2 py-0.5 text-[11px] font-semibold text-white"
                        onClick={() => { const p = pendingJobDelete; setPendingJobDelete(null); removeJob(p.job, true); }}
                      >
                        Delete anyway
                      </button>
                      <button type="button" className="rounded border border-slate-300 px-2 py-0.5 text-[11px] font-semibold text-slate-700" onClick={() => setPendingJobDelete(null)}>
                        Keep job
                      </button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
            {!jobs.length ? <li className="text-slate-500">No jobs yet — create one above.</li> : null}
          </ul>
        </SectionBlock>

        {isRecruiter ? (
          <SectionBlock title="My assigned jobs" rightSlot={<span id="assigned-jobs" className="text-xs text-slate-500">Assigned to me</span>}>
            {myJobs.length ? (
              <ul className="space-y-2 text-xs">
                {myJobs.map((j) => (
                  <li key={j._id} className="flex flex-wrap items-baseline justify-between gap-2 rounded border border-slate-100 bg-slate-50/80 px-2 py-1">
                    <span className="font-medium text-slate-800">
                      {j.title}
                      {j.status && j.status !== "Open" ? <span className="ml-2 text-[10px] uppercase text-slate-500">{j.status}</span> : null}
                      {j.clientId?.name ? <span className="ml-2 text-[10px] text-slate-500">· {j.clientId.name}</span> : null}
                    </span>
                    <button
                      type="button"
                      className="rounded border border-slate-300 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                      onClick={() => setSelectedJobId(j._id)}
                    >
                      Source candidates
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">No jobs assigned to you yet. Your HR Manager assigns jobs to source for.</p>
            )}
          </SectionBlock>
        ) : null}

        <SectionBlock
          title="Recruitment assistant"
          rightSlot={<span className="text-xs text-slate-500">Job-aware AI</span>}
        >
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Step 1 — Select requirement</p>
              <label className="mt-2 block text-xs font-medium text-slate-700">Active job</label>
              <select
                aria-label="Job"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-sm"
                value={selectedJobId}
                onChange={(e) => setSelectedJobId(e.target.value)}
              >
                <option value="">Choose a job…</option>
                {jobs.map((j) => (
                  <option key={j._id} value={j._id}>
                    {j.title}
                  </option>
                ))}
              </select>
              {selectedJob ? (
                <p className="mt-2 text-xs text-slate-600">
                  Selected: <strong>{selectedJob.title}</strong>
                  {selectedJob.department ? ` · ${selectedJob.department}` : ""}
                </p>
              ) : (
                <p className="mt-2 text-xs text-amber-800">Create a job above, or pick one from the list to unlock assistant actions.</p>
              )}
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Step 2 — Actions</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!canManageAts || !selectedJob || assistantBusy === "screening"}
                  className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-medium text-white disabled:opacity-40"
                  onClick={runScreeningQuestions}
                >
                  {assistantBusy === "screening" ? "Working…" : "Screening questions"}
                </button>
                <button
                  type="button"
                  disabled={!canManageAts || !selectedJobId || assistantBusy === "rank"}
                  className="rounded-lg bg-indigo-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-40"
                  onClick={runRankCandidates}
                >
                  {assistantBusy === "rank" ? "Ranking…" : "Rank saved candidates"}
                </button>
              </div>
            </div>

            <div className="grid gap-4">
              <div>
                <p className="text-xs font-semibold text-slate-700">Screening questions</p>
                <div className="mt-2 max-h-64 space-y-3 overflow-auto rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
                  {screeningItems.length ? (
                    screeningItems.map((item, idx) => (
                      <div key={idx} className="border-b border-slate-100 pb-2 last:border-0">
                        <p className="font-medium text-slate-900">{item.question}</p>
                        {Array.isArray(item.expectedAnswerPoints) && item.expectedAnswerPoints.length ? (
                          <ul className="mt-1 list-disc pl-4 text-slate-600">
                            {item.expectedAnswerPoints.map((pt, i) => (
                              <li key={i}>{pt}</li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    ))
                  ) : questions.length ? (
                    <ul className="list-disc space-y-1 pl-4">
                      {questions.map((q) => (
                        <li key={q}>{q}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-slate-500">Run “Screening questions” after selecting a job.</p>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-sm font-semibold text-slate-900">Candidate ranking (saved applicants for this job)</p>
              <p className="mt-1 text-xs text-slate-600">Uses the existing AI scoring service and updates stored candidate scores.</p>
              {!rankRows.length ? (
                <p className="mt-3 text-xs text-slate-500">No ranking yet. Select a job with candidates and run “Rank saved candidates”.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {rankRows.map((row) => (
                    <li key={row.id} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-medium text-slate-900">{row.name}</span>
                        <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-semibold text-indigo-800">Score: {row.score}</span>
                      </div>
                      <p className="mt-1 text-slate-600">{row.rationale?.explanation || "—"}</p>
                      {Array.isArray(row.rationale?.strengths) && row.rationale.strengths.length ? (
                        <p className="mt-1 text-emerald-800">
                          <span className="font-semibold">Matched / strengths:</span> {row.rationale.strengths.join(", ")}
                        </p>
                      ) : null}
                      {Array.isArray(row.rationale?.gaps) && row.rationale.gaps.length ? (
                        <p className="mt-1 text-rose-800">
                          <span className="font-semibold">Gaps:</span> {row.rationale.gaps.join(", ")}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 p-4">
              <p className="text-sm font-semibold text-slate-900">Optional — local resume vs job</p>
              <p className="mt-1 text-xs text-slate-600">
                Upload a plain-text or extractable resume file. We parse it with the existing resume parser and score it against the selected job (nothing is saved as a candidate unless you add them separately).
              </p>
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600">Years experience (optional override)</label>
                  <input
                    className="mt-1 w-28 rounded border border-slate-200 p-2 text-xs"
                    value={resumeYears}
                    onChange={(e) => setResumeYears(e.target.value)}
                    placeholder="e.g. 5"
                  />
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs font-medium text-slate-800 ring-1 ring-slate-200">
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                    className="hidden"
                    onChange={onResumeFile}
                    disabled={!selectedJobId || Boolean(assistantBusy)}
                  />
                  {assistantBusy === "resume" ? "Parsing…" : "Upload resume (PDF, Word, or TXT)"}
                </label>
              </div>
              {resumeMatch ? (
                <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
                  <p className="font-semibold text-slate-900">
                    {resumeMatch.parsed?.fullName || "Candidate"} — score {resumeMatch.score}
                  </p>
                  <p className="mt-2">{resumeMatch.rationale?.explanation}</p>
                  <p className="mt-2">
                    <span className="font-semibold">Skills from file:</span> {(resumeMatch.parsed?.skills || []).join(", ") || "—"}
                  </p>
                  <p className="mt-1">
                    <span className="font-semibold">Keyword overlap:</span> {(resumeMatch.rationale?.matchedKeywords || []).join(", ") || "—"}
                  </p>
                  {Array.isArray(resumeMatch.rationale?.gaps) && resumeMatch.rationale.gaps.length ? (
                    <p className="mt-1 text-rose-800">
                      <span className="font-semibold">Missing / gaps:</span> {resumeMatch.rationale.gaps.join(", ")}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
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

        <div className="grid gap-4 xl:grid-cols-2">
          <SectionBlock title="Interview Scheduling System" rightSlot={<span id="interviews" className="text-xs text-slate-500">Today and upcoming</span>}>
            <ActionListSection
              formSlot={
                <div className="grid gap-2 md:grid-cols-2">
                  <ValidatedInput placeholder="Candidate ID" value={interviewForm.candidateId} error={interviewErrors.candidateId} onChange={(e) => setInterviewForm({ ...interviewForm, candidateId: e.target.value })} />
                  <ValidatedInput placeholder="Job ID" value={interviewForm.jobId} error={interviewErrors.jobId} onChange={(e) => setInterviewForm({ ...interviewForm, jobId: e.target.value })} />
                  <ValidatedInput placeholder="Interviewer User ID" value={interviewForm.interviewerId} error={interviewErrors.interviewerId} onChange={(e) => setInterviewForm({ ...interviewForm, interviewerId: e.target.value })} />
                  <ValidatedInput type="datetime-local" aria-label="Interview date and time" value={interviewForm.scheduledAt} error={interviewErrors.scheduledAt} onChange={(e) => setInterviewForm({ ...interviewForm, scheduledAt: e.target.value })} />
                  <ValidatedInput placeholder="Meeting Link" value={interviewForm.meetingLink} onChange={(e) => setInterviewForm({ ...interviewForm, meetingLink: e.target.value })} />
                  <button disabled={!canManageAts} className="rounded bg-slate-900 p-2 text-xs text-white disabled:opacity-40" onClick={createInterview}>
                    Schedule Interview
                  </button>
                </div>
              }
              searchValue={interviewSearch}
              onSearchChange={(e) => {
                setInterviewPage(1);
                setInterviewSearch(e.target.value);
              }}
              searchPlaceholder="Search interviews…"
              items={pagedInterviews}
              page={interviewPage}
              pageSize={pageSize}
              onPrev={() => setInterviewPage((p) => Math.max(1, p - 1))}
              onNext={() => setInterviewPage((p) => p + 1)}
              renderItem={(item) => (
                <div key={item._id} className="flex items-center justify-between rounded border p-2 text-xs">
                  <span>
                    {item.candidateId?.fullName || item.candidateId} - {item.status}
                  </span>
                  <div className="space-x-2">
                    <button disabled={!canManageAts} className="rounded bg-emerald-700 px-2 py-1 text-white disabled:opacity-40" onClick={() => markInterviewStatus(item._id, "Completed")}>
                      Complete
                    </button>
                    <button disabled={!canManageAts} className="rounded bg-rose-700 px-2 py-1 text-white disabled:opacity-40" onClick={() => markInterviewStatus(item._id, "Cancelled")}>
                      Cancel
                    </button>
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
                  <ValidatedInput type="date" aria-label="Joining date" value={offerForm.joiningDate} error={offerErrors.joiningDate} onChange={(e) => setOfferForm({ ...offerForm, joiningDate: e.target.value })} />
                  <textarea className="rounded border p-2 text-xs md:col-span-2" placeholder="Offer content" value={offerForm.content} onChange={(e) => setOfferForm({ ...offerForm, content: e.target.value })} />
                  <button disabled={!canManageAts} className="rounded bg-slate-900 p-2 text-xs text-white md:col-span-2 disabled:opacity-40" onClick={createOffer}>
                    {role === "Admin" ? "Generate Offer Letter" : "Request Offer (HR → Admin)"}
                  </button>
                </div>
              }
              searchValue={offerSearch}
              onSearchChange={(e) => {
                setOfferPage(1);
                setOfferSearch(e.target.value);
              }}
              searchPlaceholder="Search offers…"
              items={pagedOffers}
              page={offerPage}
              pageSize={pageSize}
              onPrev={() => setOfferPage((p) => Math.max(1, p - 1))}
              onNext={() => setOfferPage((p) => p + 1)}
              renderItem={(item) => (
                <div key={item._id} className="flex items-center justify-between rounded border p-2 text-xs">
                  <span>
                    {item.candidateId?.fullName || item.candidateId} - {item.status}
                  </span>
                  <div className="space-x-2">
                    <button disabled={!canManageAts} className="rounded bg-blue-700 px-2 py-1 text-white disabled:opacity-40" onClick={() => markOfferStatus(item._id, "Sent")}>
                      Send
                    </button>
                    <button disabled={!canManageAts} className="rounded bg-emerald-700 px-2 py-1 text-white disabled:opacity-40" onClick={() => markOfferStatus(item._id, "Accepted")}>
                      Accept
                    </button>
                    <button disabled={!canManageAts} className="rounded bg-rose-700 px-2 py-1 text-white disabled:opacity-40" onClick={() => markOfferStatus(item._id, "Declined")}>
                      Decline
                    </button>
                    <button className="rounded border border-slate-300 px-2 py-1 text-slate-700" onClick={() => downloadOfferPdf(item._id)}>
                      PDF
                    </button>
                  </div>
                </div>
              )}
              emptyMessage="No offers found."
            />
          </SectionBlock>
        </div>

        <SectionBlock
          title="Add candidate"
          rightSlot={<span id="candidates" className="text-xs text-slate-500">Manual intake</span>}
        >
          <p className="mb-3 text-xs text-slate-500">
            Adds one candidate to <strong>{selectedJob ? selectedJob.title : "the selected job"}</strong>. Choose a job in
            the AI Assistant section above.
          </p>
          <div className="grid gap-2 md:grid-cols-2">
            <input
              className="rounded border p-2 text-xs"
              placeholder="Full name *"
              value={candidateForm.fullName}
              onChange={(e) => setCandidateForm({ ...candidateForm, fullName: e.target.value })}
            />
            <input
              className="rounded border p-2 text-xs"
              type="email"
              placeholder="Email *"
              value={candidateForm.email}
              onChange={(e) => setCandidateForm({ ...candidateForm, email: e.target.value })}
            />
            <input
              className="rounded border p-2 text-xs"
              placeholder="Phone"
              value={candidateForm.phone}
              onChange={(e) => setCandidateForm({ ...candidateForm, phone: e.target.value })}
            />
            <input
              className="rounded border p-2 text-xs"
              type="number"
              min="0"
              placeholder="Experience (years)"
              value={candidateForm.experienceYears}
              onChange={(e) => setCandidateForm({ ...candidateForm, experienceYears: e.target.value })}
            />
            <input
              className="rounded border p-2 text-xs md:col-span-2"
              placeholder="Skills (comma separated)"
              value={candidateForm.skills}
              onChange={(e) => setCandidateForm({ ...candidateForm, skills: e.target.value })}
            />
          </div>
          <button
            disabled={!canManageAts || !selectedJobId || candidateBusy}
            className="mt-3 rounded bg-slate-900 px-3 py-1 text-xs text-white disabled:opacity-40"
            onClick={createCandidateManual}
          >
            {candidateBusy ? "Adding…" : "Add candidate"}
          </button>
        </SectionBlock>

        <SectionBlock
          title="Bulk resume upload"
          rightSlot={<span className="text-xs text-slate-500">PDF / Word / TXT → candidates</span>}
        >
          <p className="mb-3 text-xs text-slate-500">
            Upload up to 20 resumes at once. We extract the details for you to review before creating candidates against{" "}
            <strong>{selectedJob ? selectedJob.title : "the selected job"}</strong>.
          </p>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs font-medium text-slate-800 ring-1 ring-slate-200">
            <input
              type="file"
              multiple
              accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
              className="hidden"
              onChange={onResumeFilesSelected}
              disabled={!canManageAts || !selectedJobId || resumeUploadBusy}
            />
            {resumeUploadBusy ? "Working…" : "Select resume files"}
          </label>

          {resumeDrafts.length ? (
            <div className="mt-4 space-y-2">
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-2 py-2">Use</th>
                      <th className="px-2 py-2">File</th>
                      <th className="px-2 py-2">Name</th>
                      <th className="px-2 py-2">Email</th>
                      <th className="px-2 py-2">Phone</th>
                      <th className="px-2 py-2">Skills</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resumeDrafts.map((d, idx) => (
                      <tr key={`${d.fileName}-${idx}`} className="border-t border-slate-100">
                        <td className="px-2 py-2">
                          <input
                            type="checkbox"
                            checked={d.include}
                            disabled={Boolean(d.error)}
                            onChange={(e) => updateDraft(idx, { include: e.target.checked })}
                          />
                        </td>
                        <td className="px-2 py-2 font-mono text-[11px] text-slate-500">{d.fileName}</td>
                        {d.error ? (
                          <td className="px-2 py-2 text-rose-600" colSpan={4}>
                            {d.error}
                          </td>
                        ) : (
                          <>
                            <td className="px-2 py-2">
                              <input
                                className="w-28 rounded border p-1"
                                value={d.fullName}
                                onChange={(e) => updateDraft(idx, { fullName: e.target.value })}
                              />
                            </td>
                            <td className="px-2 py-2">
                              <input
                                className="w-40 rounded border p-1"
                                value={d.email}
                                onChange={(e) => updateDraft(idx, { email: e.target.value })}
                              />
                            </td>
                            <td className="px-2 py-2">
                              <input
                                className="w-28 rounded border p-1"
                                value={d.phone}
                                onChange={(e) => updateDraft(idx, { phone: e.target.value })}
                              />
                            </td>
                            <td className="px-2 py-2">
                              <input
                                className="w-40 rounded border p-1"
                                value={d.skills}
                                onChange={(e) => updateDraft(idx, { skills: e.target.value })}
                              />
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center gap-2">
                <button
                  disabled={!canManageAts || resumeUploadBusy}
                  className="rounded bg-emerald-700 px-3 py-1 text-xs text-white disabled:opacity-40"
                  onClick={confirmResumeDrafts}
                >
                  {resumeUploadBusy ? "Creating…" : "Create selected candidates"}
                </button>
                <button
                  className="rounded border px-3 py-1 text-xs text-slate-600"
                  onClick={() => setResumeDrafts([])}
                >
                  Discard
                </button>
              </div>
            </div>
          ) : null}
        </SectionBlock>

        <SectionBlock title="Bulk candidate upload (JSON)" rightSlot={<span className="text-xs text-slate-500">Advanced</span>}>
          <textarea aria-label="Bulk candidate JSON" className="h-40 w-full rounded border p-2 text-xs" value={bulkRaw} onChange={(e) => setBulkRaw(e.target.value)} />
          <div className="mt-2 flex items-center gap-2">
            <button disabled={!canManageAts} className="rounded bg-slate-900 px-3 py-1 text-xs text-white disabled:opacity-40" onClick={runBulkUpload}>
              Upload
            </button>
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
