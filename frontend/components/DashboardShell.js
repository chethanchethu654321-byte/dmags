"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import AuthGuard from "./AuthGuard";
import GlobalSearch from "./GlobalSearch";
import { clearSession, getCompany, getUser, roleRoutes } from "@/lib/auth";
import { getNavigationForRole, getRoleLabel } from "./dashboardConfig";
import { apiRequest } from "@/lib/api";

const PRODUCT_NAME = "DMAG's TalentOS";

function getProbePathForHref(href) {
  const [basePath, hash = ""] = String(href).split("#");
  const anchor = hash || "";

  if (basePath === "/dashboard/billing") return "/billing/state";
  if (basePath === "/dashboard/settings") {
    if (anchor === "audit") return "/audit/logs?limit=1";
    // "users-roles" has no GET endpoint to probe (users are created via POST
    // /company/users); probing it 404s on every dashboard load (QA-003).
    if (anchor === "users-roles") return null;
    return "/company/profile";
  }

  if (basePath === "/dashboard/admin") {
    if (anchor === "payroll") return "/payroll";
    if (anchor === "performance") return "/performance/cycles";
    if (anchor === "analytics") return "/analytics/dashboard";
    return null;
  }

  if (basePath === "/dashboard/hr") {
    if (anchor === "attendance") return null; // no list endpoint to probe (QA-003)
    if (anchor === "leaves") return "/leaves";
    if (anchor === "holidays") return "/holidays";
    if (anchor === "shifts") return "/shifts";
    if (anchor === "reimbursements") return "/reimbursements";
    if (anchor === "payroll") return "/payroll";
    if (anchor === "performance") return "/performance/cycles";
    if (anchor === "analytics") return "/analytics/dashboard";
    if (anchor === "employee-onboarding" || anchor === "employee-directory") return "/employees?limit=1";
    return null;
  }

  if (basePath === "/dashboard/recruiter") {
    if (anchor === "jobs") return "/jobs";
    if (anchor === "candidates" || anchor === "pipeline") return "/pipeline";
    if (anchor === "interviews") return "/interviews";
    if (anchor === "offers") return "/offers";
    return null;
  }

  if (basePath === "/dashboard/employee") {
    if (anchor === "profile") return "/employees";
    if (anchor === "attendance") return null; // no list endpoint to probe (QA-003)
    if (anchor === "leaves") return "/leaves";
    if (anchor === "reimbursements") return "/reimbursements";
    if (anchor === "payslips") return "/payroll";
    if (anchor === "performance") return "/performance/okrs";
    if (anchor === "holidays") return "/holidays";
    return null;
  }

  return null;
}

function isItemActive(pathname, href, activeHash) {
  const baseHref = String(href).split("#")[0];
  if (pathname !== baseHref) return false;

  const [, hash = ""] = String(href).split("#");
  if (hash) {
    return activeHash === `#${hash}`;
  }
  return !activeHash;
}

function SidebarLink({ href, label, pathname, activeHash, onNavigate }) {
  const active = isItemActive(pathname, href, activeHash);
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`flex items-center rounded-xl px-3 py-2 text-sm transition ${
        active ? "bg-slate-900 text-white shadow-sm" : "text-slate-600 hover:bg-white hover:text-slate-900"
      }`}
    >
      {label}
    </Link>
  );
}

export default function DashboardShell({
  title = PRODUCT_NAME,
  description = "",
  primaryAction,
  breadcrumbs = [],
  allowedRoles,
  children
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const user = getUser();
  const company = getCompany();
  const navigation = useMemo(() => getNavigationForRole(user?.role), [user?.role]);
  const [activeHash, setActiveHash] = useState("");
  const [visibilityByHref, setVisibilityByHref] = useState({});
  // GET /notifications/unread-count powered nothing in the UI; the header now
  // shows a live unread badge from it, refreshed on navigation and on a poll.
  const [unreadCount, setUnreadCount] = useState(0);
  // POST /auth/resend-verification had no trigger; unverified users now get a
  // banner with a resend button.
  const [verifyNotice, setVerifyNotice] = useState("");

  const resendVerification = async () => {
    setVerifyNotice("");
    try {
      const res = await apiRequest("/auth/resend-verification", { method: "POST", body: JSON.stringify({}) });
      setVerifyNotice(res?.message || "Verification email sent.");
    } catch (e) {
      setVerifyNotice(e.message || "Could not send the verification email.");
    }
  };

  const logout = () => {
    clearSession();
    router.replace("/login");
  };

  const roleBadge = getRoleLabel(user?.role);
  const companyName = company?.name || PRODUCT_NAME;
  const homeHref = user ? roleRoutes[user.role] || "/dashboard" : "/login";
  const headerSubline = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric"
  });

  useEffect(() => {
    const sync = () => setActiveHash(window.location.hash || "");
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const refreshUnread = async () => {
      try {
        const res = await apiRequest("/notifications/unread-count");
        if (!cancelled) setUnreadCount(Number(res?.unread) || 0);
      } catch {
        /* transient — leave the last known count */
      }
    };
    refreshUnread(); // on mount and whenever the route changes
    const id = setInterval(refreshUnread, 60000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [pathname]);

  // Every route otherwise shares the root layout's title, so screen-reader users
  // and tab-switchers cannot tell pages apart (WCAG 2.4.2 Page Titled, QA-005).
  // These pages are client components, so metadata export is unavailable.
  useEffect(() => {
    if (title && title !== PRODUCT_NAME) {
      document.title = `${title} · ${PRODUCT_NAME}`;
    }
  }, [title]);

  useEffect(() => {
    let cancelled = false;
    const leafItems = [];

    for (const entry of navigation) {
      if (entry.items) {
        for (const item of entry.items) leafItems.push(item);
      } else {
        leafItems.push(entry);
      }
    }

    const probeToHrefs = new Map();
    for (const item of leafItems) {
      const probePath = getProbePathForHref(item.href);
      if (!probePath) continue;
      if (!probeToHrefs.has(probePath)) probeToHrefs.set(probePath, new Set());
      probeToHrefs.get(probePath).add(item.href);
    }

    const probePaths = [...probeToHrefs.keys()];
    if (!probePaths.length) return;

    const run = async () => {
      setVisibilityByHref({});
      const updates = {};
      await Promise.all(
        probePaths.map(async (probePath) => {
          try {
            await apiRequest(probePath);
          } catch (e) {
            const msg = String(e?.message || "").toLowerCase();
            if (msg.includes("permission") || msg.includes("forbidden")) {
              const hrefs = probeToHrefs.get(probePath);
              if (!hrefs) return;
              for (const href of hrefs) updates[href] = false;
            }
          }
        })
      );
      if (cancelled) return;
      setVisibilityByHref((prev) => ({ ...prev, ...updates }));
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [navigation, user?.role]);

  const isHidden = (href) => visibilityByHref[href] === false;

  return (
    <AuthGuard allowedRoles={allowedRoles}>
      <div className="min-h-screen bg-slate-50 text-slate-900">
        {/* Skip link lives here — where the repeated sidebar nav and the
            #main-content target both exist (WCAG 2.4.1). Public single-form pages
            have no nav block to bypass, so they need none. */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded focus:bg-indigo-600 focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          Skip to main content
        </a>
        <div className="flex min-h-screen">
          <aside
            className={`fixed inset-y-0 left-0 z-50 w-72 border-r border-slate-200 bg-slate-100/95 p-4 backdrop-blur transition-transform lg:translate-x-0 ${
              mobileOpen ? "translate-x-0" : "-translate-x-full"
            }`}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <Link href={homeHref} className="text-lg font-semibold tracking-tight text-slate-900">
                  {PRODUCT_NAME}
                </Link>
                {/* slate-500 on the slate-100 sidebar is 4.34:1 — below the
                    4.5:1 minimum for this size (QA-009). */}
                <p className="mt-1 text-xs text-slate-600">{companyName}</p>
              </div>
              <button
                type="button"
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600 lg:hidden"
                onClick={() => setMobileOpen(false)}
              >
                Close
              </button>
            </div>

            <nav className="mt-6 space-y-5 overflow-y-auto pb-10" aria-label="Sidebar">
              {navigation.map((entry) => (
                <div key={entry.label}>
                  {entry.items ? (
                    (() => {
                      const visibleItems = entry.items.filter((item) => !isHidden(item.href));
                      if (!visibleItems.length) return null;
                      return (
                        <div className="space-y-2">
                          <p className="px-3 text-xs font-semibold uppercase tracking-[0.14em] text-slate-600">{entry.label}</p>
                          <div className="space-y-1">
                            {visibleItems.map((item) => (
                              <SidebarLink
                                // Several labels intentionally share one href
                                // (e.g. OKRs/Appraisals/Ratings). href alone is
                                // not unique, so key on label+href (QA-004).
                                key={`${item.label}::${item.href}`}
                                href={item.href}
                                label={item.label}
                                pathname={pathname}
                                activeHash={activeHash}
                                onNavigate={() => setMobileOpen(false)}
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })()
                  ) : isHidden(entry.href) ? null : (
                    <SidebarLink
                      href={entry.href}
                      label={entry.label}
                      pathname={pathname}
                      activeHash={activeHash}
                      onNavigate={() => setMobileOpen(false)}
                    />
                  )}
                </div>
              ))}
            </nav>
          </aside>

          {mobileOpen ? (
            <button
              type="button"
              aria-label="Close navigation overlay"
              className="fixed inset-0 z-40 bg-slate-900/30 lg:hidden"
              onClick={() => setMobileOpen(false)}
            />
          ) : null}

          <div className="flex min-w-0 flex-1 flex-col lg:ml-72">
            <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
              <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
                  <button
                    type="button"
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 lg:hidden"
                    onClick={() => setMobileOpen(true)}
                  >
                    Menu
                  </button>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{companyName}</p>
                    <p className="text-xs text-slate-500">{headerSubline}</p>
                  </div>
                </div>

                <div className="flex w-full flex-wrap items-center justify-end gap-3 sm:w-auto sm:flex-nowrap">
                  <div className="w-full sm:w-auto sm:min-w-[200px]">
                    <GlobalSearch role={user?.role} />
                  </div>
                  <Link
                    href="/dashboard/notifications"
                    aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
                    className="relative rounded-full border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
                  >
                    <span aria-hidden="true">🔔</span>
                    {unreadCount > 0 ? (
                      <span className="absolute -right-1 -top-1 flex min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                        {unreadCount > 99 ? "99+" : unreadCount}
                      </span>
                    ) : null}
                  </Link>
                  <div className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                    {roleBadge}
                  </div>
                  <div className="hidden text-right sm:block">
                    <p className="text-sm font-medium text-slate-900">{user?.name || user?.email || "Signed in"}</p>
                    <p className="text-xs text-slate-500">{user?.email || "Workspace member"}</p>
                  </div>
                  <button type="button" onClick={logout} className="btn-secondary !w-auto px-4">
                    Logout
                  </button>
                </div>
              </div>
            </header>

            <main id="main-content" tabIndex={-1} className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
              <div className="mx-auto max-w-7xl space-y-6">
                {user && user.emailVerified === false ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3" role="status">
                    <p className="text-sm text-amber-900">
                      Your email isn&rsquo;t verified yet. Some sensitive actions may be restricted until you confirm it.
                    </p>
                    <div className="flex items-center gap-3">
                      {verifyNotice ? <span className="text-xs text-amber-800">{verifyNotice}</span> : null}
                      <button type="button" onClick={resendVerification} className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white">
                        Resend verification email
                      </button>
                    </div>
                  </div>
                ) : null}
                <div className="space-y-3">
                  {breadcrumbs.length ? (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      {breadcrumbs.map((crumb, index) => (
                        <span key={`${crumb.label}-${index}`} className="flex items-center gap-2">
                          {index ? <span>/</span> : null}
                          {crumb.href ? (
                            <Link href={crumb.href} className="hover:text-slate-700">
                              {crumb.label}
                            </Link>
                          ) : (
                            <span className="text-slate-700">{crumb.label}</span>
                          )}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white px-6 py-6 shadow-sm md:flex-row md:items-start md:justify-between">
                    <div className="space-y-2">
                      <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
                      {description ? <p className="max-w-3xl text-sm leading-6 text-slate-600">{description}</p> : null}
                    </div>
                    {primaryAction ? (
                      <div className="shrink-0">
                        {primaryAction.href ? (
                          <Link href={primaryAction.href} className="btn-primary !w-auto px-5">
                            {primaryAction.label}
                          </Link>
                        ) : (
                          <button type="button" className="btn-primary !w-auto px-5" onClick={primaryAction.onClick}>
                            {primaryAction.label}
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>
                </div>

                {children}
              </div>
            </main>
          </div>
        </div>
      </div>
    </AuthGuard>
  );
}
