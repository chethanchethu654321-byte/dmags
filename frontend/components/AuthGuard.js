"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { clearSession, getUser, roleRoutes } from "@/lib/auth";

/**
 * Decode JWT payload (client-side only). Does not verify signature — matches
 * backend expiry check for UX; API remains authoritative.
 */
function parseJwtPayload(token) {
  const parts = String(token).split(".");
  if (parts.length !== 3) return null;
  try {
    let b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const pad = b64.length % 4;
    if (pad) b64 += "=".repeat(4 - pad);
    const json = atob(b64);
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function isAccessTokenExpired(token) {
  const payload = parseJwtPayload(token);
  if (!payload || typeof payload.exp !== "number") return true;
  return Date.now() >= payload.exp * 1000;
}

export default function AuthGuard({ children, allowedRoles }) {
  const router = useRouter();
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      router.replace("/login");
      return;
    }
    if (isAccessTokenExpired(token)) {
      clearSession();
      localStorage.removeItem("company");
      router.replace("/login");
      return;
    }
    const user = getUser();
    if (Array.isArray(allowedRoles) && allowedRoles.length && (!user || !allowedRoles.includes(user.role))) {
      router.replace(user ? roleRoutes[user.role] || "/dashboard" : "/login");
      return;
    }
    setAllowed(true);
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
