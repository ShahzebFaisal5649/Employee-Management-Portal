// Shift cover: offer a published shift, a colleague takes it, a manager signs it off.
import { fail, v, isAdmin, member, canManage, notify, approverIds, audit } from "../lib.js";
import { dayInZone, niceDay } from "../../shared/time.js";
import { clashes } from "./schedule.js";

const LIST = `select s.*, h.day, h.start_time, h.end_time, h.label, f.name as from_name, f.manager_id as from_manager, t.name as to_name
  from shift_swaps s join shifts h on h.id=s.shift_id join users f on f.id=s.from_user left join users t on t.id=s.to_user`;

async function swap(q, me, id) {
  const [row] = await q(`${LIST} where s.id=$1 and s.org_id=$2`, [v.id(id, "Request"), me.org_id]);
  return row || fail(404, "Request was not found.");
}

const upcoming = (org, shift) => shift.day >= dayInZone(new Date(), org.timezone) || fail(409, "That shift has already passed.");

async function free(q, userId, shift, who) {
  const [away] = await q("select 1 from leave_requests where user_id=$1 and status='approved' and start_date <= $2 and end_date >= $2", [userId, shift.day]);
  if (away) fail(409, `${who} on approved leave that day.`);
  if (await clashes(q, userId, shift)) fail(409, `${who} already working at that time.`);
}

export default [
  ["GET", "/swaps", async ({ db, org, me }) => {
    const today = dayInZone(new Date(), org.timezone);
    const rows = await db.query(`${LIST} where s.org_id=$1 and s.status <> 'cancelled' and h.day >= $2 order by h.day, s.id`, [me.org_id, today]);
    const signs = (r) => (isAdmin(me) || (me.role === "manager" && r.from_manager === me.id)) && (me.role === "owner" || (r.from_user !== me.id && r.to_user !== me.id));
    return {
      swaps: rows
        .filter((r) => r.from_user === me.id || r.to_user === me.id || (r.status === "open" && !r.to_user) || canManage(me, { manager_id: r.from_manager }))
        .map((r) => ({
          ...r, from_manager: undefined,
          can_take: r.status === "open" && r.from_user !== me.id && (!r.to_user || r.to_user === me.id),
          can_sign: r.status === "accepted" && signs(r),
          mine: r.from_user === me.id,
        })),
    };
  }],

  ["POST", "/swaps", async ({ db, org, me, body }) => {
    const reason = v.opt(body.reason, "Reason", 200);
    return db.tx(async (q) => {
      const [shift] = await q("select * from shifts where id=$1 and org_id=$2 and user_id=$3 and published", [v.id(body.shift_id, "Shift"), me.org_id, me.id]);
      if (!shift) fail(404, "Shift was not found.");
      if (shift.day < dayInZone(new Date(), org.timezone)) fail(400, "That shift has already passed.");
      if ((await q("select 1 from shift_swaps where shift_id=$1 and status in ('open','accepted')", [shift.id])).length) fail(409, "Cover has already been asked for this shift.");
      let to = null;
      if (body.to_user) {
        const target = await member(q, me, body.to_user);
        if (target.id === me.id || target.status !== "active") fail(400, "Choose a colleague who can sign in.");
        to = target.id;
      }
      await q("insert into shift_swaps (org_id, shift_id, from_user, to_user, reason) values ($1,$2,$3,$4,$5)", [me.org_id, shift.id, me.id, to, reason]);
      if (to) await notify(q, me.org_id, [to], `${me.name} asked you to cover a shift`, `${niceDay(shift.day)}, ${shift.start_time} to ${shift.end_time}`, "/app/schedule");
      return { ok: true };
    });
  }],

  ["POST", "/swaps/:id/accept", async ({ db, org, me, params }) => db.tx(async (q) => {
    const r = await swap(q, me, params.id);
    if (r.from_user === me.id || (r.to_user && r.to_user !== me.id)) fail(403, "This shift was not offered to you.");
    upcoming(org, r);
    await free(q, me.id, r, "You are");
    const done = await q("update shift_swaps set status='accepted', to_user=$1 where id=$2 and status='open' returning id", [me.id, r.id]);
    if (!done.length) fail(409, "Someone else has already taken this shift.");
    const from = await member(q, me, r.from_user);
    await notify(q, me.org_id, [from.id, ...(await approverIds(q, from))].filter((id) => id !== me.id), `${me.name} can cover ${from.name}`, `${niceDay(r.day)}, waiting for approval`, "/app/schedule");
    return { ok: true };
  })],

  ["POST", "/swaps/:id/decide", async ({ db, org, me, params, body }) => {
    const status = v.oneOf(body.status, ["approved", "declined"], "Decision");
    return db.tx(async (q) => {
      const r = await swap(q, me, params.id);
      const from = await member(q, me, r.from_user);
      if (!canManage(me, from)) fail(403, "This request is not yours to decide.");
      if (me.role !== "owner" && (r.from_user === me.id || r.to_user === me.id)) fail(403, "Someone else has to approve a swap you are part of.");
      if (r.status !== "accepted") fail(409, "There is nothing waiting for approval on this request.");
      if (status === "approved") {
        upcoming(org, r);
        await free(q, r.to_user, r, `${r.to_name} is`);
        await q("update shifts set user_id=$1 where id=$2", [r.to_user, r.shift_id]);
      }
      await q("update shift_swaps set status=$1, decided_by=$2 where id=$3", [status, me.id, r.id]);
      await notify(q, me.org_id, [r.from_user, r.to_user].filter((id) => id !== me.id), `Shift cover ${status}`, `${niceDay(r.day)}, ${r.start_time} to ${r.end_time}`, "/app/schedule");
      await audit(q, me, `${me.name} ${status} shift cover for ${r.from_name}`);
      return { ok: true };
    });
  }],

  ["POST", "/swaps/:id/cancel", async ({ db, me, params }) => {
    const r = await swap(db.query, me, params.id);
    if (r.from_user !== me.id) fail(404, "Request was not found.");
    const done = await db.query("update shift_swaps set status='cancelled' where id=$1 and status in ('open','accepted') returning id", [r.id]);
    if (!done.length) fail(409, "This request is already closed.");
    return { ok: true };
  }],
];
