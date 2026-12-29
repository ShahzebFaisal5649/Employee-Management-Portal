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

// Two shifts clash when their minutes overlap, including shifts that run past midnight.
export function shiftsClash(a, b) {
  const span = (s) => {
    const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    const base = Date.parse(`${s.day}T00:00:00Z`) / 60000;
    const start = base + mins(s.start_time);
    const end = base + mins(s.end_time);
    return [start, end > start ? end : end + 1440];
  };
  const [a1, a2] = span(a), [b1, b2] = span(b);
  return a1 < b2 && b1 < a2;
}

export const EXPENSE_CATEGORIES = ["Travel", "Meals", "Lodging", "Equipment", "Training", "Other"];
export const ASSET_KINDS = ["Laptop", "Monitor", "Phone", "Headset", "Access card", "Key", "Other"];

// Starting checklists. "who" decides the assignee: the person, their manager or the admin who applied it.
export const CHECKLISTS = {
  Onboarding: [
    ["Set your password and check your profile", "self", 0],
    ["Read and acknowledge company documents", "self", 3],
    ["Prepare a desk, laptop and access card", "admin", -1],
    ["Add bank and payroll details", "admin", 3],
    ["Walk through the team and the first week", "manager", 0],
    ["Two week check-in", "manager", 14],
  ],
  Offboarding: [
    ["Hand over current work", "self", -3],
    ["Return laptop, cards and keys", "self", 0],
    ["Agree the handover plan", "manager", -5],
    ["Close accounts and building access", "admin", 0],
    ["Prepare the final payslip", "admin", 5],
  ],
};
