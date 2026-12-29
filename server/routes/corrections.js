// Staff ask for a clock time to be fixed; their manager approves it and the timesheet updates.
import { fail, v, isAdmin, member, canManage, visibleIds, notify, approverIds, audit } from "../lib.js";
import { dayInZone, addDays, niceDay } from "../../shared/time.js";
import { checkEntry, writeEntry } from "./attendance.js";

const LIST = `select r.*, u.name, d.name as decided_name from time_requests r join users u on u.id=r.user_id left join users d on d.id=r.decided_by`;

export default [
  ["GET", "/corrections", async ({ db, me }) => {
    const mine = await db.query(`${LIST} where r.user_id=$1 order by r.id desc limit 30`, [me.id]);
    if (!isAdmin(me) && me.role !== "manager") return { mine, team: [] };
    const ids = (await visibleIds(db.query, me)).filter((id) => id !== me.id || me.role === "owner");
    const team = ids.length ? await db.query(`${LIST} where r.user_id in (${ids.map(Number).join(",")}) and r.status <> 'cancelled'
      order by (r.status='pending') desc, r.id desc limit 60`) : [];
    return { mine, team };
  }],

  ["POST", "/corrections", async ({ db, org, me, body }) => {
    const day = v.day(body.work_date, "Date");
    const today = dayInZone(new Date(), org.timezone);
    if (day > today) fail(400, "You can only correct days that have happened.");
    if (day < addDays(today, -60)) fail(400, "Corrections go back 60 days.");
    const reason = v.str(body.reason, "Reason", { min: 3, max: 300 });
    return db.tx(async (q) => {
      let entry = null;
      if (body.entry_id) {
        [entry] = await q("select * from attendance where id=$1 and user_id=$2", [v.id(body.entry_id, "Entry"), me.id]);
        if (!entry) fail(404, "Entry was not found.");
      }
      const { breakMin } = await checkEntry(q, org, me.id, day, body, entry?.id || 0);
      if ((await q("select 1 from time_requests where user_id=$1 and work_date=$2 and status='pending'", [me.id, day])).length) fail(409, "You already have a correction waiting for that day.");
      const [row] = await q(
        `insert into time_requests (org_id, user_id, entry_id, work_date, start_time, end_time, break_minutes, reason) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
        [me.org_id, me.id, entry?.id || null, day, body.start, body.end, breakMin, reason]);
      await notify(q, me.org_id, await approverIds(q, me), `${me.name} asked for a time correction`, niceDay(day), "/app/time");
      return { id: row.id };
    });
  }],

  ["POST", "/corrections/:id/decide", async ({ db, org, me, params, body }) => {
    const status = v.oneOf(body.status, ["approved", "rejected"], "Decision");
    const note = v.opt(body.note, "Note", 300);
    return db.tx(async (q) => {
      const [r] = await q("select * from time_requests where id=$1 and org_id=$2 for update", [v.id(params.id, "Request"), me.org_id]);
      if (!r) fail(404, "Request was not found.");
      const target = await member(q, me, r.user_id);
      if (!canManage(me, target)) fail(403, "This request is not yours to decide.");
      if (target.id === me.id && me.role !== "owner") fail(403, "Someone else has to approve your own correction.");
      if (r.status !== "pending") fail(409, "This request has already been decided.");
      if (status === "approved") {
        await writeEntry(q, org, me, {
          rowId: r.entry_id, userId: target.id, day: r.work_date, note: `Correction: ${r.reason}`.slice(0, 200),
          body: { start: r.start_time, end: r.end_time, break_minutes: r.break_minutes },
        });
      }
      await q("update time_requests set status=$1, decided_by=$2, note=$3 where id=$4", [status, me.id, note, r.id]);
      if (target.id !== me.id) await notify(q, me.org_id, [target.id], `Your time correction was ${status}`, `${niceDay(r.work_date)}${note ? `. ${note}` : ""}`, "/app/time");
      await audit(q, me, `${me.name} ${status} a time correction from ${target.name}`);
      return { ok: true };
    });
  }],

  ["POST", "/corrections/:id/cancel", async ({ db, me, params }) => {
    const done = await db.query("update time_requests set status='cancelled' where id=$1 and user_id=$2 and status='pending' returning id", [v.id(params.id, "Request"), me.id]);
    if (!done.length) fail(404, "There is no waiting request to withdraw.");
    return { ok: true };
  }],
];
