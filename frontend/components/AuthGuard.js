"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { clearSession, getUser, roleRoutes } from "@/lib/auth";
import { getAccessToken, refreshSession } from "@/lib/api";

/**
 * Gate for authenticated pages. The access token lives in memory only (TOS-013),
 * so on a fresh load we hydrate it from the httpOnly refresh cookie via
 * refreshSession(). No token and no valid cookie → redirect to login. The API
 * remains the authoritative check; this is for UX/routing.
 */
export default function AuthGuard({ children, allowedRoles }) {
  const router = useRouter();
  const [allowed, setAllowed] = useState(false);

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
  }, [allowedRoles, router]);

  if (!allowed) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-slate-500" aria-live="polite">
        Checking session…
      </div>
    );
  }

  return children;
}
