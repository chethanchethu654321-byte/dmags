const { z } = require("zod");
const {
  objectId,
  optionalObjectId,
  email,
  phone,
  isoDateString,
  yearMonth,
  nonNegativeNumber,
  shortText,
  longText
} = require("./common");

/**
 * Per-endpoint input schemas. Each .object() strips keys it does not list, so
 * system/computed fields (companyId, _id, stage, aiScore, status where the
 * server owns it, timestamps) can never be client-set — this is the mass
 * assignment defense (TOS-001). Status transitions are validated in the
 * controllers' state machines (TOS-010).
 */

// ---- Jobs ----
const JOB_STATUS = ["Open", "Closed", "Paused"];
const jobCreate = z.object({
  title: shortText(160),
  description: longText(20000),
  department: z.string().trim().max(120).optional(),
  status: z.enum(JOB_STATUS).optional(),
  assignedTo: optionalObjectId,
  clientId: optionalObjectId
});
const jobUpdate = z.object({
  title: shortText(160).optional(),
  description: longText(20000).optional(),
  department: z.string().trim().max(120).optional(),
  status: z.enum(JOB_STATUS).optional(),
  assignedTo: optionalObjectId,
  clientId: optionalObjectId
});
// HR Manager assigns recruiters to a job. The full set is sent each time
// (reassignable anytime); an empty array clears all assignments.
const jobAssignRecruiters = z.object({
  recruiterIds: z.array(objectId).max(50)
});

// ---- Candidates ---- (stage & aiScore intentionally excluded: server owns them)
const candidateFields = {
  jobId: objectId,
  fullName: shortText(160),
  email,
  phone: phone.optional(),
  skills: z.array(z.string().trim().min(1).max(80)).max(100).optional(),
  experienceYears: z.coerce.number().min(0).max(80).optional()
};
const candidateCreate = z.object(candidateFields);
const candidateBulk = z.object({
  candidates: z.array(z.object(candidateFields)).min(1).max(1000)
});

// ---- Pipeline ----
const PIPELINE_STAGES = ["Applied", "Screening", "Interview", "Offer", "Hired", "Rejected"];
const pipelineMove = z.object({
  candidateId: objectId,
  toStage: z.enum(PIPELINE_STAGES),
  note: z.string().trim().max(2000).optional()
});

// ---- Interviews ----
const INTERVIEW_MODES = ["In-Person", "Virtual", "Phone"];
const INTERVIEW_STATUS = ["Scheduled", "Completed", "Cancelled"];
const interviewCreate = z.object({
  candidateId: objectId,
  jobId: objectId,
  interviewerId: objectId,
  scheduledAt: isoDateString,
  durationMinutes: z.coerce.number().int().min(15).max(480).optional(),
  timezone: z.string().trim().max(64).optional(),
  mode: z.enum(INTERVIEW_MODES).optional(),
  meetingLink: z.string().trim().url().max(2000).optional(),
  aiQuestions: z.array(z.string().trim().max(1000)).max(50).optional()
});
const interviewStatusUpdate = z.object({
  status: z.enum(INTERVIEW_STATUS),
  notes: z.string().trim().max(5000).optional()
});

// ---- Offers ----
const OFFER_STATUS = ["Draft", "Sent", "Accepted", "Declined"];
const offerCreate = z.object({
  candidateId: objectId,
  offeredRole: shortText(160),
  ctc: nonNegativeNumber,
  joiningDate: isoDateString,
  content: longText(50000)
});
const offerStatusUpdate = z.object({
  status: z.enum(OFFER_STATUS)
});

// ---- Reimbursements ----
const REIMBURSEMENT_STATUS = ["Pending", "Approved", "Rejected", "Paid"];
const reimbursementCreate = z.object({
  employeeId: optionalObjectId,
  title: shortText(200),
  amount: nonNegativeNumber,
  expenseDate: isoDateString,
  receiptUrl: z.string().trim().url().max(2000).optional()
});
const reimbursementStatusUpdate = z.object({
  status: z.enum(REIMBURSEMENT_STATUS),
  remarks: z.string().trim().max(2000).optional()
});

// ---- Leaves ----
const LEAVE_TYPES = ["Annual", "Sick", "Casual"];
const LEAVE_STATUS = ["Approved", "Rejected"]; // Pending is the create default
const leaveCreate = z.object({
  employeeId: objectId,
  fromDate: isoDateString,
  toDate: isoDateString,
  leaveType: z.enum(LEAVE_TYPES).optional(),
  reason: shortText(2000)
});
const leaveStatusUpdate = z.object({
  status: z.enum(LEAVE_STATUS)
});

// ---- Attendance ----
const ATTENDANCE_STATUS = ["Present", "Absent", "WFH", "Leave"];
const timeString = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "must be HH:mm");
const attendanceMark = z.object({
  employeeId: objectId,
  date: isoDateString,
  status: z.enum(ATTENDANCE_STATUS).optional(),
  checkIn: timeString.optional(),
  checkOut: timeString.optional()
});
const attendanceBulkMark = z.object({
  date: isoDateString,
  entries: z
    .array(
      z.object({
        employeeId: objectId,
        status: z.enum(ATTENDANCE_STATUS).optional(),
        checkIn: timeString.optional(),
        checkOut: timeString.optional()
      })
    )
    .min(1)
    .max(1000)
});

// ---- Onboarding ----
const onboardingTaskCreate = z.object({
  employeeId: objectId,
  title: shortText(200),
  description: z.string().trim().max(2000).optional(),
  assigneeUserId: optionalObjectId,
  dueDate: isoDateString.optional()
});
const onboardingTaskStatus = z.object({ status: z.enum(["Pending", "Done"]) });

// ---- Holidays ----
const holidayCreate = z.object({
  name: shortText(160),
  date: isoDateString
});

// ---- Shifts ----
const shiftAssign = z.object({
  employeeId: objectId,
  shiftDate: isoDateString,
  shiftType: z.string().trim().max(60).optional(),
  startTime: timeString.optional(),
  endTime: timeString.optional(),
  notes: z.string().trim().max(1000).optional()
});

// ---- Payroll ----
const payrollRun = z.object({
  employeeId: objectId,
  month: yearMonth,
  baseSalary: nonNegativeNumber,
  deductions: nonNegativeNumber.optional(),
  bonus: nonNegativeNumber.optional()
});

// ---- Approvals ----
const approvalChainConfigure = z.object({
  steps: z
    .array(
      z.object({
        order: z.coerce.number().int().min(1),
        approverRole: z.enum(["Admin", "HR", "Recruiter"]),
        name: z.string().trim().max(80).optional()
      })
    )
    .min(1)
    .max(10),
  active: z.boolean().optional()
});
const approvalAct = z.object({
  decision: z.enum(["Approved", "Rejected"]),
  comment: z.string().trim().max(2000).optional()
});
const entityTypeParam = z.object({ entityType: z.enum(["leave", "reimbursement", "offer", "payroll"]) });

// ---- Staffing / C2H ----
const clientCreate = z.object({
  name: shortText(200),
  code: z.string().trim().max(40).optional(),
  contactName: z.string().trim().max(160).optional(),
  contactEmail: email.optional(),
  contactPhone: phone.optional(),
  address: z.string().trim().max(500).optional(),
  netTermsDays: z.coerce.number().int().min(0).max(180).optional(),
  status: z.enum(["Active", "Inactive"]).optional()
});
const clientUpdate = clientCreate.partial();
const vendorCreate = z.object({
  name: shortText(200),
  contactName: z.string().trim().max(160).optional(),
  contactEmail: email.optional(),
  contactPhone: phone.optional(),
  status: z.enum(["Active", "Inactive"]).optional()
});
const placementCreate = z.object({
  employeeId: objectId,
  clientId: objectId,
  vendorId: optionalObjectId,
  role: z.string().trim().max(160).optional(),
  rateType: z.enum(["Hourly", "Monthly"]).optional(),
  currency: z.string().trim().max(3).optional(),
  billRate: nonNegativeNumber,
  payRate: nonNegativeNumber,
  startDate: isoDateString,
  endDate: isoDateString.optional(),
  notes: z.string().trim().max(2000).optional()
});
const placementStatusUpdate = z.object({
  status: z.enum(["Active", "Ended", "Converted"]),
  endDate: isoDateString.optional()
});
const submissionCreate = z.object({
  clientId: objectId,
  candidateId: optionalObjectId,
  employeeId: optionalObjectId,
  consultantName: z.string().trim().max(160).optional(),
  role: shortText(160),
  submittedBillRate: nonNegativeNumber.optional(),
  currency: z.string().trim().max(3).optional(),
  notes: z.string().trim().max(2000).optional()
});
const submissionStatusUpdate = z.object({
  status: z.enum(["Submitted", "Interviewing", "Selected", "Rejected", "Onboarded"])
});
const timesheetCreate = z.object({
  placementId: objectId,
  periodStart: isoDateString,
  periodEnd: isoDateString,
  hours: nonNegativeNumber,
  notes: z.string().trim().max(1000).optional()
});
const timesheetStatusUpdate = z.object({
  status: z.enum(["Draft", "Submitted", "Approved", "Rejected"])
});
const clientInvoiceStatusUpdate = z.object({ status: z.enum(["Draft", "Sent", "Paid"]) });

// ---- Statutory payroll ----
const salaryStructure = z
  .object({
    basic: z.coerce.number().min(0).optional(),
    hra: z.coerce.number().min(0).optional(),
    da: z.coerce.number().min(0).optional(),
    specialAllowance: z.coerce.number().min(0).optional(),
    otherAllowances: z.coerce.number().min(0).optional()
  })
  .optional();
// Basic and statutory payroll were merged: the statutory run is now the single
// payroll path. When neither a structure nor monthlyCtc is provided it falls
// back to the employee's current salary/12 (which salary revisions update), so
// the refine no longer forces the caller to supply one.
const statutoryRun = z
  .object({
    employeeId: objectId,
    month: yearMonth,
    structure: salaryStructure,
    monthlyCtc: z.coerce.number().min(0).optional(),
    tdsInputs: z
      .object({
        annualOtherIncome: z.coerce.number().min(0).optional(),
        annualDeductions: z.coerce.number().min(0).optional()
      })
      .optional()
  })
  .refine((v) => true, {
    message: "Provide either a salary structure or monthlyCtc"
  });
// Batch run: one month, no per-employee inputs (each employee uses their salary
// fallback). Optional shared TDS inputs apply to every employee.
const statutoryRunAll = z.object({
  month: yearMonth,
  tdsInputs: z
    .object({
      annualOtherIncome: z.coerce.number().min(0).optional(),
      annualDeductions: z.coerce.number().min(0).optional()
    })
    .optional()
});
// Policy blobs are admin-only config; the engine reads specific numeric fields
// with coercion, so a permissive shape is acceptable here.
// Advanced payroll inputs (bonus, variable components, salary revisions). These
// feed the statutory payslip run. Previously the routes had no validation and
// the controllers spread `...req.body` into Mongoose (mass-assignment).
const payrollComponentCreate = z.object({
  employeeId: objectId,
  month: yearMonth,
  componentType: z.enum(["Earning", "Deduction"]),
  name: shortText(120),
  amount: nonNegativeNumber
});
const bonusGrant = z.object({
  employeeId: objectId,
  month: yearMonth,
  amount: nonNegativeNumber,
  reason: z.string().trim().max(500).optional()
});
const salaryRevisionCreate = z.object({
  employeeId: objectId,
  revisedSalary: nonNegativeNumber,
  effectiveFrom: isoDateString,
  reason: z.string().trim().max(500).optional()
});

const payrollPolicyUpdate = z.object({
  country: z.string().trim().max(4).optional(),
  pf: z.record(z.any()).optional(),
  esi: z.record(z.any()).optional(),
  professionalTax: z.record(z.any()).optional(),
  tds: z.record(z.any()).optional(),
  derivation: z
    .object({
      basicPercent: z.coerce.number().min(1).max(100).optional(),
      hraPercentOfBasic: z.coerce.number().min(0).max(100).optional()
    })
    .optional()
});

// ---- Company / Users ----
const USER_ROLES = ["Admin", "HR", "Recruiter", "Employee"];
const companyUserCreate = z.object({
  name: shortText(160),
  email,
  password: z.string().min(12).max(200),
  role: z.enum(USER_ROLES)
});
const companyProfileUpdate = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  billingEmail: email.optional(),
  whatsappBusinessNumber: z.string().trim().max(30).optional(),
  notificationSettings: z
    .object({
      emailDigest: z.boolean().optional(),
      whatsappAlerts: z.boolean().optional()
    })
    .optional(),
  // Optimistic concurrency: the __v the client last read. If it no longer
  // matches, the update is rejected (409) instead of clobbering a newer edit.
  expectedVersion: z.coerce.number().int().min(0).optional()
});
const adminResetPassword = z.object({
  newPassword: z.string().min(12).max(200).optional()
});

// ---- Employees ----
const EMPLOYMENT_TYPES = ["Permanent", "Contract", "C2H", "Intern", "Consultant"];
const staffingMeta = z
  .object({
    clientCompany: z.string().trim().max(200).optional(),
    vendorCompany: z.string().trim().max(200).optional(),
    deploymentStatus: z.string().trim().max(80).optional(),
    contractStart: z.string().trim().max(40).optional(),
    contractEnd: z.string().trim().max(40).optional(),
    billingRate: z.coerce.number().min(0).optional(),
    payoutSalary: z.coerce.number().min(0).optional(),
    marginNote: z.string().trim().max(500).optional(),
    workLocation: z.string().trim().max(200).optional(),
    reportingContact: z.string().trim().max(200).optional()
  })
  .optional();
const employeeConvert = z.object({
  candidateId: objectId,
  employeeCode: shortText(60),
  designation: z.string().trim().max(120).optional(),
  department: z.string().trim().max(120).optional(),
  joinDate: isoDateString,
  salary: z.coerce.number().min(0).optional(),
  email: email.optional(),
  password: z.string().min(12).max(200).optional(),
  employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
  staffingMeta
});
const employeeManualFields = {
  fullName: shortText(160),
  email,
  password: z.string().min(12).max(200).optional(),
  employeeCode: shortText(60),
  designation: z.string().trim().max(120).optional(),
  department: z.string().trim().max(120).optional(),
  joinDate: isoDateString,
  salary: z.coerce.number().min(0).optional(),
  employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
  staffingMeta
};
const employeeManualCreate = z.object(employeeManualFields);
const employeeBulk = z.object({
  employees: z.array(z.object(employeeManualFields)).min(1).max(1000)
});
const employeeOffboard = z.object({
  exitType: z.enum(["Resignation", "Termination", "EndOfContract", "Other"]).optional(),
  exitReason: z.string().trim().max(2000).optional(),
  exitDate: isoDateString.optional()
});
const employeeSetManager = z.object({
  // null / empty clears the reporting relationship.
  managerId: objectId.nullable().optional()
});

// ---- Performance ----
// Aligned with the OKR model, which requires `title` and `quarter` and stores
// keyResults as { title, targetValue, currentValue } objects. The prior schema
// used `objective` and made `quarter` optional, so every create hit a Mongoose
// ValidationError ("Path `title`/`quarter` is required") — the endpoint was
// non-functional, not merely UI-less.
const okrCreate = z.object({
  employeeId: objectId,
  title: shortText(300),
  quarter: z.string().trim().min(1).max(20),
  status: z.enum(["Draft", "Active", "Completed"]).optional(),
  keyResults: z
    .array(
      z.object({
        title: shortText(300),
        targetValue: z.coerce.number().min(0),
        currentValue: z.coerce.number().min(0).optional()
      })
    )
    .max(20)
    .optional()
});
const appraisalCycleCreate = z.object({
  name: shortText(160),
  startDate: isoDateString,
  endDate: isoDateString,
  status: z.enum(["Active", "Closed"]).optional()
});
const ratingCreate = z.object({
  cycleId: objectId,
  employeeId: objectId,
  score: z.coerce.number().min(0).max(10),
  feedback: z.string().trim().max(5000).optional()
});

// ---- Integrations ----
const integrationsUpdate = z.object({
  notificationSettings: z
    .object({
      emailDigest: z.boolean().optional(),
      whatsappAlerts: z.boolean().optional()
    })
    .optional(),
  whatsappBusinessNumber: z.string().trim().max(30).optional()
});

module.exports = {
  jobCreate,
  jobUpdate,
  jobAssignRecruiters,
  candidateCreate,
  candidateBulk,
  pipelineMove,
  interviewCreate,
  interviewStatusUpdate,
  offerCreate,
  offerStatusUpdate,
  reimbursementCreate,
  reimbursementStatusUpdate,
  leaveCreate,
  leaveStatusUpdate,
  attendanceMark,
  attendanceBulkMark,
  onboardingTaskCreate,
  onboardingTaskStatus,
  holidayCreate,
  shiftAssign,
  payrollRun,
  statutoryRun,
  statutoryRunAll,
  payrollPolicyUpdate,
  payrollComponentCreate,
  bonusGrant,
  salaryRevisionCreate,
  approvalChainConfigure,
  approvalAct,
  entityTypeParam,
  clientCreate,
  clientUpdate,
  vendorCreate,
  placementCreate,
  placementStatusUpdate,
  submissionCreate,
  submissionStatusUpdate,
  timesheetCreate,
  timesheetStatusUpdate,
  clientInvoiceStatusUpdate,
  companyUserCreate,
  companyProfileUpdate,
  adminResetPassword,
  employeeConvert,
  employeeManualCreate,
  employeeBulk,
  employeeOffboard,
  employeeSetManager,
  okrCreate,
  appraisalCycleCreate,
  ratingCreate,
  integrationsUpdate,
  // exported enums reused by controller state machines
  OFFER_STATUS,
  REIMBURSEMENT_STATUS
};
