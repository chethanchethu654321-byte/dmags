export const roleRoutes = {
  Admin: "/dashboard/admin",
  HR: "/dashboard/hr",
  Recruiter: "/dashboard/recruiter",
  Employee: "/dashboard/employee"
};

export function getUser() {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("user");
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function getCompany() {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("company");
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

import { setAccessToken } from "./api";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

export function clearSession() {
  if (typeof window === "undefined") return;
  // Best-effort server-side revocation of the refresh-token cookie; local
  // cleanup must not wait on (or fail with) the network.
  fetch(`${API_URL}/auth/logout`, { method: "POST", credentials: "include" }).catch(() => {});
  setAccessToken(null); // drop the in-memory access token
  localStorage.removeItem("token"); // clear any legacy token from older sessions
  localStorage.removeItem("user");
  localStorage.removeItem("company");
}
