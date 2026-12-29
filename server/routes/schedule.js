import { fail, v, isAdmin, member, canManage, notify, audit } from "../lib.js";
import { addDays, niceDay } from "../../shared/time.js";
import { shiftsClash } from "../../shared/rules.js";

const needScheduler = (me) => isAdmin(me) || me.role === "manager" || fail(403, "Only managers and admins can change the schedule.");
const scope = (me) => (isAdmin(me) ? "" : ` and user_id in (select id from users where manager_id=${Number(me.id)} or id=${Number(me.id)})`);

export async function clashes(q, userId, shift) {
  const near = await q("select day, start_time, end_time from shifts where user_id=$1 and day between $2 and $3", [userId, addDays(shift.day, -1), addDays(shift.day, 1)]);
  return near.some((other) => shiftsClash(shift, other));
}

export default [
  ["GET", "/shifts", async ({ db, me, query }) => {
    const week = v.day(query.week, "Week");
    const end = addDays(week, 6);
    const planner = isAdmin(me) || me.role === "manager";
    const people = await db.query(
      `select u.id, u.name, u.title, u.manager_id, d.name as department from users u left join departments d on d.id=u.department_id
       where u.org_id=$1 and u.status <> 'deactivated' order by u.name`, [me.org_id]);
    let shifts = await db.query("select * from shifts where org_id=$1 and day between $2 and $3 order by day, start_time", [me.org_id, week, end]);
    const editable = new Set(planner ? people.filter((p) => canManage(me, p)).map((p) => p.id) : []);
    shifts = shifts.filter((s) => s.published || editable.has(s.user_id));
    const leave = await db.query("select user_id, start_date, end_date from leave_requests where org_id=$1 and status='approved' and start_date <= $2 and end_date >= $3", [me.org_id, end, week]);
    return { people: people.map((p) => ({ ...p, editable: editable.has(p.id) })), shifts, leave };
  }],

  ["POST", "/shifts", async ({ db, me, body }) => {
    needScheduler(me);
    const target = await member(db.query, me, body.user_id);
    if (!canManage(me, target)) fail(403, "You can only schedule your own team.");
    const day = v.day(body.day);
    const start = v.time(body.start_time, "Start time");
    const end = v.time(body.end_time, "End time");
    if (start === end) fail(400, "Start and end are the same time.");
    if (await clashes(db.query, target.id, { day, start_time: start, end_time: end })) fail(409, "This overlaps another shift for the same person.");
    const [onLeave] = await db.query("select 1 from leave_requests where user_id=$1 and status='approved' and start_date <= $2 and end_date >= $2", [target.id, day]);
    if (onLeave) fail(409, `${target.name} is on approved leave that day.`);
    await db.query("insert into shifts (org_id, user_id, day, start_time, end_time, label) values ($1,$2,$3,$4,$5,$6)",
      [me.org_id, target.id, day, start, end, v.opt(body.label, "Label", 40)]);
    return { ok: true };
  }],

  ["DELETE", "/shifts/:id", async ({ db, me, params }) => {
    needScheduler(me);
    const [shift] = await db.query(`select id from shifts where id=$1 and org_id=$2${scope(me)}`, [v.id(params.id), me.org_id]);
    if (!shift) fail(404, "Shift was not found.");
    await db.query("delete from shifts where id=$1", [shift.id]);
    return { ok: true };
  }],

  ["POST", "/shifts/publish", async ({ db, me, body }) => {
    needScheduler(me);
    const week = v.day(body.week, "Week");
    const rows = await db.query(`update shifts set published=true where org_id=$1 and day between $2 and $3 and not published${scope(me)} returning user_id`,
      [me.org_id, week, addDays(week, 6)]);
    await notify(db.query, me.org_id, rows.map((r) => r.user_id).filter((id) => id !== me.id), "Your shifts are published", `Week of ${niceDay(week)}`, "/app/schedule");
    if (rows.length) await audit(db.query, me, `${me.name} published ${rows.length} shift(s) for the week of ${week}`);
    return { published: rows.length };
  }],

  // Copy the previous week onto this one, skipping days people are on leave or already have a shift.
  ["POST", "/shifts/copy", async ({ db, me, body }) => {
    needScheduler(me);
    const week = v.day(body.week, "Week");
    const rows = await db.query(
      `insert into shifts (org_id, user_id, day, start_time, end_time, label)
       select org_id, user_id, day + 7, start_time, end_time, label from shifts s
       where org_id=$1 and day between $2 and $3${scope(me)}
         and not exists (select 1 from shifts t where t.user_id=s.user_id and t.day=s.day+7)
         and not exists (select 1 from leave_requests l where l.user_id=s.user_id and l.status='approved' and s.day+7 between l.start_date and l.end_date)
       returning id`, [me.org_id, addDays(week, -7), addDays(week, -1)]);
    if (!rows.length) fail(409, "There was nothing to copy from the previous week.");
    return { copied: rows.length };
  }],
];
