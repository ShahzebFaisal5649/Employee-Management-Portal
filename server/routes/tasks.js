// Checklists for joining, leaving and anything else with a list of named jobs.
import { fail, v, isAdmin, needAdmin, member, canManage, notify, audit } from "../lib.js";
import { addDays, dayInZone } from "../../shared/time.js";
import { CHECKLISTS } from "../../shared/rules.js";

const LIST = `select t.*, s.name as subject, s.manager_id as subject_manager, a.name as assignee, d.name as done_name
  from tasks t join users s on s.id=t.subject_id left join users a on a.id=t.assignee_id left join users d on d.id=t.done_by`;

async function task(q, me, id) {
  const [row] = await q(`${LIST} where t.id=$1 and t.org_id=$2`, [v.id(id, "Task"), me.org_id]);
  return row || fail(404, "Task was not found.");
}
const manages = (me, row) => canManage(me, { manager_id: row.subject_manager });

export default [
  ["GET", "/tasks", async ({ db, me }) => {
    const rows = await db.query(`${LIST} where t.org_id=$1 order by t.done_at is not null, t.due nulls last, t.id`, [me.org_id]);
    return {
      tasks: rows
        .filter((r) => isAdmin(me) || r.assignee_id === me.id || r.subject_id === me.id || manages(me, r))
        .map((r) => ({
          ...r, subject_manager: undefined,
          can_tick: isAdmin(me) || r.assignee_id === me.id || manages(me, r),
          can_delete: isAdmin(me) || (manages(me, r) && r.created_by === me.id),
        })),
    };
  }],

  ["POST", "/tasks/apply", async ({ db, org, me, body }) => {
    needAdmin(me);
    const list = v.oneOf(body.list, Object.keys(CHECKLISTS), "Checklist");
    const date = v.day(body.date || dayInZone(new Date(), org.timezone), "Date");
    return db.tx(async (q) => {
      const person = await member(q, me, body.user_id);
      if ((await q("select 1 from tasks where subject_id=$1 and list=$2 and done_at is null limit 1", [person.id, list])).length) fail(409, `${person.name} already has an open ${list.toLowerCase()} checklist.`);
      const who = { self: person.id, admin: me.id, manager: person.manager_id || me.id };
      for (const [title, by, offset] of CHECKLISTS[list]) {
        await q("insert into tasks (org_id, subject_id, assignee_id, list, title, due, created_by) values ($1,$2,$3,$4,$5,$6,$7)",
          [me.org_id, person.id, who[by], list, title, addDays(date, offset), me.id]);
      }
      await notify(q, me.org_id, [person.id, person.manager_id].filter((id) => id && id !== me.id), `${list} checklist started`, person.name, "/app/checklists");
      await audit(q, me, `${me.name} started ${list.toLowerCase()} for ${person.name}`);
      return { added: CHECKLISTS[list].length };
    });
  }],

  ["POST", "/tasks", async ({ db, me, body }) => {
    if (!isAdmin(me) && me.role !== "manager") fail(403, "Only managers and admins can add tasks.");
    const person = await member(db.query, me, body.subject_id);
    if (person.id !== me.id && !canManage(me, person)) fail(403, "You can only add tasks for yourself or your team.");
    const assignee = await member(db.query, me, body.assignee_id || person.id);
    if (!isAdmin(me) && assignee.id !== me.id && !canManage(me, assignee) && assignee.id !== person.id) fail(403, "Choose yourself or someone in your team.");
    const title = v.str(body.title, "Task", { min: 3, max: 140 });
    await db.query("insert into tasks (org_id, subject_id, assignee_id, list, title, due, created_by) values ($1,$2,$3,$4,$5,$6,$7)",
      [me.org_id, person.id, assignee.id, v.opt(body.list, "List", 40) || "General", title, body.due ? v.day(body.due, "Due date") : null, me.id]);
    if (assignee.id !== me.id) await notify(db.query, me.org_id, [assignee.id], "A task was given to you", title, "/app/checklists");
    return { ok: true };
  }],

  ["POST", "/tasks/:id/toggle", async ({ db, me, params }) => {
    const row = await task(db.query, me, params.id);
    if (!isAdmin(me) && row.assignee_id !== me.id && !manages(me, row)) fail(403, "This task is assigned to someone else.");
    await db.query("update tasks set done_at=case when done_at is null then now() else null end, done_by=case when done_at is null then $1::int else null end where id=$2", [me.id, row.id]);
    return { ok: true };
  }],

  ["DELETE", "/tasks/:id", async ({ db, me, params }) => {
    const row = await task(db.query, me, params.id);
    if (!isAdmin(me) && !(manages(me, row) && row.created_by === me.id)) fail(403, "Only admins can remove this task.");
    await db.query("delete from tasks where id=$1", [row.id]);
    return { ok: true };
  }],
];
