const fs = require("fs");
const path = require("path");

const reportPath = path.join(__dirname, "../reports/qa-test-report.json");
const outPath = path.join(__dirname, "../reports/qa-pass-fail-summary.json");

const raw = fs.readFileSync(reportPath, "utf8");
const r = JSON.parse(raw);

const summary = {
  generatedAt: new Date().toISOString(),
  success: Boolean(r.success),
  numPassedTests: r.numPassedTests,
  numFailedTests: r.numFailedTests,
  numTotalTests: r.numTotalTests
};

fs.writeFileSync(outPath, `${JSON.stringify(summary, null, 2)}\n`);
