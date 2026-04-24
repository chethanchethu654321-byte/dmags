"use client";

import Navbar from "./Navbar";
import AuthGuard from "./AuthGuard";

export default function DashboardShell({ title = "DMAG TalentOS", children }) {
  return (
    <AuthGuard>
      <div className="min-h-screen bg-slate-50">
        <Navbar title={title} />
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
      </div>
    </AuthGuard>
  );
}
