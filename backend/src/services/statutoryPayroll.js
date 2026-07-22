// @ts-check
/**
 * India statutory payroll calculation engine (pure functions).
 *
 * ⚠️  COMPLIANCE DISCLAIMER
 * These are configurable defaults aligned to FY 2025-26 rules as commonly
 * applied; they are NOT legal or tax advice. Statutory rates, ceilings, and
 * Professional Tax slabs change and vary by state. TDS here is a PROVISIONAL
 * monthly estimate, not a final tax computation. A qualified payroll
 * professional / Chartered Accountant must validate the configuration and
 * outputs before real salaries or filings are based on them.
 *
 * All amounts are monthly unless noted. Currency-agnostic numbers (INR assumed).
 */

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const roundRupee = (n) => Math.ceil(Number(n) || 0); // ESI is rounded up to the next rupee

/**
 * Default statutory policy (FY 2025-26 India). Every value is overridable per
 * company via PayrollPolicy.
 */
const DEFAULT_POLICY = {
  pf: {
    enabled: true,
    employeePercent: 12,
    employerPercent: 12,
    wageCeiling: 15000, // PF wages capped here unless contributeOnActual
    contributeOnActual: false,
    epsPercent: 8.33, // employer share diverted to pension, on min(pfWages, 15000)
    epsCeiling: 15000,
    edliPercent: 0.5, // employer-side EDLI on min(pfWages, ceiling)
    adminPercent: 0.5 // employer-side EPF admin charges
  },
  esi: {
    enabled: true,
    grossCeiling: 21000, // ESI applies only when monthly gross <= ceiling
    employeePercent: 0.75,
    employerPercent: 3.25
  },
  professionalTax: {
    enabled: true,
    // First matching slab (monthly gross <= upTo) applies. Last slab uses Infinity.
    slabs: [
      { upTo: 25000, amount: 0 },
      { upTo: Infinity, amount: 200 }
    ]
  },
  tds: {
    enabled: true,
    regime: "new",
    standardDeduction: 75000, // annual (new regime)
    rebate87AIncomeLimit: 1200000, // taxable income <= this => tax rebated to 0 (new regime FY25-26)
    cessPercent: 4,
    // Annual slabs (new regime FY25-26).
    slabs: [
      { upTo: 400000, percent: 0 },
      { upTo: 800000, percent: 5 },
      { upTo: 1200000, percent: 10 },
      { upTo: 1600000, percent: 15 },
      { upTo: 2000000, percent: 20 },
      { upTo: 2400000, percent: 25 },
      { upTo: Infinity, percent: 30 }
    ]
  }
};

/** Deep-merges a partial company policy over the defaults. */
const resolvePolicy = (policy = {}) => ({
  pf: { ...DEFAULT_POLICY.pf, ...(policy.pf || {}) },
  esi: { ...DEFAULT_POLICY.esi, ...(policy.esi || {}) },
  professionalTax: {
    ...DEFAULT_POLICY.professionalTax,
    ...(policy.professionalTax || {}),
    slabs:
      policy.professionalTax && policy.professionalTax.slabs && policy.professionalTax.slabs.length
        ? policy.professionalTax.slabs
        : DEFAULT_POLICY.professionalTax.slabs
  },
  tds: {
    ...DEFAULT_POLICY.tds,
    ...(policy.tds || {}),
    slabs: policy.tds && policy.tds.slabs && policy.tds.slabs.length ? policy.tds.slabs : DEFAULT_POLICY.tds.slabs
  }
});

/** Normalizes a monthly earnings breakdown; pfWages = basic + da. */
const normalizeStructure = (s = {}) => {
  const basic = Math.max(0, Number(s.basic) || 0);
  const hra = Math.max(0, Number(s.hra) || 0);
  const da = Math.max(0, Number(s.da) || 0);
  const specialAllowance = Math.max(0, Number(s.specialAllowance) || 0);
  const otherAllowances = Math.max(0, Number(s.otherAllowances) || 0);
  const gross = round2(basic + hra + da + specialAllowance + otherAllowances);
  return { basic, hra, da, specialAllowance, otherAllowances, gross, pfWages: round2(basic + da) };
};

/**
 * Derives a standard monthly earnings breakdown from a monthly CTC using
 * configurable percentages (Basic % of CTC, HRA % of Basic). The remainder
 * becomes special allowance. Used when no explicit structure is provided.
 */
const deriveStructureFromMonthlyCtc = (monthlyCtc, { basicPercent = 50, hraPercentOfBasic = 40 } = {}) => {
  const ctc = Math.max(0, Number(monthlyCtc) || 0);
  const basic = round2((ctc * basicPercent) / 100);
  const hra = round2((basic * hraPercentOfBasic) / 100);
  const specialAllowance = round2(Math.max(0, ctc - basic - hra));
  return normalizeStructure({ basic, hra, da: 0, specialAllowance, otherAllowances: 0 });
};

const computePf = (structure, pf) => {
  if (!pf.enabled) {
    return { employee: 0, employerEpf: 0, employerEps: 0, employerTotal: 0, edli: 0, admin: 0 };
  }
  const base = pf.contributeOnActual ? structure.pfWages : Math.min(structure.pfWages, pf.wageCeiling);
  const employee = round2((base * pf.employeePercent) / 100);
  const employerTotal = round2((base * pf.employerPercent) / 100);
  const epsBase = Math.min(base, pf.epsCeiling);
  const employerEps = round2((epsBase * pf.epsPercent) / 100);
  const employerEpf = round2(Math.max(0, employerTotal - employerEps));
  const edli = round2((Math.min(structure.pfWages, pf.epsCeiling) * pf.edliPercent) / 100);
  const admin = round2((base * pf.adminPercent) / 100);
  return { base, employee, employerTotal, employerEps, employerEpf, edli, admin };
};

const computeEsi = (structure, esi) => {
  if (!esi.enabled || structure.gross > esi.grossCeiling) {
    return { applicable: false, employee: 0, employer: 0 };
  }
  return {
    applicable: true,
    employee: roundRupee((structure.gross * esi.employeePercent) / 100),
    employer: roundRupee((structure.gross * esi.employerPercent) / 100)
  };
};

const computeProfessionalTax = (structure, pt) => {
  if (!pt.enabled) return 0;
  const slab = pt.slabs.find((s) => structure.gross <= (s.upTo === null ? Infinity : s.upTo));
  return slab ? round2(slab.amount) : 0;
};

/**
 * Provisional monthly TDS: projects annual taxable income (annual gross −
 * standard deduction), applies slabs, 87A rebate, and cess, then divides by 12.
 * A real payroll run would also net investment declarations (80C etc.).
 */
const computeTds = (structure, tds, { annualOtherIncome = 0, annualDeductions = 0 } = {}) => {
  if (!tds.enabled) return { monthly: 0, annualTax: 0, annualTaxable: 0 };
  const annualGross = round2(structure.gross * 12 + annualOtherIncome);
  const annualTaxable = round2(Math.max(0, annualGross - tds.standardDeduction - annualDeductions));

  let tax = 0;
  let lower = 0;
  for (const slab of tds.slabs) {
    const upper = slab.upTo === null ? Infinity : slab.upTo;
    if (annualTaxable > lower) {
      const bracket = Math.min(annualTaxable, upper) - lower;
      tax += (bracket * slab.percent) / 100;
    }
    lower = upper;
    if (annualTaxable <= upper) break;
  }
  // Section 87A rebate (new regime): full rebate at/under the income limit.
  if (annualTaxable <= tds.rebate87AIncomeLimit) tax = 0;
  const withCess = round2(tax * (1 + tds.cessPercent / 100));
  return { monthly: round2(withCess / 12), annualTax: withCess, annualTaxable };
};

/**
 * Full monthly statutory computation. Accepts either an explicit `structure`
 * (monthly earnings) or `monthlyCtc`, plus optional annual TDS inputs.
 * @param {{ structure?: any, monthlyCtc?: number, policy?: any, tdsInputs?: any, derivation?: any }} [params]
 */
const computeStatutoryPayroll = ({ structure, monthlyCtc, policy = {}, tdsInputs = {}, derivation } = {}) => {
  const resolved = resolvePolicy(policy);
  const earnings =
    structure && (structure.basic || structure.hra || structure.da || structure.specialAllowance || structure.otherAllowances)
      ? normalizeStructure(structure)
      : deriveStructureFromMonthlyCtc(monthlyCtc, derivation);

  const pf = computePf(earnings, resolved.pf);
  const esi = computeEsi(earnings, resolved.esi);
  const professionalTax = computeProfessionalTax(earnings, resolved.professionalTax);
  const tds = computeTds(earnings, resolved.tds, tdsInputs);

  const employeeDeductions = round2(pf.employee + esi.employee + professionalTax + tds.monthly);
  const netPay = round2(earnings.gross - employeeDeductions);
  const employerContributions = round2(pf.employerTotal + pf.edli + pf.admin + esi.employer);
  const ctcMonthly = round2(earnings.gross + employerContributions);

  return {
    earnings,
    deductions: {
      pfEmployee: pf.employee,
      esiEmployee: esi.employee,
      professionalTax,
      tds: tds.monthly,
      total: employeeDeductions
    },
    employer: {
      pfTotal: pf.employerTotal,
      pfEpf: pf.employerEpf,
      pfEps: pf.employerEps,
      edli: pf.edli,
      admin: pf.admin,
      esi: esi.employer,
      total: employerContributions
    },
    esiApplicable: esi.applicable,
    tdsProjection: { annualTax: tds.annualTax, annualTaxable: tds.annualTaxable },
    netPay,
    ctcMonthly,
    disclaimer:
      "Provisional statutory computation using configurable FY2025-26 defaults. Not tax advice; validate with a payroll professional."
  };
};

module.exports = {
  DEFAULT_POLICY,
  resolvePolicy,
  normalizeStructure,
  deriveStructureFromMonthlyCtc,
  computePf,
  computeEsi,
  computeProfessionalTax,
  computeTds,
  computeStatutoryPayroll,
  round2
};
