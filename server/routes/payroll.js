import { fail, v, isAdmin, needAdmin, notify, audit } from "../lib.js";
import { monthRange, niceMonth } from "../../shared/time.js";
import { computePayslip, netPay } from "../../shared/rules.js";
import { records } from "./attendance.js";
import { holidayDays } from "./leave.js";

const SLIP = `select p.*, u.name, u.title, u.email, d.name as department, r.period, r.status
  from payslips p join payroll_runs r on r.id=p.run_id join users u on u.id=p.user_id
  left join departments d on d.id=u.department_id`;

async function run(q, me, id) {
  const [row] = await q("select * from payroll_runs where id=$1 and org_id=$2", [v.id(id, "Payroll run"), me.org_id]);
  return row || fail(404, "Payroll run was not found.");
}

async function calculate(q, org, runRow) {
  const [from, to] = monthRange(runRow.period);
  const people = await q("select * from users where org_id=$1 and status <> 'deactivated' and salary > 0 and (start_date is null or start_date <= $2)", [org.id, to]);
  if (!people.length) fail(400, "No one has a salary for this month yet. Add salaries on people's profiles first.");
  const holidays = await holidayDays(q, org.id);
  const leave = await q(
    `select l.* from leave_requests l join leave_types t on t.id=l.type_id
     where l.org_id=$1 and l.status='approved' and not t.paid and l.start_date <= $2 and l.end_date >= $3`, [org.id, to, from]);
  const attendance = await records(q, org.id, from, to, people.map((p) => p.id));
  // Keep hand-entered adjustments when a draft is recalculated.
  const old = await q("select user_id, adjustments from payslips where run_id=$1", [runRow.id]);
  await q("delete from payslips where run_id=$1", [runRow.id]);
  await q("update expenses set run_id=null where run_id=$1 and status='approved'", [runRow.id]);
  for (const p of people) {
    const s = computePayslip({
      salary: Number(p.salary), startDate: p.start_date, period: runRow.period, workDays: org.work_days, holidays,
      unpaidLeave: leave.filter((l) => l.user_id === p.id), attendance: attendance.filter((a) => a.user_id === p.id),
      standardMinutes: org.standard_minutes, multiplier: Number(org.overtime_multiplier),
    });
    const adjustments = (old.find((o) => o.user_id === p.id)?.adjustments || []).filter((a) => !a.auto);
    const claims = await q("update expenses set run_id=$1 where org_id=$2 and user_id=$3 and status='approved' and run_id is null and spent_on <= $4 returning amount", [runRow.id, org.id, p.id, to]);
    if (claims.length) {
      const amount = Math.round(claims.reduce((t, c) => t + Number(c.amount), 0) * 100) / 100;
      adjustments.push({ label: `Expense claims (${claims.length})`, amount, auto: true });
    }
    const net = netPay({ base: s.base, unpaid_deduction: s.unpaidDeduction, overtime_pay: s.overtimePay, adjustments });
    await q(`insert into payslips (run_id, org_id, user_id, base, working_days, unpaid_days, unpaid_deduction, overtime_minutes, overtime_pay, adjustments, net)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [runRow.id, org.id, p.id, s.base, s.workingDays, s.unpaidDays, s.unpaidDeduction, s.overtimeMinutes, s.overtimePay, JSON.stringify(adjustments), net]);
  }
}

export default [
  ["GET", "/payroll", async ({ db, me }) => {
    const mine = await db.query(`${SLIP} where p.user_id=$1 and r.status='final' order by r.period desc`, [me.id]);
    if (!isAdmin(me)) return { mine, runs: [] };
    const runs = await db.query(
      `select r.*, count(p.id)::int as people, coalesce(sum(p.net),0) as total from payroll_runs r
       left join payslips p on p.run_id=r.id where r.org_id=$1 group by r.id order by r.period desc`, [me.org_id]);
    return { mine, runs };
  }],

  ["POST", "/payroll", async ({ db, org, me, body }) => {
    needAdmin(me);
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(body.period || "")) fail(400, "Choose a month.");
    return db.tx(async (q) => {
      let [row] = await q("select * from payroll_runs where org_id=$1 and period=$2 for update", [org.id, body.period]);
      if (row?.status === "final") fail(409, "That month is already finalised.");
      if (!row) [row] = await q("insert into payroll_runs (org_id, period) values ($1,$2) returning *", [org.id, body.period]);
      await calculate(q, org, row);
      await audit(q, me, `${me.name} calculated payroll for ${body.period}`);
      return { id: row.id };
    });
  }],

  ["GET", "/payroll/:id", async ({ db, me, params }) => {
    needAdmin(me);
    const row = await run(db.query, me, params.id);
    return { run: row, slips: await db.query(`${SLIP} where p.run_id=$1 order by u.name`, [row.id]) };
  }],

  ["PATCH", "/payslips/:id", async ({ db, me, params, body }) => {
    needAdmin(me);
    if (!Array.isArray(body.adjustments) || body.adjustments.length > 10) fail(400, "Add up to ten adjustments.");
    const adjustments = body.adjustments.map((a) => ({
      label: v.str(a?.label, "Adjustment name", { max: 60 }), amount: v.num(a?.amount, "Amount", -10000000, 10000000),
    }));
    return db.tx(async (q) => {
      const [slip] = await q(`${SLIP} where p.id=$1 and p.org_id=$2`, [v.id(params.id, "Payslip"), me.org_id]);
      if (!slip) fail(404, "Payslip was not found.");
      if (slip.status === "final") fail(409, "A finalised payslip cannot be changed.");
      // Lines the payroll run added itself (expense claims) cannot be edited away here.
      const all = [...adjustments, ...slip.adjustments.filter((a) => a.auto)];
      await q("update payslips set adjustments=$1, net=$2 where id=$3", [JSON.stringify(all), netPay({ ...slip, adjustments: all }), slip.id]);
      return { ok: true };
    });
  }],

  ["POST", "/payroll/:id/finalise", async ({ db, me, params }) => {
    needAdmin(me);
    const row = await run(db.query, me, params.id);
    const done = await db.query("update payroll_runs set status='final', finalised_at=now() where id=$1 and status='draft' returning id", [row.id]);
    if (!done.length) fail(409, "That month is already finalised.");
    await db.query("update expenses set status='paid' where run_id=$1 and status='approved'", [row.id]);
    const slips = await db.query("select user_id from payslips where run_id=$1", [row.id]);
    await notify(db.query, me.org_id, slips.map((s) => s.user_id).filter((id) => id !== me.id), "Your payslip is ready", niceMonth(row.period), "/app/payroll");
    await audit(db.query, me, `${me.name} finalised payroll for ${row.period}`);
    return { ok: true };
  }],

  ["DELETE", "/payroll/:id", async ({ db, me, params }) => {
    needAdmin(me);
    const row = await run(db.query, me, params.id);
    if (row.status === "final") fail(409, "A finalised month cannot be deleted.");
    await db.query("delete from payroll_runs where id=$1", [row.id]);
    return { ok: true };
  }],
];
