import { fail, v, isAdmin, needAdmin, visibleIds, audit } from "../lib.js";
import { addDays, dayInZone, daysBetween, isTimeZone, weekday } from "../../shared/time.js";
import { workedMinutes } from "../../shared/rules.js";
import { presence, records } from "./attendance.js";
import { addExample, removeExample } from "../example.js";

const list = (ids) => ids.map(Number).join(",") || "0";

export default [
  ["GET", "/dashboard", async ({ db, org, me }) => {
    const q = db.query;
    const today = dayInZone(new Date(), org.timezone);
    const planner = isAdmin(me) || me.role === "manager";
    const ids = planner ? await visibleIds(q, me) : [me.id];
    const people = await q(`select u.id, u.name, u.is_example, d.name as department from users u left join departments d on d.id=u.department_id
      where u.id in (${list(ids)}) and u.status <> 'deactivated'`);
    const active = people.map((p) => p.id);
    const now = await presence(q, org);
    const counts = { in: 0, break: 0, done: 0, leave: 0, out: 0 };
    for (const id of active) counts[now.get(id)?.state || "out"]++;

    const rows = await records(q, org.id, addDays(today, -20), today, active);
    const days = daysBetween(addDays(today, -20), today).filter((d) => org.work_days.includes(weekday(d))).slice(-12);
    const trend = days.map((day) => {
      const mine = rows.filter((r) => r.work_date === day);
      return { day, people: new Set(mine.map((r) => r.user_id)).size, hours: Math.round(mine.reduce((t, r) => t + workedMinutes(r), 0) / 6) / 10 };
    });

    const departments = {};
    for (const p of people) departments[p.department || "No department"] = (departments[p.department || "No department"] || 0) + 1;

    const pending = planner ? await q(
      `select r.id, r.start_date, r.end_date, r.days, u.name, t.name as type from leave_requests r
       join users u on u.id=r.user_id join leave_types t on t.id=r.type_id
       where r.status='pending' and r.user_id in (${list(ids.filter((id) => me.role === "owner" || id !== me.id))}) order by r.start_date limit 6`) : [];
    const away = await q(
      `select r.id, r.start_date, r.end_date, u.id as user_id, u.name from leave_requests r join users u on u.id=r.user_id
       where r.org_id=$1 and r.status='approved' and r.end_date >= $2 and r.start_date <= $3 order by r.start_date limit 8`,
      [org.id, today, addDays(today, 14)]);
    const byType = await q(
      `select t.name, coalesce(sum(r.days),0) as days from leave_types t
       left join leave_requests r on r.type_id=t.id and r.status='approved' and r.start_date between $2 and $3 and r.user_id in (${list(active)})
       where t.org_id=$1 group by t.id, t.name order by t.id`, [org.id, `${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`]);
    const news = await q("select id, title, body, created_at, pinned from announcements where org_id=$1 order by pinned desc, created_at desc limit 3", [org.id]);
    const toAck = await q(
      `select d.id, d.title from documents d where d.org_id=$1 and d.needs_ack
       and not exists (select 1 from document_acks a where a.document_id=d.id and a.user_id=$2) limit 5`, [org.id, me.id]);
    const myShifts = await q("select * from shifts where user_id=$1 and published and day >= $2 order by day, start_time limit 5", [me.id, today]);
    const [setup] = await q(
      `select (select count(*)::int from users where org_id=$1) as people,
              (select count(*)::int from departments where org_id=$1) as departments,
              (select count(*)::int from users where org_id=$1 and salary>0) as salaries,
              (select count(*)::int from holidays where org_id=$1) as holidays,
              (select count(*)::int from users where org_id=$1 and is_example) as example`, [org.id]);
    // Things waiting on this person in the newer workflows.
    const others = ids.filter((id) => me.role === "owner" || id !== me.id);
    const n = async (sql, params) => Number((await q(sql, params))[0].n);
    const attention = {
      expenses: planner ? await n(`select count(*)::int as n from expenses where status='pending' and user_id in (${list(others)})`) : 0,
      corrections: planner ? await n(`select count(*)::int as n from time_requests where status='pending' and user_id in (${list(others)})`) : 0,
      cover: planner ? await n(`select count(*)::int as n from shift_swaps where status='accepted' and from_user in (${list(others)})`) : 0,
      offers: await n(`select count(*)::int as n from shift_swaps s join shifts h on h.id=s.shift_id where s.org_id=$1 and s.status='open' and h.day >= $2
        and s.from_user <> $3 and (s.to_user is null or s.to_user=$3)`, [org.id, today, me.id]),
      tasks: await n("select count(*)::int as n from tasks where assignee_id=$1 and done_at is null", [me.id]),
      equipment: await n("select count(*)::int as n from assets where holder_id=$1 and status='assigned' and received_at is null", [me.id]),
    };

    return { attention, today, counts, headcount: active.length, trend, departments, pending, away, byType, news, toAck, myShifts, setup };
  }],

  ["GET", "/reports", async ({ db, org, me, query }) => {
    if (!isAdmin(me) && me.role !== "manager") fail(403, "Reports are for managers and admins.");
    const from = v.day(query.from, "Start date");
    const to = v.day(query.to, "End date");
    if (to < from || addDays(from, 92) < to) fail(400, "Choose a range of up to three months.");
    const ids = await visibleIds(db.query, me);
    const people = await db.query(`select u.id, u.name, d.name as department from users u left join departments d on d.id=u.department_id
      where u.id in (${list(ids)}) and u.status <> 'deactivated' order by d.name nulls last, u.name`);
    const rows = await records(db.query, org.id, from, to, people.map((p) => p.id));
    const leave = await db.query(
      `select r.user_id, sum(r.days) as days from leave_requests r where r.status='approved' and r.org_id=$1
       and r.start_date between $2 and $3 group by r.user_id`, [org.id, from, to]);
    return {
      people: people.map((p) => ({ ...p, leave_days: Number(leave.find((l) => l.user_id === p.id)?.days || 0) })),
      records: rows.filter((r) => r.work_date >= from && r.work_date <= to),
    };
  }],

  ["GET", "/search", async ({ db, me, query }) => {
    const term = `%${String(query.q || "").slice(0, 60).replace(/[%_\\]/g, "\\$&")}%`;
    return {
      people: await db.query("select id, name, title from users where org_id=$1 and status <> 'deactivated' and (name ilike $2 or email ilike $2 or title ilike $2) order by name limit 6", [me.org_id, term]),
      documents: await db.query(`select id, title from documents where org_id=$1 and title ilike $2 ${isAdmin(me) ? "" : `and (owner_id is null or owner_id=${Number(me.id)})`} limit 4`, [me.org_id, term]),
      announcements: await db.query("select id, title from announcements where org_id=$1 and title ilike $2 order by created_at desc limit 4", [me.org_id, term]),
    };
  }],

  ["GET", "/settings", async ({ db, me }) => ({
    departments: await db.query(
      `select d.id, d.name, count(u.id)::int as people from departments d left join users u on u.department_id=d.id
       where d.org_id=$1 group by d.id order by d.name`, [me.org_id]),
    leaveTypes: await db.query("select * from leave_types where org_id=$1 order by id", [me.org_id]),
    holidays: await db.query("select * from holidays where org_id=$1 order by day", [me.org_id]),
    audit: isAdmin(me) ? await db.query("select id, action, at from audit where org_id=$1 order by id desc limit 50", [me.org_id]) : [],
  })],

  ["PATCH", "/company", async ({ db, me, body }) => {
    needAdmin(me);
    const days = Array.isArray(body.work_days) ? [...new Set(body.work_days.map(Number))].filter((d) => d >= 0 && d <= 6).sort() : [];
    if (!days.length) fail(400, "Pick at least one working day.");
    if (!isTimeZone(body.timezone)) fail(400, "Choose a time zone.");
    if (!/^[A-Z]{3}$/.test(body.currency || "")) fail(400, "Currency is a three letter code such as USD.");
    await db.query(
      `update orgs set name=$1, timezone=$2, currency=$3, work_days=$4, work_start=$5, work_end=$6,
       standard_minutes=$7, break_limit=$8, overtime_multiplier=$9 where id=$10`,
      [v.str(body.name, "Company name", { min: 2, max: 80 }), body.timezone, body.currency, JSON.stringify(days),
        v.time(body.work_start, "Start of day"), v.time(body.work_end, "End of day"),
        Math.round(v.num(body.standard_minutes, "Standard hours", 60, 960)), Math.round(v.num(body.break_limit, "Break allowance", 0, 240)),
        v.num(body.overtime_multiplier, "Overtime rate", 0, 4), me.org_id]);
    await audit(db.query, me, `${me.name} updated company settings`);
    return { ok: true };
  }],

  ["POST", "/departments", async ({ db, me, body }) => {
    needAdmin(me);
    const name = v.str(body.name, "Department name", { max: 60 });
    const rows = await db.query("insert into departments (org_id, name) values ($1,$2) on conflict do nothing returning id", [me.org_id, name]);
    if (!rows.length) fail(409, "That department already exists.");
    return { id: rows[0].id };
  }],
  ["DELETE", "/departments/:id", async ({ db, me, params }) => {
    needAdmin(me);
    await db.query("delete from departments where id=$1 and org_id=$2", [v.id(params.id), me.org_id]);
    return { ok: true };
  }],

  ["POST", "/leave-types", async ({ db, me, body }) => {
    needAdmin(me);
    const rows = await db.query("insert into leave_types (org_id, name, days_per_year, paid) values ($1,$2,$3,$4) on conflict do nothing returning id",
      [me.org_id, v.str(body.name, "Name", { max: 40 }), v.num(body.days_per_year, "Days a year", 0, 366), !!body.paid]);
    if (!rows.length) fail(409, "That leave type already exists.");
    return { ok: true };
  }],
  ["PATCH", "/leave-types/:id", async ({ db, me, params, body }) => {
    needAdmin(me);
    await db.query("update leave_types set days_per_year=$1 where id=$2 and org_id=$3",
      [v.num(body.days_per_year, "Days a year", 0, 366), v.id(params.id), me.org_id]);
    return { ok: true };
  }],
  ["DELETE", "/leave-types/:id", async ({ db, me, params }) => {
    needAdmin(me);
    const id = v.id(params.id);
    if ((await db.query("select 1 from leave_requests where type_id=$1 and org_id=$2 limit 1", [id, me.org_id])).length) fail(409, "This leave type has requests, so it has to stay.");
    await db.query("delete from leave_types where id=$1 and org_id=$2", [id, me.org_id]);
    return { ok: true };
  }],

  ["POST", "/example", async ({ db, org, me }) => {
    needAdmin(me);
    return db.tx((q) => addExample(q, org, me));
  }],
  ["DELETE", "/example", async ({ db, me }) => {
    needAdmin(me);
    return db.tx((q) => removeExample(q, me));
  }],
];
