"use client";

const dashboardLinks = {
  Admin: "/dashboard/admin",
  HR: "/dashboard/hr",
  Recruiter: "/dashboard/recruiter",
  Employee: "/dashboard/employee"
};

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
        { label: "Statutory Payroll", href: "/dashboard/payroll" },
        { label: "Basic Payroll", href: "/dashboard/admin#payroll" },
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
  HR: [
    { label: "Dashboard", href: dashboardLinks.HR },
    { label: "Employees", href: "/dashboard/hr#employee-onboarding" },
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
    { label: "People (Onboarding/Exit)", href: "/dashboard/people" },
    { label: "Documents", href: "/dashboard/documents" },
    { label: "Staffing & C2H", href: "/dashboard/staffing" },
    { label: "Attendance", href: "/dashboard/hr#attendance" },
    { label: "Leaves", href: "/dashboard/hr#leaves" },
    { label: "Holidays", href: "/dashboard/hr#holidays" },
    { label: "Shifts", href: "/dashboard/hr#shifts" },
    { label: "Reimbursements", href: "/dashboard/hr#reimbursements" },
    { label: "Basic Payroll", href: "/dashboard/hr#payroll" },
    { label: "Statutory Payroll", href: "/dashboard/payroll" },
    { label: "Performance", href: "/dashboard/hr#performance" },
    { label: "Approvals", href: "/dashboard/approvals" },
    { label: "Reports & Metrics", href: "/dashboard/reports" },
    { label: "Notifications", href: "/dashboard/notifications" },
    { label: "Security & 2FA", href: "/dashboard/security" },
    { label: "Analytics", href: "/dashboard/hr#analytics" }
  ],
  Recruiter: [
    { label: "Dashboard", href: dashboardLinks.Recruiter },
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
    { label: "Recruitment Analytics", href: "/dashboard/recruiter#analytics" },
    { label: "My Tasks / Follow-ups", href: "/dashboard/recruiter#follow-ups" }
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
