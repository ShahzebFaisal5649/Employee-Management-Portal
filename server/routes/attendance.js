import { fail, v, isAdmin, member, canManage, visibleIds, audit, notify } from "../lib.js";
import { addDays, dayInZone, niceDay, zonedToUtc } from "../../shared/time.js";

// Attendance rows with their breaks attached.
export async function records(q, orgId, from, to, userIds) {
  if (!userIds.length) return [];
  const list = userIds.map(Number).join(",");
  const rows = await q(
    `select * from attendance where org_id=$1 and user_id in (${list}) and (work_date between $2 and $3 or clock_out is null)
     order by clock_in desc`, [orgId, from, to]);
  if (!rows.length) return [];
  const breaks = await q(`select * from breaks where attendance_id in (${rows.map((r) => r.id).join(",")}) order by start_at`);
  return rows.map((r) => ({ ...r, breaks: breaks.filter((b) => b.attendance_id === r.id) }));
}

// Where everyone is right now: in, break, done, leave or out.
export async function presence(q, org) {
  const today = dayInZone(new Date(), org.timezone);
  const map = new Map();
  const away = await q("select user_id from leave_requests where org_id=$1 and status='approved' and start_date <= $2 and end_date >= $2", [org.id, today]);
  for (const r of away) map.set(r.user_id, { state: "leave" });
  const rows = await q(
    `select a.user_id, a.clock_in, a.clock_out,
       exists(select 1 from breaks b where b.attendance_id=a.id and b.end_at is null) as on_break
     from attendance a where a.org_id=$1 and (a.work_date=$2 or a.clock_out is null) order by a.clock_in`, [org.id, today]);
  for (const r of rows) {
    const state = r.clock_out ? "done" : r.on_break ? "break" : "in";
    map.set(r.user_id, { state, clock_in: r.clock_in, clock_out: r.clock_out });
  }
  return map;
}

async function mine(q, org, userId) {
  const today = dayInZone(new Date(), org.timezone);
  const rows = await records(q, org.id, addDays(today, -13), today, [userId]);
  const open = rows.find((r) => !r.clock_out) || null;
  // An open shift that began on an earlier day and is over 16 hours old was never closed.
  const stale = !!open && open.work_date < today && Date.now() - Date.parse(open.clock_in) > 16 * 3600000;
  return { today, open, stale, records: rows };
}

export default [
  ["GET", "/clock", async ({ db, org, me }) => mine(db.query, org, me.id)],

  ["POST", "/clock", async ({ db, org, me, body }) => {
    const action = v.oneOf(body.action, ["in", "break", "resume", "out"], "Action");
    return db.tx(async (q) => {
      await q("select id from users where id=$1 for update", [me.id]);
      const state = await mine(q, org, me.id);
      const open = state.open;
      if (action === "in") {
        if (open) fail(409, "You are already clocked in.");
        await q("insert into attendance (org_id, user_id, work_date, clock_in) values ($1,$2,$3, now())", [me.org_id, me.id, state.today]);
      } else {
        if (!open) fail(409, "You are not clocked in.");
        const current = open.breaks.find((b) => !b.end_at);
        if (action === "break") {
          if (current) fail(409, "You are already on a break.");
          await q("insert into breaks (attendance_id, start_at) values ($1, now())", [open.id]);
        } else if (action === "resume") {
          if (!current) fail(409, "You are not on a break.");
          await q("update breaks set end_at=now() where id=$1", [current.id]);
        } else {
          let end = new Date();
          if (state.stale) {
            const time = v.time(body.time, "Finish time");
            end = zonedToUtc(open.work_date, time, org.timezone);
            if (end <= new Date(open.clock_in)) end = zonedToUtc(addDays(open.work_date, 1), time, org.timezone);
            if (end > new Date()) fail(400, "Finish time cannot be in the future.");
          }
          await q("update breaks set end_at=greatest(start_at, $1::timestamptz) where attendance_id=$2 and end_at is null", [end.toISOString(), open.id]);
          await q("update attendance set clock_out=$1 where id=$2", [end.toISOString(), open.id]);
        }
      }
      return mine(q, org, me.id);
    });
  }],

  ["GET", "/presence", async ({ db, org, me }) => {
    const people = await db.query(
      `select u.id, u.name, u.title, u.manager_id, d.name as department from users u
       left join departments d on d.id=u.department_id
       where u.org_id=$1 and u.status <> 'deactivated' order by d.name nulls last, u.name`, [me.org_id]);
    const map = await presence(db.query, org);
    return {
      people: people.map((p) => {
        const s = map.get(p.id) || { state: "out" };
        const detail = isAdmin(me) || p.id === me.id || (me.role === "manager" && p.manager_id === me.id);
        return { id: p.id, name: p.name, title: p.title, department: p.department || "General", state: s.state, clock_in: detail ? s.clock_in : undefined };
      }),
    };
  }],

  ["GET", "/timesheet", async ({ db, org, me, query }) => {
    const from = v.day(query.from, "Start date");
    const to = v.day(query.to, "End date");
    if (to < from || addDays(from, 92) < to) fail(400, "Choose a range of up to three months.");
    let ids = await visibleIds(db.query, me);
    if (query.user) {
      const id = v.id(query.user, "Person");
      if (!ids.includes(id)) fail(403, "You cannot see this person's timesheet.");
      ids = [id];
    }
    const people = await db.query(`select id, name, status from users where id in (${ids.map(Number).join(",") || 0}) order by name`);
    const rows = await records(db.query, org.id, from, to, ids);
    return { people, records: rows.filter((r) => r.work_date >= from && r.work_date <= to) };
  }],

  ["POST", "/attendance", async (ctx) => save(ctx, null)],
  ["PATCH", "/attendance/:id", async (ctx) => save(ctx, ctx.params.id)],
  ["DELETE", "/attendance/:id", async ({ db, me, params }) => {
    const [row] = await db.query("select * from attendance where id=$1 and org_id=$2", [v.id(params.id), me.org_id]);
    if (!row) fail(404, "Entry was not found.");
    const target = await member(db.query, me, row.user_id);
    if (!canManage(me, target) || (target.id === me.id && !isAdmin(me))) fail(403, "You cannot delete this entry.");
    await db.query("delete from attendance where id=$1", [row.id]);
    await audit(db.query, me, `${me.name} deleted a time entry of ${target.name} on ${row.work_date}`);
    return { ok: true };
  }],
];

// Checks a proposed entry against the rules and returns the instants it covers.
export async function checkEntry(q, org, userId, day, body, ignoreId = 0) {
  const start = zonedToUtc(day, v.time(body.start, "Start time"), org.timezone);
  let end = zonedToUtc(day, v.time(body.end, "End time"), org.timezone);
  if (end <= start) end = zonedToUtc(addDays(day, 1), body.end, org.timezone);
  if (end > new Date()) fail(400, "Time entries cannot end in the future.");
  const breakMin = Math.round(v.num(body.break_minutes || 0, "Break minutes", 0, 600));
  if (breakMin * 60000 >= end - start) fail(400, "The break is longer than the shift.");
  const clash = await q(
    `select 1 from attendance where user_id=$1 and id<>$2 and clock_in < $3 and coalesce(clock_out, now()) > $4`,
    [userId, ignoreId, end.toISOString(), start.toISOString()]);
  if (clash.length) fail(409, "This overlaps another time entry for the same person.");
  return { start, end, breakMin };
}

export async function writeEntry(q, org, me, { rowId, userId, day, body, note }) {
  const { start, end, breakMin } = await checkEntry(q, org, userId, day, body, rowId || 0);
  const values = [day, start.toISOString(), end.toISOString(), note, me.id];
  let entryId = rowId;
  if (rowId) {
    await q("update attendance set work_date=$1, clock_in=$2, clock_out=$3, note=$4, edited_by=$5 where id=$6", [...values, rowId]);
    await q("delete from breaks where attendance_id=$1", [rowId]);
  } else {
    [{ id: entryId }] = await q(
      "insert into attendance (work_date, clock_in, clock_out, note, edited_by, org_id, user_id) values ($1,$2,$3,$4,$5,$6,$7) returning id",
      [...values, me.org_id, userId]);
  }
  if (breakMin) {
    const mid = new Date((start.getTime() + end.getTime()) / 2 - breakMin * 30000);
    await q("insert into breaks (attendance_id, start_at, end_at) values ($1,$2,$3)", [entryId, mid.toISOString(), new Date(mid.getTime() + breakMin * 60000).toISOString()]);
  }
}

// Manual entry or correction by an admin, or by a manager for their own reports.
async function save({ db, org, me, body }, id) {
  return db.tx(async (q) => {
    let row = null;
    if (id) {
      [row] = await q("select * from attendance where id=$1 and org_id=$2", [v.id(id), me.org_id]);
      if (!row) fail(404, "Entry was not found.");
    }
    const target = await member(q, me, row ? row.user_id : body.user_id);
    if (!canManage(me, target) || (target.id === me.id && !isAdmin(me))) fail(403, "Ask your manager to correct your own time.");
    const day = v.day(body.work_date || row?.work_date, "Date");
    await writeEntry(q, org, me, { rowId: row?.id, userId: target.id, day, body, note: v.opt(body.note, "Note", 200) });
    if (target.id !== me.id) await notify(q, me.org_id, [target.id], "Your timesheet was updated", `${me.name} ${row ? "corrected" : "added"} your entry for ${niceDay(day)}.`, "/app/time");
    await audit(q, me, `${me.name} ${row ? "edited" : "added"} a time entry for ${target.name} on ${day}`);
    return { ok: true };
  });
}
