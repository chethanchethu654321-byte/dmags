// @ts-check
const Holiday = require("../models/Holiday");

const DAY_MS = 24 * 60 * 60 * 1000;

const toUtcDate = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};

const ymd = (d) => d.toISOString().slice(0, 10);

/**
 * Counts working days between two dates (inclusive), excluding weekends and the
 * company holiday calendar (TOS-007). Returns { days, error }.
 * `weekendDays` defaults to Sat/Sun (0=Sun..6=Sat).
 */
const computeWorkingDays = async ({ companyId, fromDate, toDate, weekendDays = [0, 6] }) => {
  const from = toUtcDate(fromDate);
  const to = toUtcDate(toDate);
  if (!from || !to) return { error: "Invalid leave date range" };
  if (to < from) return { error: "toDate cannot be before fromDate" };
  // Guard against absurd ranges (e.g. > 2 years) that would scan many holidays.
  if ((to.getTime() - from.getTime()) / DAY_MS > 730) return { error: "Leave range is too large" };

  const holidays = await Holiday.find({
    companyId,
    date: { $gte: from, $lte: to }
  })
    .select("date")
    .lean();
  const holidaySet = new Set(holidays.map((h) => ymd(toUtcDate(h.date))));

  let days = 0;
  for (let t = from.getTime(); t <= to.getTime(); t += DAY_MS) {
    const d = new Date(t);
    const dow = d.getUTCDay();
    if (weekendDays.includes(dow)) continue;
    if (holidaySet.has(ymd(d))) continue;
    days += 1;
  }
  return { days, from, to };
};

/**
 * True when [fromA,toA] overlaps any of the given date ranges (all UTC dates).
 */
const rangesOverlap = (fromA, toA, others) => {
  const a1 = toUtcDate(fromA);
  const a2 = toUtcDate(toA);
  if (!a1 || !a2) return false;
  return others.some((o) => {
    const b1 = toUtcDate(o.fromDate);
    const b2 = toUtcDate(o.toDate);
    if (!b1 || !b2) return false;
    return a1 <= b2 && b1 <= a2;
  });
};

module.exports = { computeWorkingDays, rangesOverlap, toUtcDate };
