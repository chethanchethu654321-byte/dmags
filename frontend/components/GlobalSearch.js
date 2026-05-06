"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { asApiList } from "@/lib/apiList";

function useDebouncedValue(value, delay) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

async function safeApi(path) {
  try {
    return await apiRequest(path);
  } catch {
    return null;
  }
}

function normalizeText(...parts) {
  return parts
    .filter(Boolean)
    .map((p) => String(p))
    .join(" ")
    .toLowerCase();
}

export default function GlobalSearch({ role }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const debounced = useDebouncedValue(query.trim(), 320);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState([]);
  const panelRef = useRef(null);

  const canHrData = role === "Admin" || role === "HR";
  const canRecruit = role === "Admin" || role === "HR" || role === "Recruiter";
  const isEmployee = role === "Employee";

  const runSearch = useCallback(
    async (q) => {
      if (q.length < 2) {
        setResults([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      const needle = q.toLowerCase();
      const matches = (hay) => normalizeText(hay).includes(needle);

      const collected = [];

      if (canHrData || isEmployee) {
        const empRes = await safeApi("/employees?limit=50");
        const emps = empRes?.data || [];
        for (const row of emps) {
          const label = row.userId?.name || row.employeeCode || "Employee";
          const sub = [row.employeeCode, row.userId?.email, row.designation, row.department].filter(Boolean).join(" · ");
          if (matches(label) || matches(sub)) {
            collected.push({
              id: `emp-${row._id}`,
              type: "Employee",
              label,
              sub,
              href: canHrData ? "/dashboard/hr#employee-directory" : "/dashboard/employee#profile"
            });
          }
        }
      }

      if (canRecruit) {
        const [candRes, jobsRes, intRes] = await Promise.all([
          safeApi("/candidates?limit=50"),
          safeApi("/jobs?limit=50"),
          safeApi("/interviews?limit=50")
        ]);
        const cands = candRes?.data || [];
        for (const row of cands) {
          const jobTitle = row.jobId?.title || "";
          const sub = [row.email, row.stage, jobTitle].filter(Boolean).join(" · ");
          if (matches(row.fullName) || matches(sub)) {
            collected.push({
              id: `cand-${row._id}`,
              type: "Candidate",
              label: row.fullName || "Candidate",
              sub,
              href: "/dashboard/recruiter#candidates"
            });
          }
        }
        const jobs = jobsRes?.data || [];
        for (const row of jobs) {
          const sub = [row.department, row.status].filter(Boolean).join(" · ");
          if (matches(row.title) || matches(sub)) {
            collected.push({
              id: `job-${row._id}`,
              type: "Job",
              label: row.title || "Job",
              sub: sub || "Open requisition",
              href: "/dashboard/recruiter#jobs"
            });
          }
        }
        const ints = asApiList(intRes);
        for (const row of ints) {
          const name = row.candidateId?.fullName || String(row.candidateId || "");
          const sub = [row.status, row.jobId?.title].filter(Boolean).join(" · ");
          if (matches(name) || matches(sub)) {
            collected.push({
              id: `int-${row._id}`,
              type: "Interview",
              label: name || "Interview",
              sub: sub || "Scheduled",
              href: "/dashboard/recruiter#interviews"
            });
          }
        }
      }

      if (canHrData) {
        const [payRes, leaveRes, reimRes] = await Promise.all([
          safeApi("/payroll?limit=50"),
          safeApi("/leaves?limit=50"),
          safeApi("/reimbursements?limit=50")
        ]);
        const pays = payRes?.data || [];
        for (const row of pays) {
          const name = row.employeeId?.userId?.name || "";
          const sub = [row.month, row.status].filter(Boolean).join(" · ");
          if (matches(name) || matches(sub)) {
            collected.push({
              id: `pay-${row._id}`,
              type: "Payroll",
              label: name || "Payroll entry",
              sub: sub || "Payroll",
              href: "/dashboard/hr#payroll"
            });
          }
        }
        const leaves = leaveRes?.data || [];
        for (const row of leaves) {
          const name = row.employeeId?.userId?.name || "";
          const sub = [row.leaveType, row.status].filter(Boolean).join(" · ");
          if (matches(name) || matches(sub)) {
            collected.push({
              id: `leave-${row._id}`,
              type: "Leave",
              label: `${name || "Leave"} request`,
              sub,
              href: "/dashboard/hr#leaves"
            });
          }
        }
        const reims = asApiList(reimRes);
        for (const row of reims) {
          const sub = [row.title, row.status, String(row.amount)].filter(Boolean).join(" · ");
          if (matches(row.title) || matches(sub)) {
            collected.push({
              id: `reim-${row._id}`,
              type: "Reimbursement",
              label: row.title || "Reimbursement",
              sub,
              href: "/dashboard/hr#reimbursements"
            });
          }
        }
      }

      if (isEmployee) {
        const [leaveRes, reimRes, payRes] = await Promise.all([
          safeApi("/leaves?limit=50"),
          safeApi("/reimbursements?limit=50"),
          safeApi("/payroll?limit=50")
        ]);
        const leaves = leaveRes?.data || [];
        for (const row of leaves) {
          const sub = [row.leaveType, row.status].filter(Boolean).join(" · ");
          if (matches(sub)) {
            collected.push({
              id: `leave-${row._id}`,
              type: "Leave",
              label: "My leave request",
              sub,
              href: "/dashboard/employee#leaves"
            });
          }
        }
        const reims = asApiList(reimRes);
        for (const row of reims) {
          const sub = [row.title, row.status].filter(Boolean).join(" · ");
          if (matches(row.title) || matches(sub)) {
            collected.push({
              id: `reim-${row._id}`,
              type: "Reimbursement",
              label: row.title || "My reimbursement",
              sub,
              href: "/dashboard/employee#reimbursements"
            });
          }
        }
        const pays = payRes?.data || [];
        for (const row of pays) {
          const sub = [row.month, row.status].filter(Boolean).join(" · ");
          if (matches(sub)) {
            collected.push({
              id: `pay-${row._id}`,
              type: "Payslip",
              label: "My payslip",
              sub,
              href: "/dashboard/employee#payslips"
            });
          }
        }
      }

      setResults(collected.slice(0, 24));
      setLoading(false);
    },
    [canHrData, canRecruit, isEmployee]
  );

  useEffect(() => {
    if (!open) return;
    runSearch(debounced);
  }, [debounced, open, runSearch]);

  useEffect(() => {
    const onDoc = (e) => {
      if (!panelRef.current) return;
      if (!panelRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const placeholder = useMemo(() => {
    if (isEmployee) return "Search my records…";
    if (canRecruit && !canHrData) return "Search jobs, candidates, interviews…";
    return "Search people, hiring, payroll, leaves…";
  }, [canHrData, canRecruit, isEmployee]);

  return (
    <div className="relative w-full min-w-[12rem] max-w-md" ref={panelRef}>
      <input
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        aria-label="Workspace search"
        autoComplete="off"
      />
      {open && query.trim().length >= 2 ? (
        <div className="absolute right-0 z-50 mt-2 max-h-80 w-[min(100vw-2rem,22rem)] overflow-auto rounded-2xl border border-slate-200 bg-white py-2 shadow-lg">
          {loading ? (
            <p className="px-4 py-3 text-sm text-slate-500">Searching…</p>
          ) : results.length ? (
            <ul className="divide-y divide-slate-100">
              {results.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    className="block px-4 py-2.5 text-left hover:bg-slate-50"
                    onClick={() => setOpen(false)}
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">{item.type}</p>
                    <p className="text-sm font-medium text-slate-900">{item.label}</p>
                    {item.sub ? <p className="mt-0.5 text-xs text-slate-500">{item.sub}</p> : null}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-3 text-sm text-slate-500">No results found.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
