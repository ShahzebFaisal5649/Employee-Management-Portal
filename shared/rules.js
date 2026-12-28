// The business rules that money and balances depend on. Pure functions, covered by tests.
import { daysBetween, weekday, monthRange } from "./time.js";

export const workingDays = (from, to, workDays, holidays = []) => {
  const off = new Set(holidays);
  return daysBetween(from, to).filter((d) => workDays.includes(weekday(d)) && !off.has(d));
};

export function leaveDays({ from, to, halfDay, workDays, holidays }) {
  const n = workingDays(from, to, workDays, holidays).length;
  return halfDay && from === to ? n / 2 : n;
}

export const balanceOf = (allowance, requests) => {
  const sum = (status) => requests.filter((r) => r.status === status).reduce((t, r) => t + Number(r.days), 0);
  const used = sum("approved");
  const pending = sum("pending");
  return { allowance, used, pending, left: allowance - used - pending };
};

// Minutes worked for one attendance record: time on site minus breaks.
export function workedMinutes(record, now = Date.now()) {
  if (!record) return 0;
  const end = record.clock_out ? Date.parse(record.clock_out) : now;
  const breaks = (record.breaks || []).reduce(
    (t, b) => t + Math.max(0, (b.end_at ? Date.parse(b.end_at) : end) - Date.parse(b.start_at)), 0);
  return Math.max(0, Math.floor((end - Date.parse(record.clock_in) - breaks) / 60000));
}

export const breakTotal = (record, now = Date.now()) => {
  const end = record.clock_out ? Date.parse(record.clock_out) : now;
  return Math.floor((record.breaks || []).reduce(
    (t, b) => t + Math.max(0, (b.end_at ? Date.parse(b.end_at) : end) - Date.parse(b.start_at)), 0) / 60000);
};

const cents = (n) => Math.round(n * 100) / 100;

// Monthly pay: a twelfth of salary, pro-rated for a mid-month start, less unpaid leave,
// plus overtime at the workspace multiplier. Tax is deliberately not guessed.
export function computePayslip({ salary, startDate, period, workDays, holidays, unpaidLeave, attendance, standardMinutes, multiplier }) {
  const [from, to] = monthRange(period);
  const month = workingDays(from, to, workDays, holidays);
  const employed = month.filter((d) => !startDate || d >= startDate);
  const monthly = salary / 12;
  const perDay = month.length ? monthly / month.length : 0;
  const base = cents(perDay * employed.length);

  const unpaid = new Map();
  for (const leave of unpaidLeave) {
    for (const d of daysBetween(leave.start_date, leave.end_date)) {
      if (employed.includes(d)) unpaid.set(d, leave.half_day ? 0.5 : 1);
    }
  }
  const unpaidDays = [...unpaid.values()].reduce((a, b) => a + b, 0);
  const unpaidDeduction = cents(perDay * unpaidDays);

  const perDayMinutes = new Map();
  for (const r of attendance) {
    if (r.work_date >= from && r.work_date <= to && r.clock_out) {
      perDayMinutes.set(r.work_date, (perDayMinutes.get(r.work_date) || 0) + workedMinutes(r));
    }
  }
  let overtimeMinutes = 0;
  for (const minutes of perDayMinutes.values()) overtimeMinutes += Math.max(0, minutes - standardMinutes);
  const perMinute = standardMinutes ? perDay / standardMinutes : 0;
  const overtimePay = cents(perMinute * overtimeMinutes * multiplier);

  return {
    base, workingDays: employed.length, unpaidDays, unpaidDeduction, overtimeMinutes, overtimePay,
    net: cents(base - unpaidDeduction + overtimePay),
  };
}

export const netPay = (slip) =>
  cents(Math.max(0, Number(slip.base) - Number(slip.unpaid_deduction) + Number(slip.overtime_pay) +
    (slip.adjustments || []).reduce((t, a) => t + Number(a.amount), 0)));
