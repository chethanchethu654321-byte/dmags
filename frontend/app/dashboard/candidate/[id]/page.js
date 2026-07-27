"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import DashboardShell from "@/components/DashboardShell";
import { apiRequest } from "@/lib/api";

const stageColor = {
  Applied: "bg-slate-100 text-slate-700",
  Screening: "bg-sky-100 text-sky-700",
  Interview: "bg-amber-100 text-amber-800",
  Offer: "bg-indigo-100 text-indigo-700",
  Hired: "bg-emerald-100 text-emerald-700",
  Rejected: "bg-rose-100 text-rose-700"
};

const fmt = (d) => (d ? new Date(d).toLocaleString() : "—");

export default function CandidateProfilePage() {
  const params = useParams();
  const router = useRouter();
  const id = params?.id;
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await apiRequest(`/candidates/${id}`));
    } catch (e) {
      setError(e.message || "Could not load candidate.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (id) load();
  }, [id, load]);

  const c = data?.candidate;

  return (
    <DashboardShell
      title={c ? c.fullName : "Candidate"}
      description="Full candidate timeline: stage history, interviews, and offers."
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard/recruiter" },
        { label: "Candidates", href: "/dashboard/recruiter#candidates" },
        { label: c ? c.fullName : "Candidate" }
      ]}
      allowedRoles={["Admin", "HR", "Recruiter"]}
    >
      <div className="space-y-6">
        <button onClick={() => router.back()} className="text-sm font-semibold text-indigo-600 hover:text-indigo-500">
          ← Back
        </button>

        {loading ? <p className="text-sm text-slate-500">Loading candidate…</p> : null}
        {error ? (
          <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>
        ) : null}

        {c ? (
          <>
            <div className="card grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Candidate</p>
                <p className="text-lg font-semibold text-slate-900">{c.fullName}</p>
                <p className="text-sm text-slate-600">{c.email}</p>
                {c.phone ? <p className="text-sm text-slate-600">{c.phone}</p> : null}
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Status</p>
                <span className={`mt-1 inline-block rounded-full px-3 py-1 text-xs font-semibold ${stageColor[c.stage] || "bg-slate-100 text-slate-700"}`}>
                  {c.stage}
                </span>
                <p className="mt-2 text-sm text-slate-600">
                  Applied for: <span className="font-medium">{c.jobId?.title || "—"}</span>
                </p>
                <p className="text-sm text-slate-600">
                  Sourced by: <span className="font-medium">{c.sourcedBy?.name || "—"}</span>
                </p>
                <p className="text-sm text-slate-600">
                  Fit score: <span className="font-medium">{c.aiScore ?? "—"}</span> · Experience:{" "}
                  {c.experienceYears ?? 0} yr
                </p>
              </div>
              {Array.isArray(c.skills) && c.skills.length ? (
                <div className="sm:col-span-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Skills</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {c.skills.map((s) => (
                      <span key={s} className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            <section className="card">
              <h2 className="text-base font-semibold text-slate-900">Stage history</h2>
              {data.timeline.length ? (
                <ol className="mt-3 space-y-3">
                  {data.timeline.map((t) => (
                    <li key={t._id} className="flex items-start gap-3 text-sm">
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-indigo-400" />
                      <div>
                        <p className="text-slate-800">
                          <span className="font-medium">{t.fromStage}</span> → <span className="font-medium">{t.toStage}</span>
                        </p>
                        {t.note ? <p className="text-slate-500">{t.note}</p> : null}
                        <p className="text-xs text-slate-500">{fmt(t.createdAt)}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-2 text-sm text-slate-500">No stage changes recorded yet.</p>
              )}
            </section>

            <section className="card">
              <h2 className="text-base font-semibold text-slate-900">Interviews</h2>
              {data.interviews.length ? (
                <div className="mt-3 space-y-2">
                  {data.interviews.map((iv) => (
                    <div key={iv._id} className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-sm">
                      <p className="text-slate-800">
                        {fmt(iv.scheduledAt)} · <span className="font-medium">{iv.status}</span> · {iv.mode}
                      </p>
                      <p className="text-xs text-slate-500">
                        Interviewer: {iv.interviewerId?.name || "—"} · {iv.durationMinutes} min
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-sm text-slate-500">No interviews scheduled.</p>
              )}
            </section>

            <section className="card">
              <h2 className="text-base font-semibold text-slate-900">Offers</h2>
              {data.offers.length ? (
                <div className="mt-3 space-y-2">
                  {data.offers.map((o) => (
                    <div key={o._id} className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-sm">
                      <p className="text-slate-800">
                        {o.offeredRole} · <span className="font-medium">{o.status}</span> · CTC {o.ctc}
                      </p>
                      <p className="text-xs text-slate-500">
                        Joining: {o.joiningDate ? new Date(o.joiningDate).toLocaleDateString() : "—"} · Created{" "}
                        {fmt(o.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-sm text-slate-500">No offers issued.</p>
              )}
            </section>
          </>
        ) : null}
      </div>
    </DashboardShell>
  );
}
