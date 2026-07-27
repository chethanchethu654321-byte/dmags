"use client";

const dashboardLinks = {
  Admin: "/dashboard/admin",
  HR: "/dashboard/hr",
  Recruiter: "/dashboard/recruiter",
  Employee: "/dashboard/employee"
};

// Display names for roles. The stored role value stays "HR"; the product shows
// it as "HR Manager" (Head of Recruitment) per the role model.
export const roleLabels = {
  Admin: "Admin",
  HR: "HR Manager",
  Recruiter: "Recruiter",
  Employee: "Employee"
};

export function getRoleLabel(role) {
  return roleLabels[role] || role || "User";
}

export const navigationByRole = {
  Admin: [
    { label: "Dashboard", href: dashboardLinks.Admin },
    {
      label: "Organization",
      items: [
        { label: "Company Profile", href: "/dashboard/settings#company-profile" },
        { label: "Users & Roles", href: "/dashboard/settings#users-roles" },
        { label: "Employees", href: "/dashboard/hr#employee-onboarding" },
        { label: "People (Onboarding/Exit)", href: "/dashboard/people" },
        { label: "Documents", href: "/dashboard/documents" }
      ]
    },
    {
      label: "Recruitment",
      items: [
        { label: "Jobs", href: "/dashboard/recruiter#jobs" },
        { label: "Candidates", href: "/dashboard/recruiter#candidates" },
        { label: "Pipeline", href: "/dashboard/recruiter#pipeline" },
        { label: "Interviews", href: "/dashboard/recruiter#interviews" },
        { label: "Offers", href: "/dashboard/recruiter#offers" },
        { label: "Staffing & C2H", href: "/dashboard/staffing" }
      ]
    },
    {
      label: "HR Operations",
      items: [
        { label: "Attendance", href: "/dashboard/hr#attendance" },
        { label: "Leaves", href: "/dashboard/hr#leaves" },
        { label: "Holidays", href: "/dashboard/hr#holidays" },
        { label: "Shifts", href: "/dashboard/hr#shifts" },
        { label: "Reimbursements", href: "/dashboard/hr#reimbursements" }
      ]
    },
    {
      label: "Payroll",
      items: [
        { label: "Payroll", href: "/dashboard/payroll" },
        { label: "Payslips", href: "/dashboard/employee#payslips" }
      ]
    },
    {
      label: "Performance",
      items: [
        { label: "OKRs", href: "/dashboard/admin#performance" },
        { label: "Appraisals", href: "/dashboard/admin#performance" },
        { label: "Ratings / Reviews", href: "/dashboard/admin#performance" }
      ]
    },
    {
      label: "Analytics",
      items: [
        { label: "Reports & Metrics", href: "/dashboard/reports" },
        { label: "Recruiter Performance", href: "/dashboard/reports#recruiter-performance" },
        { label: "HR Analytics", href: "/dashboard/admin#analytics" },
        { label: "Recruitment Analytics", href: "/dashboard/admin#analytics" },
        { label: "Payroll Analytics", href: "/dashboard/admin#analytics" }
      ]
    },
    {
      label: "Billing & Subscription",
      items: [
        { label: "Current Plan", href: "/dashboard/billing" },
        { label: "Invoices", href: "/dashboard/billing#invoices" },
        { label: "Upgrade Plan", href: "/dashboard/billing#plans" }
      ]
    },
    {
      label: "Settings",
      items: [
        { label: "Company Settings", href: "/dashboard/settings" },
        { label: "Approvals", href: "/dashboard/approvals" },
        { label: "Security & 2FA", href: "/dashboard/security" },
        { label: "API & Webhooks", href: "/dashboard/security" },
        { label: "Security / Audit Logs", href: "/dashboard/settings#audit" }
      ]
    }
  ],
  // HR Manager = Head of Recruitment. Owns the recruitment process, approves
  // team leave, and reviews offer requests. Payroll, documents, onboarding/exit,
  // attendance/holidays/shifts and reimbursement approvals belong to Admin and
  // are intentionally absent here.
  HR: [
    { label: "Dashboard", href: dashboardLinks.HR },
    {
      label: "Recruitment",
      items: [
        { label: "Jobs", href: "/dashboard/recruiter#jobs" },
        { label: "Candidates", href: "/dashboard/recruiter#candidates" },
        { label: "Pipeline", href: "/dashboard/recruiter#pipeline" },
        { label: "Interviews", href: "/dashboard/recruiter#interviews" },
        { label: "Offers", href: "/dashboard/recruiter#offers" },
        { label: "Staffing & C2H", href: "/dashboard/staffing" }
      ]
    },
    { label: "Leave Approvals", href: "/dashboard/hr#leaves" },
    { label: "Approvals", href: "/dashboard/approvals" },
    { label: "Reports & Metrics", href: "/dashboard/reports" },
    { label: "Recruiter Performance", href: "/dashboard/reports#recruiter-performance" },
    { label: "My Self-Service", href: "/dashboard/employee" },
    { label: "Notifications", href: "/dashboard/notifications" },
    { label: "Security & 2FA", href: "/dashboard/security" }
  ],
  // Recruiter = candidate sourcer. Views jobs (cannot author them), sources
  // candidates, runs the pipeline, and proposes offers. Full employee
  // self-service (leave / attendance / reimbursements / payslips).
  Recruiter: [
    { label: "Dashboard", href: dashboardLinks.Recruiter },
    {
      label: "Recruitment",
      items: [
        { label: "Jobs", href: "/dashboard/recruiter#jobs" },
        { label: "My Assigned Jobs", href: "/dashboard/recruiter#assigned-jobs" },
        { label: "Candidates", href: "/dashboard/recruiter#candidates" },
        { label: "Pipeline", href: "/dashboard/recruiter#pipeline" },
        { label: "Interviews", href: "/dashboard/recruiter#interviews" },
        { label: "Offers", href: "/dashboard/recruiter#offers" },
        { label: "Staffing & C2H", href: "/dashboard/staffing" }
      ]
    },
    { label: "My Performance", href: "/dashboard/recruiter#analytics" },
    { label: "My Tasks / Follow-ups", href: "/dashboard/recruiter#follow-ups" },
    { label: "My Self-Service", href: "/dashboard/employee" },
    { label: "Notifications", href: "/dashboard/notifications" },
    { label: "Security & 2FA", href: "/dashboard/security" }
  ],
  Employee: [
    { label: "Dashboard", href: dashboardLinks.Employee },
    { label: "My Profile", href: "/dashboard/employee#profile" },
    { label: "My Attendance", href: "/dashboard/employee#attendance" },
    { label: "My Leaves", href: "/dashboard/employee#leaves" },
    { label: "My Payslips", href: "/dashboard/employee#payslips" },
    { label: "My Reimbursements", href: "/dashboard/employee#reimbursements" },
    { label: "My Performance", href: "/dashboard/employee#performance" },
    { label: "Holidays", href: "/dashboard/employee#holidays" },
    { label: "Security & 2FA", href: "/dashboard/security" },
    { label: "Notifications", href: "/dashboard/notifications" }
  ]
};

export function getNavigationForRole(role) {
  return navigationByRole[role] || [];
}
