"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import { getUser, roleRoutes } from "@/lib/auth";
import { apiRequest } from "@/lib/api";

export default function HomePage() {
  const router = useRouter();
  // Public pricing (GET /billing/plans is unauthenticated) had no surface; the
  // landing page mentioned "Plans & billing" but never showed the actual plans.
  const [plans, setPlans] = useState([]);

  useEffect(() => {
    const user = getUser();
    if (user) {
      router.replace(roleRoutes[user.role] || "/dashboard");
    }
  }, [router]);

  useEffect(() => {
    apiRequest("/billing/plans", { public: true })
      .then((res) => setPlans(Array.isArray(res) ? res : []))
      .catch(() => setPlans([]));
  }, []);

  const user = typeof window !== "undefined" ? getUser() : null;
  if (user) return null;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      <Navbar />
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <p className="text-sm font-semibold uppercase tracking-wide text-indigo-600">DMAG's TalentOS</p>
        <h1 className="mt-3 max-w-3xl text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
          Enterprise ATS and HR on one secure, multi-tenant platform
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-relaxed text-slate-600">
          Self-serve company signup, plan-based access, Stripe and Razorpay billing, audit trails, email and WhatsApp
          notifications, and polished dashboards for Admin, HR, Recruiter, and Employee roles.
        </p>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link
            href="/signup"
            className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-slate-800"
          >
            Create your workspace
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Sign in to existing workspace
          </Link>
        </div>
        <ul className="mt-16 grid gap-6 sm:grid-cols-3">
          {[
            { t: "Plans & billing", d: "Trials, subscriptions, invoices, and customer portal via Stripe." },
            { t: "Security", d: "RBAC, audit logs, API activity tracking, and tenant isolation." },
            { t: "Integrations", d: "SMTP email for workflows and Twilio WhatsApp for alerts." }
          ].map((item) => (
            <li key={item.t} className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">{item.t}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.d}</p>
            </li>
          ))}
        </ul>

        {plans.length ? (
          <section id="pricing" className="mt-20">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Plans</h2>
            <p className="mt-2 text-sm text-slate-600">Start on a trial and upgrade any time. No credit card required to begin.</p>
            <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {plans.map((plan) => (
                <li key={plan.slug} className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
                  <h3 className="text-lg font-semibold text-slate-900">{plan.name}</h3>
                  {plan.description ? <p className="mt-1 text-sm text-slate-600">{plan.description}</p> : null}
                  <p className="mt-4 text-2xl font-bold text-slate-900">
                    {plan.priceMonthly ? `${plan.currency || ""} ${plan.priceMonthly}` : "Free"}
                    {plan.priceMonthly ? <span className="text-sm font-normal text-slate-500"> / month</span> : null}
                  </p>
                  {Array.isArray(plan.features) && plan.features.length ? (
                    <ul className="mt-4 space-y-1 text-sm text-slate-600">
                      {plan.features.map((f, i) => (
                        <li key={i}>• {f}</li>
                      ))}
                    </ul>
                  ) : null}
                  <Link href="/signup" className="mt-6 inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800">
                    Get started
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
