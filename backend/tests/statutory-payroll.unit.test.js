const {
  computeStatutoryPayroll,
  computeTds,
  computeEsi,
  computePf,
  normalizeStructure,
  deriveStructureFromMonthlyCtc,
  DEFAULT_POLICY
} = require("../src/services/statutoryPayroll");

// Pure unit tests — no DB. Hand-computed expected values against FY2025-26 defaults.
describe("statutory payroll engine (unit)", () => {
  describe("PF", () => {
    it("caps PF wages at the ceiling and splits employer share into EPS/EPF", () => {
      // pfWages = 100000 -> capped at 15000
      const s = normalizeStructure({ basic: 100000, hra: 40000, specialAllowance: 60000 });
      const pf = computePf(s, DEFAULT_POLICY.pf);
      expect(pf.employee).toBe(1800); // 12% of 15000
      expect(pf.employerTotal).toBe(1800);
      expect(pf.employerEps).toBe(1249.5); // 8.33% of 15000
      expect(pf.employerEpf).toBe(550.5);
      expect(pf.edli).toBe(75); // 0.5% of 15000
      expect(pf.admin).toBe(75);
    });

    it("uses actual PF wages below the ceiling", () => {
      const s = normalizeStructure({ basic: 10000 });
      const pf = computePf(s, DEFAULT_POLICY.pf);
      expect(pf.employee).toBe(1200); // 12% of 10000
      expect(pf.employerEps).toBe(833); // 8.33% of 10000
      expect(pf.employerEpf).toBe(367);
    });
  });

  describe("ESI", () => {
    it("applies at/under the gross ceiling and not above", () => {
      const under = computeEsi(normalizeStructure({ basic: 12000, hra: 8000, specialAllowance: 1000 }), DEFAULT_POLICY.esi); // gross 21000
      expect(under.applicable).toBe(true);
      expect(under.employee).toBe(158); // ceil(0.75% of 21000 = 157.5)
      expect(under.employer).toBe(683); // ceil(3.25% of 21000 = 682.5)

      const over = computeEsi(normalizeStructure({ basic: 15000, hra: 7001 }), DEFAULT_POLICY.esi); // gross 22001
      expect(over.applicable).toBe(false);
      expect(over.employee).toBe(0);
    });
  });

  describe("TDS (new regime FY25-26)", () => {
    it("is zero under the 87A rebate income limit", () => {
      const s = normalizeStructure({ basic: 45000, hra: 30000, specialAllowance: 15000 }); // gross 90000/mo
      const tds = computeTds(s, DEFAULT_POLICY.tds);
      // annual gross 1,080,000 - 75,000 std = 1,005,000 <= 1.2M rebate -> 0
      expect(tds.annualTaxable).toBe(1005000);
      expect(tds.monthly).toBe(0);
    });

    it("computes slab tax + 4% cess for a high earner", () => {
      const s = normalizeStructure({ basic: 100000, hra: 40000, specialAllowance: 60000 }); // gross 200000/mo
      const tds = computeTds(s, DEFAULT_POLICY.tds);
      expect(tds.annualTaxable).toBe(2325000); // 2,400,000 - 75,000
      expect(tds.annualTax).toBe(292500); // 281,250 slab tax * 1.04 cess
      expect(tds.monthly).toBe(24375);
    });
  });

  describe("Professional Tax", () => {
    it("is 0 under the slab threshold and 200 above", () => {
      expect(computeStatutoryPayroll({ monthlyCtc: 20000 }).deductions.professionalTax).toBe(0);
      expect(computeStatutoryPayroll({ structure: { basic: 30000 } }).deductions.professionalTax).toBe(200);
    });
  });

  describe("full computation", () => {
    it("computes net pay and employer cost for a mid salary", () => {
      const r = computeStatutoryPayroll({
        structure: { basic: 10000, hra: 4000, specialAllowance: 6000 } // gross 20000
      });
      expect(r.earnings.gross).toBe(20000);
      expect(r.deductions.pfEmployee).toBe(1200);
      expect(r.deductions.esiEmployee).toBe(150); // ceil(0.75% of 20000)
      expect(r.deductions.professionalTax).toBe(0);
      expect(r.deductions.tds).toBe(0);
      expect(r.deductions.total).toBe(1350);
      expect(r.netPay).toBe(18650);
      // employer: pf 1200 + edli 50 + admin 50 + esi ceil(3.25% of 20000 = 650)
      expect(r.employer.total).toBe(1950);
      expect(r.ctcMonthly).toBe(21950);
    });

    it("derives a standard structure from monthly CTC (50% basic, 40% HRA of basic)", () => {
      const d = deriveStructureFromMonthlyCtc(100000);
      expect(d.basic).toBe(50000);
      expect(d.hra).toBe(20000);
      expect(d.specialAllowance).toBe(30000);
      expect(d.gross).toBe(100000);
    });

    it("respects policy overrides (disable ESI)", () => {
      const r = computeStatutoryPayroll({
        structure: { basic: 10000, hra: 4000, specialAllowance: 6000 },
        policy: { esi: { enabled: false } }
      });
      expect(r.esiApplicable).toBe(false);
      expect(r.deductions.esiEmployee).toBe(0);
    });
  });
});
