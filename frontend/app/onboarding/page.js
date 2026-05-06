"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import DashboardShell from "@/components/DashboardShell";
import { apiRequest } from "@/lib/api";
import { getUser, roleRoutes } from "@/lib/auth";

export default function OnboardingPage() {
  const router = useRouter();
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [finishing, setFinishing] = useState(false);

  useEffect(() => {
    const user = getUser();
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.role !== "Admin") {
      router.replace(roleRoutes[user.role] || "/dashboard");
      return;
    }
    (async () => {
      try {
        const company = await apiRequest("/company/profile");
        setProfile(company);
        if (company.onboardingCompletedAt) {
          router.replace("/dashboard/admin");
        }
      } catch (e) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [router]);

  const complete = async () => {
    setFinishing(true);
    setError("");
    try {
      await apiRequest("/company/onboarding/complete", { method: "POST" });
      router.replace("/dashboard/admin");
    } catch (e) {
      setError(e.message);
    } finally {
      setFinishing(false);
    }
  };

  return (
    <DashboardShell title="Welcome to DMAG's TalentOS">
      {loading ? <p className="text-slate-600">Loading workspace…</p> : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {profile && !loading ? (
        <div className="max-w-xl space-y-6">
          <div className="card border-indigo-100 bg-indigo-50/40">
            <h2 className="text-lg font-semibold text-slate-900">Your workspace is ready</h2>
            <p className="mt-2 text-sm text-slate-600">
              Share this <strong>workspace slug</strong> with teammates so they can sign in when their email exists on multiple companies.
            </p>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Company</dt>
                <dd className="font-medium text-slate-900">{profile.name}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Workspace slug</dt>
                <dd className="font-mono text-sm font-semibold text-indigo-700">{profile.slug}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Trial ends</dt>
                <dd className="font-medium text-slate-900">{profile.trialEndsAt ? new Date(profile.trialEndsAt).toLocaleDateString() : "—"}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Current plan</dt>
                <dd className="font-medium capitalize text-slate-900">{profile.planSlug}</dd>
              </div>
            </dl>
          </div>
          <p className="text-sm text-slate-600">
            You can upgrade anytime under <strong>Billing</strong>. Configure SMTP and WhatsApp under <strong>Settings</strong>.
          </p>
          <button type="button" className="btn-primary max-w-xs" onClick={complete} disabled={finishing}>
            {finishing ? "Saving…" : "Go to dashboard"}
          </button>
        </div>
      ) : null}
    </DashboardShell>
  );
}
