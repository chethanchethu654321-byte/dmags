"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { clearSession, getUser, roleRoutes } from "@/lib/auth";
import { getAccessToken, lastRefreshFailedFromNetwork, refreshSession } from "@/lib/api";

/**
 * Gate for authenticated pages. The access token lives in memory only (TOS-013),
 * so on a fresh load we hydrate it from the httpOnly refresh cookie via
 * refreshSession(). No token and no valid cookie → redirect to login. The API
 * remains the authoritative check; this is for UX/routing.
 */
export default function AuthGuard({ children, allowedRoles }) {
  const router = useRouter();
  const [allowed, setAllowed] = useState(false);
  const [offline, setOffline] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    setOffline(false);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const gate = async () => {
      // Use the in-memory token if present (client-side navigation), else try to
      // re-hydrate it from the refresh cookie (full reload / new tab).
      let token = getAccessToken();
      if (!token) {
        token = await refreshSession();
      }
      if (cancelled) return;

      if (!token) {
        // The API being unreachable is not the same as being signed out. Clearing
        // the session here would discard a still-valid cookie and strand the user
        // on the login page after a brief connectivity blip (P1-004).
        if (lastRefreshFailedFromNetwork()) {
          setOffline(true);
          return;
        }
        clearSession();
        router.replace("/login");
        return;
      }

      const user = getUser();
      if (Array.isArray(allowedRoles) && allowedRoles.length && (!user || !allowedRoles.includes(user.role))) {
        router.replace(user ? roleRoutes[user.role] || "/dashboard" : "/login");
        return;
      }
      setAllowed(true);
    };

    gate();
    return () => {
      cancelled = true;
    };
  }, [allowedRoles, router, attempt]);

  if (offline) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 px-4 text-center" role="alert" aria-live="assertive">
        <p className="text-sm font-semibold text-slate-900">Can&rsquo;t reach the server</p>
        <p className="max-w-sm text-sm text-slate-600">
          You are still signed in. Check your connection and try again.
        </p>
        <button type="button" onClick={retry} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">
          Retry
        </button>
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-slate-500" aria-live="polite">
        Checking session…
      </div>
    );
  }

  return children;
}
