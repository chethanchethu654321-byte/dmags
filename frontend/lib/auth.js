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

export function clearSession() {
  if (typeof window === "undefined") return;
  localStorage.removeItem("token");
  localStorage.removeItem("user");
  localStorage.removeItem("company");
}
