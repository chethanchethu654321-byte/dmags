"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import Navbar from "@/components/Navbar";
import { apiRequest } from "@/lib/api";

function VerifyEmailInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const [state, setState] = useState({ status: token ? "verifying" : "missing", message: "" });
  const requested = useRef(false);

  useEffect(() => {
    if (!token || requested.current) return;
    requested.current = true;
    apiRequest("/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ token })
    })
      .then((data) => setState({ status: "success", message: data.message || "Email verified." }))
      .catch((err) => setState({ status: "error", message: err.message }));
  }, [token]);

  return (
    <div className="card">
      <h1 className="text-2xl font-bold text-slate-900">Email verification</h1>
      {state.status === "missing" ? (
        <p className="mt-2 text-sm text-slate-600">
          This page needs a verification token from your email. Open the link from the verification email we sent you.
        </p>
      ) : null}
      {state.status === "verifying" ? <p className="mt-2 text-sm text-slate-600">Verifying your email…</p> : null}
      {state.status === "success" ? <p className="mt-2 text-sm text-emerald-700">{state.message}</p> : null}
      {state.status === "error" ? <p className="mt-2 text-sm text-red-600">{state.message}</p> : null}
      <Link href="/login" className="mt-6 inline-block text-sm font-semibold text-indigo-600 hover:text-indigo-500">
        Go to sign in
      </Link>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
        <Suspense fallback={<div className="card text-sm text-slate-600">Loading…</div>}>
          <VerifyEmailInner />
        </Suspense>
      </div>
    </div>
  );
}
