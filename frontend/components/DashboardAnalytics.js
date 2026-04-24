"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import InfoCard from "@/components/InfoCard";

export default function DashboardAnalytics() {
  const [data, setData] = useState(null);

  useEffect(() => {
    let isMounted = true;
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - 90);
    const qs = `?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
    apiRequest(`/analytics/dashboard${qs}`)
      .then((response) => {
        if (isMounted) setData(response);
      })
      .catch(() => {
        if (isMounted) setData(null);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  if (!data) {
    return <p className="text-sm text-slate-500">Analytics unavailable or loading...</p>;
  }

  return (
    <div className="space-y-2">
      {data.meta?.dateRangeApplied ? (
        <p className="text-xs text-slate-500">Analytics filtered: last 90 days (excluding headcount). {data.meta.headcountDefinition}</p>
      ) : null}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      <InfoCard title="Headcount" value={data.headcount || 0} />
      <InfoCard
        title="Candidate Stages"
        value={(data.candidateStages || []).reduce((sum, row) => sum + row.count, 0)}
        subtitle="Total tracked candidates"
      />
      <InfoCard
        title="Leave Requests"
        value={(data.leaveStatus || []).reduce((sum, row) => sum + row.count, 0)}
        subtitle="All statuses"
      />
      <InfoCard
        title="Reimbursement Amount"
        value={(data.reimbursementStatus || []).reduce((sum, row) => sum + row.amount, 0)}
        subtitle="Aggregated amount"
      />
      </div>
    </div>
  );
}
