"use client";

import { useEffect, useState } from "react";
import DashboardShell from "@/components/DashboardShell";
import SectionBlock from "@/components/SectionBlock";
import InfoCard from "@/components/InfoCard";
import FeedbackBanner from "@/components/FeedbackBanner";
import { apiRequest, apiDownloadBlob } from "@/lib/api";

function BarRow({ label, count, max }) {
  const width = max ? Math.max(2, Math.round((count / max) * 100)) : 0;
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-28 shrink-0 text-slate-600">{label}</span>
      <div className="h-4 flex-1 overflow-hidden rounded bg-slate-100">
        <div className="h-full rounded bg-indigo-500" style={{ width: `${width}%` }} />
      </div>
      <span className="w-10 text-right font-medium text-slate-700">{count}</span>
    </div>
  );
}

export default function ReportsPage() {
  const [metrics, setMetrics] = useState(null);
  const [funnel, setFunnel] = useState(null);
  const [attrition, setAttrition] = useState(null);
  const [headcount, setHeadcount] = useState(null);
  const [offers, setOffers] = useState(null);
  const [recruiterPerf, setRecruiterPerf] = useState(null);
  const [feedback, setFeedback] = useState({ message: "", type: "info" });

  useEffect(() => {
    (async () => {
      try {
        const [m, f, a, h, o, rp] = await Promise.all([
          apiRequest("/reports/metrics"),
          apiRequest("/reports/recruitment-funnel"),
          apiRequest("/reports/attrition"),
          apiRequest("/reports/headcount"),
          apiRequest("/reports/offers"),
          apiRequest("/reports/recruiter-performance")
        ]);
        setMetrics(m);
        setFunnel(f);
        setAttrition(a);
        setHeadcount(h);
        setOffers(o);
        setRecruiterPerf(rp);
      } catch (e) {
        setFeedback({ message: e.message, type: "error" });
      }
    })();
  }, []);

  const downloadCsv = async (path, name) => {
    try {
      // Was reading localStorage.getItem("token"), left over from before the
      // access token moved into memory (TOS-013). That returned null, so every
      // export went out unauthenticated and 401'd (P1-003). apiDownloadBlob
      // attaches the in-memory token and re-tries once after a silent refresh.
      const blob = await apiDownloadBlob(`${path}?format=csv`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setFeedback({ message: e.message || "Export failed", type: "error" });
    }
  };

  const funnelMax = funnel ? Math.max(1, ...funnel.rows.map((r) => r.count)) : 1;
  const headMax = headcount ? Math.max(1, ...headcount.rows.map((r) => r.count)) : 1;

  return (
    <DashboardShell
      title="Reports & analytics"
      description="Recruiting and HR metrics with exportable registers."
      allowedRoles={["Admin", "HR", "Recruiter"]}
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/admin" }, { label: "Reports" }]}
    >
      <div className="space-y-6">
        <FeedbackBanner message={feedback.message} type={feedback.type} />

        {metrics ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <InfoCard title="Avg time-to-hire" value={metrics.avgTimeToHireDays == null ? "—" : `${metrics.avgTimeToHireDays}d`} subtitle={`${metrics.hiresCounted} hire(s)`} />
            <InfoCard title="Offer acceptance" value={`${metrics.offerAcceptanceRate}%`} subtitle="Accepted / decided" />
            <InfoCard title="Attrition" value={`${metrics.attritionRate}%`} subtitle={`${metrics.exitedCount} exited`} />
            <InfoCard title="Active headcount" value={metrics.activeHeadcount} subtitle="Current employees" />
          </div>
        ) : null}

        <div id="recruiter-performance">
          <SectionBlock
            title="Recruiter performance"
            rightSlot={<button className="text-xs font-semibold text-indigo-600" onClick={() => downloadCsv("/reports/recruiter-performance", "recruiter-performance.csv")}>Export CSV</button>}
          >
            {recruiterPerf ? (
              recruiterPerf.rows.length ? (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-xs">
                    <thead className="text-slate-500">
                      <tr>
                        <th scope="col" className="py-1 pr-4 font-semibold">Recruiter</th>
                        <th scope="col" className="py-1 pr-4 text-right font-semibold">Added</th>
                        <th scope="col" className="py-1 pr-4 text-right font-semibold">Active</th>
                        <th scope="col" className="py-1 pr-4 text-right font-semibold">Offers</th>
                        <th scope="col" className="py-1 pr-4 text-right font-semibold">Hired</th>
                        <th scope="col" className="py-1 text-right font-semibold">Conv %</th>
                      </tr>
                    </thead>
                    <tbody className="text-slate-700">
                      {recruiterPerf.rows.map((r) => (
                        <tr key={r.recruiterId} className="border-t border-slate-100">
                          <td className="py-1 pr-4">{r.recruiterName}</td>
                          <td className="py-1 pr-4 text-right">{r.candidatesAdded}</td>
                          <td className="py-1 pr-4 text-right">{r.activePipeline}</td>
                          <td className="py-1 pr-4 text-right">{r.offers}</td>
                          <td className="py-1 pr-4 text-right">{r.hired}</td>
                          <td className="py-1 text-right font-medium">{r.conversionRate}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {recruiterPerf.scope === "self" ? (
                    <p className="pt-2 text-xs text-slate-500">Showing your own performance.</p>
                  ) : null}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No sourced candidates attributed yet.</p>
              )
            ) : (
              <p className="text-xs text-slate-500">Loading…</p>
            )}
          </SectionBlock>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <SectionBlock
            title="Recruitment funnel"
            rightSlot={<button className="text-xs font-semibold text-indigo-600" onClick={() => downloadCsv("/reports/recruitment-funnel", "recruitment-funnel.csv")}>Export CSV</button>}
          >
            {funnel ? (
              <div className="space-y-2">
                {funnel.rows.map((r) => (
                  <BarRow key={r.stage} label={r.stage} count={r.count} max={funnelMax} />
                ))}
                <p className="pt-2 text-xs text-slate-500">Apply→Hire conversion: {funnel.applyToHireRate}%</p>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Loading…</p>
            )}
          </SectionBlock>

          <SectionBlock
            title="Headcount by department"
            rightSlot={<button className="text-xs font-semibold text-indigo-600" onClick={() => downloadCsv("/reports/headcount", "headcount.csv")}>Export CSV</button>}
          >
            {headcount ? (
              <div className="space-y-2">
                {headcount.rows.length ? (
                  headcount.rows.map((r) => <BarRow key={r.department} label={r.department} count={r.count} max={headMax} />)
                ) : (
                  <p className="text-xs text-slate-500">No employees yet.</p>
                )}
                <p className="pt-2 text-xs text-slate-500">
                  By type: {Object.entries(headcount.byEmploymentType || {}).map(([k, v]) => `${k}: ${v}`).join(" · ") || "—"}
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Loading…</p>
            )}
          </SectionBlock>
        </div>

        <SectionBlock
          title="Attrition"
          rightSlot={<button className="text-xs font-semibold text-indigo-600" onClick={() => downloadCsv("/reports/attrition", "attrition.csv")}>Export CSV</button>}
        >
          {attrition ? (
            <div className="text-xs text-slate-600">
              <p>Active: <strong>{attrition.active}</strong> · Exited: <strong>{attrition.exited}</strong> · Attrition rate: <strong>{attrition.attritionRate}%</strong></p>
              {attrition.rows.length ? (
                <ul className="mt-2 space-y-1">
                  {attrition.rows.map((r) => (
                    <li key={r.exitType}>{r.exitType}: {r.count}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-slate-500">No exits recorded.</p>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500">Loading…</p>
          )}
        </SectionBlock>

        <SectionBlock
          title="Offers"
          rightSlot={<button className="text-xs font-semibold text-indigo-600" onClick={() => downloadCsv("/reports/offers", "offers.csv")}>Export CSV</button>}
        >
          {offers ? (
            <div className="text-xs text-slate-600">
              <p>Decided: <strong>{offers.decided}</strong> · Acceptance rate: <strong>{offers.acceptanceRate}%</strong></p>
              {offers.rows?.length ? (
                <ul className="mt-2 space-y-1">
                  {offers.rows.map((r) => (
                    <li key={r.status}>{r.status}: {r.count}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-slate-500">No offers recorded.</p>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500">Loading…</p>
          )}
        </SectionBlock>
      </div>
    </DashboardShell>
  );
}
