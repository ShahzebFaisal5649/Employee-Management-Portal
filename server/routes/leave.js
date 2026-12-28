import { fail, v, isAdmin, needAdmin, member, canManage, visibleIds, notify, adminIds, audit } from "../lib.js";
import { dayInZone, addDays, niceDay } from "../../shared/time.js";
import { leaveDays, balanceOf } from "../../shared/rules.js";

export const holidayDays = async (q, orgId) => (await q("select day from holidays where org_id=$1", [orgId])).map((h) => h.day);

const REQUEST = `select r.*, t.name as type, t.paid, u.name, u.title, u.manager_id, d.name as decided_name
  from leave_requests r join leave_types t on t.id=r.type_id join users u on u.id=r.user_id
  left join users d on d.id=r.decided_by`;

export async function balances(q, org, userId, year) {
  const types = await q("select * from leave_types where org_id=$1 order by id", [org.id]);
  const requests = await q(
    "select type_id, status, days from leave_requests where user_id=$1 and start_date between $2 and $3",
    [userId, `${year}-01-01`, `${year}-12-31`]);
  return types.map((t) => ({
    type_id: t.id, name: t.name, paid: t.paid, unlimited: Number(t.days_per_year) === 0,
    ...balanceOf(Number(t.days_per_year), requests.filter((r) => r.type_id === t.id)),
  }));
}

export default [
  ["GET", "/leave", async ({ db, org, me, query }) => {
    let userId = me.id;
    if (query.user) {
      const target = await member(db.query, me, query.user);
      if (target.id !== me.id && !canManage(me, target)) fail(403, "You cannot see this person's leave.");
      userId = target.id;
    }
    const year = dayInZone(new Date(), org.timezone).slice(0, 4);
    return {
      year,
      balances: await balances(db.query, org, userId, year),
      requests: await db.query(`${REQUEST} where r.user_id=$1 order by r.start_date desc`, [userId]),
      holidays: await db.query("select * from holidays where org_id=$1 order by day", [org.id]),
    };
  }],

  ["POST", "/leave", async ({ db, org, me, body }) => {
    const from = v.day(body.start_date, "Start date");
    const to = v.day(body.end_date, "End date");
    const half = !!body.half_day;
    const today = dayInZone(new Date(), org.timezone);
    if (to < from) fail(400, "The end date is before the start date.");
    if (from.slice(0, 4) !== to.slice(0, 4)) fail(400, "Split a request that crosses the new year into two.");
    if (half && from !== to) fail(400, "A half day is a single date.");
    if (from < addDays(today, -30)) fail(400, "Leave older than 30 days cannot be requested.");
    if (from > addDays(today, 730)) fail(400, "That date is too far ahead.");
    const reason = v.opt(body.reason, "Reason", 300);
    return db.tx(async (q) => {
      await q("select id from users where id=$1 for update", [me.id]);
      const [type] = await q("select * from leave_types where id=$1 and org_id=$2", [v.id(body.type_id, "Leave type"), me.org_id]);
      if (!type) fail(400, "Choose a leave type.");
      const days = leaveDays({ from, to, halfDay: half, workDays: org.work_days, holidays: await holidayDays(q, me.org_id) });
      if (!days) fail(400, "Those dates are all days off, so no leave is needed.");
      const [overlap] = await q(
        "select start_date, end_date, status from leave_requests where user_id=$1 and status in ('pending','approved') and start_date <= $2 and end_date >= $3",
        [me.id, to, from]);
      if (overlap) fail(409, `These dates overlap your ${overlap.status} request from ${niceDay(overlap.start_date)} to ${niceDay(overlap.end_date)}.`);
      const balance = (await balances(q, org, me.id, from.slice(0, 4))).find((b) => b.type_id === type.id);
      if (!balance.unlimited && days > balance.left) fail(400, `Only ${balance.left} day(s) of ${type.name.toLowerCase()} are left.`);
      await q("insert into leave_requests (org_id, user_id, type_id, start_date, end_date, half_day, days, reason) values ($1,$2,$3,$4,$5,$6,$7,$8)",
        [me.org_id, me.id, type.id, from, to, half, days, reason]);
      const approvers = me.manager_id ? [me.manager_id] : await adminIds(q, me.org_id);
      await notify(q, me.org_id, approvers.filter((id) => id !== me.id), `${me.name} requested leave`, `${type.name}, ${niceDay(from)} to ${niceDay(to)} (${days} day(s))`, "/app/leave/approvals");
      return { ok: true, days };
    });
  }],

  ["POST", "/leave/:id/cancel", async ({ db, org, me, params }) => {
    const today = dayInZone(new Date(), org.timezone);
    return db.tx(async (q) => {
      const [r] = await q("select * from leave_requests where id=$1 and user_id=$2", [v.id(params.id, "Request"), me.id]);
      if (!r) fail(404, "Request was not found.");
      const upcoming = r.status === "approved" && r.start_date > today;
      if (r.status !== "pending" && !upcoming) fail(409, "Only pending or not yet started leave can be cancelled.");
      await q("update leave_requests set status='cancelled' where id=$1", [r.id]);
      if (upcoming && r.decided_by) await notify(q, me.org_id, [r.decided_by], `${me.name} cancelled approved leave`, `${niceDay(r.start_date)} to ${niceDay(r.end_date)}`, "/app/leave/calendar");
      return { ok: true };
    });
  }],

  ["GET", "/approvals", async ({ db, me }) => {
    if (!isAdmin(me) && me.role !== "manager") fail(403, "You have no approvals.");
    const ids = (await visibleIds(db.query, me)).filter((id) => me.role === "owner" || id !== me.id);
    if (!ids.length) return { requests: [] };
    return { requests: await db.query(`${REQUEST} where r.user_id in (${ids.map(Number).join(",")}) and r.status <> 'cancelled'
      order by (r.status='pending') desc, r.created_at desc limit 200`) };
  }],

  ["POST", "/leave/:id/decide", async ({ db, me, params, body }) => {
    const status = v.oneOf(body.status, ["approved", "rejected"], "Decision");
    const note = v.opt(body.note, "Note", 300);
    return db.tx(async (q) => {
      const [r] = await q("select * from leave_requests where id=$1 and org_id=$2 for update", [v.id(params.id, "Request"), me.org_id]);
      if (!r) fail(404, "Request was not found.");
      const target = await member(q, me, r.user_id);
      if (!canManage(me, target)) fail(403, "This request is not yours to decide.");
      if (target.id === me.id && me.role !== "owner") fail(403, "Someone else has to approve your own leave.");
      if (r.status !== "pending") fail(409, "This request has already been decided.");
      await q("update leave_requests set status=$1, decided_by=$2, decided_at=now(), note=$3 where id=$4", [status, me.id, note, r.id]);
      if (target.id !== me.id) await notify(q, me.org_id, [target.id], `Your leave was ${status}`, `${niceDay(r.start_date)} to ${niceDay(r.end_date)}${note ? `. ${note}` : ""}`, "/app/leave");
      await audit(q, me, `${me.name} ${status} leave for ${target.name}`);
      return { ok: true };
    });
  }],

  ["GET", "/calendar", async ({ db, me, query }) => {
    const from = v.day(query.from, "Start date");
    const to = v.day(query.to, "End date");
    const visible = new Set(await visibleIds(db.query, me));
    const rows = await db.query(`${REQUEST} where r.org_id=$1 and r.status in ('approved','pending') and r.start_date <= $2 and r.end_date >= $3 order by u.name`,
      [me.org_id, to, from]);
    return {
      // Colleagues see that someone is away; the type and pending requests stay with their approvers.
      leave: rows.filter((r) => visible.has(r.user_id) || r.status === "approved").map((r) => ({
        id: r.id, user_id: r.user_id, name: r.name, start_date: r.start_date, end_date: r.end_date,
        status: r.status, type: visible.has(r.user_id) ? r.type : "Away",
      })),
      holidays: await db.query("select * from holidays where org_id=$1 and day between $2 and $3", [me.org_id, from, to]),
    };
  }],

  ["POST", "/holidays", async ({ db, me, body }) => {
    needAdmin(me);
    await db.query("insert into holidays (org_id, day, name) values ($1,$2,$3) on conflict (org_id, day) do update set name=excluded.name",
      [me.org_id, v.day(body.day), v.str(body.name, "Holiday name", { max: 80 })]);
    return { ok: true };
  }],
  ["DELETE", "/holidays/:id", async ({ db, me, params }) => {
    needAdmin(me);
    await db.query("delete from holidays where id=$1 and org_id=$2", [v.id(params.id), me.org_id]);
    return { ok: true };
  }],
];
