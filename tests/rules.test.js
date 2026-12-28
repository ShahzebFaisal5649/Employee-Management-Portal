import test from "node:test";
import assert from "node:assert/strict";
import { zonedToUtc, dayInZone, weekStart, isDay } from "../shared/time.js";
import { leaveDays, workedMinutes, computePayslip, netPay, balanceOf } from "../shared/rules.js";

const workDays = [1, 2, 3, 4, 5];

test("dates respect the workspace time zone", () => {
  assert.equal(zonedToUtc("2026-07-01", "09:00", "Europe/London").toISOString(), "2026-07-01T08:00:00.000Z");
  assert.equal(zonedToUtc("2026-01-15", "00:30", "Asia/Karachi").toISOString(), "2026-01-14T19:30:00.000Z");
  assert.equal(dayInZone("2026-01-14T19:30:00Z", "Asia/Karachi"), "2026-01-15");
  assert.equal(weekStart("2026-11-01"), "2026-10-26");
  assert.equal(isDay("2026-02-30"), false);
});

test("leave skips weekends and holidays, and halves a half day", () => {
  assert.equal(leaveDays({ from: "2026-12-24", to: "2026-12-29", workDays, holidays: ["2026-12-25"] }), 3);
  assert.equal(leaveDays({ from: "2026-12-28", to: "2026-12-28", halfDay: true, workDays, holidays: [] }), 0.5);
  assert.deepEqual(balanceOf(20, [{ status: "approved", days: 3 }, { status: "pending", days: 2 }, { status: "rejected", days: 9 }]),
    { allowance: 20, used: 3, pending: 2, left: 15 });
});

test("worked time subtracts breaks", () => {
  assert.equal(workedMinutes({
    clock_in: "2026-03-02T09:00:00Z", clock_out: "2026-03-02T17:30:00Z",
    breaks: [{ start_at: "2026-03-02T12:00:00Z", end_at: "2026-03-02T12:45:00Z" }],
  }), 465);
});

test("payslip: pro-rata start, unpaid leave and overtime", () => {
  // March 2026 has 22 working days; 26,400 a year is 2,200 a month, 100 a day.
  const input = {
    salary: 26400, startDate: null, period: "2026-03", workDays, holidays: [], standardMinutes: 480, multiplier: 1.5,
    unpaidLeave: [{ start_date: "2026-03-09", end_date: "2026-03-10", half_day: false }],
    attendance: [{ work_date: "2026-03-02", clock_in: "2026-03-02T09:00:00Z", clock_out: "2026-03-02T18:00:00Z", breaks: [] }],
  };
  const slip = computePayslip(input);
  assert.equal(slip.base, 2200);
  assert.equal(slip.unpaidDeduction, 200);
  assert.equal(slip.overtimeMinutes, 60);
  assert.equal(slip.overtimePay, 18.75);
  assert.equal(slip.net, 2018.75);
  assert.equal(computePayslip({ ...input, startDate: "2026-03-16", unpaidLeave: [], attendance: [] }).base, 1200);
  assert.equal(netPay({ base: 100, unpaid_deduction: 0, overtime_pay: 0, adjustments: [{ amount: -500 }] }), 0);
});
