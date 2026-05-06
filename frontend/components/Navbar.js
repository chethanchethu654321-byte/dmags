"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clearSession, getUser, roleRoutes } from "@/lib/auth";

const linkClass = (active) =>
  `rounded-lg px-3 py-2 text-sm font-medium transition ${active ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`;

export default function Navbar({ title = "DMAG's TalentOS" }) {
  const pathname = usePathname();
  const router = useRouter();
  const user = getUser();
  const dashboardHref = user ? roleRoutes[user.role] || "/dashboard" : "/login";
  const isMainDashboard = Boolean(user && pathname === dashboardHref);

  const logout = () => {
    clearSession();
    router.replace("/login");
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <Link href={user ? dashboardHref : "/"} className="truncate text-lg font-semibold tracking-tight text-slate-900">
            {title}
          </Link>
          {user ? (
            <nav className="hidden items-center gap-1 sm:flex" aria-label="Main">
              <Link href={dashboardHref} className={linkClass(isMainDashboard)}>
                Dashboard
              </Link>
              {user.role === "Admin" ? (
                <>
                  <Link href="/dashboard/hr" className={linkClass(pathname === "/dashboard/hr")}>
                    HR
                  </Link>
                  <Link href="/dashboard/recruiter" className={linkClass(pathname === "/dashboard/recruiter")}>
                    Recruiting
                  </Link>
                  <Link href="/dashboard/billing" className={linkClass(pathname === "/dashboard/billing")}>
                    Billing
                  </Link>
                  <Link href="/dashboard/settings" className={linkClass(pathname === "/dashboard/settings")}>
                    Settings
                  </Link>
                </>
              ) : null}
              {user.role === "HR" ? (
                <Link href="/dashboard/recruiter" className={linkClass(pathname === "/dashboard/recruiter")}>
                  Recruiting
                </Link>
              ) : null}
            </nav>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {user ? (
            <>
              <span className="hidden max-w-[10rem] truncate text-xs text-slate-500 sm:inline" title={user.email}>
                {user.name || user.email}
              </span>
              <button
                type="button"
                onClick={logout}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className={linkClass(pathname === "/login")}>
                Sign in
              </Link>
              <Link
                href="/signup"
                className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                Start free trial
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
