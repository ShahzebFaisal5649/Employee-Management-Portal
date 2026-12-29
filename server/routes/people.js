import { fail, v, isAdmin, needAdmin, member, newToken, tokenHash, hashPassword, audit, notify } from "../lib.js";
import { presence } from "./attendance.js";

const ROLES = ["owner", "admin", "manager", "employee"];

// Salary and personal contact details are only for admins and the person themselves.
function view(me, p) {
  const self = p.id === me.id;
  const out = {
    id: p.id, name: p.name, email: p.email, role: p.role, title: p.title, department_id: p.department_id,
    department: p.department, manager_id: p.manager_id, manager: p.manager, location: p.location,
    status: p.status, start_date: p.start_date, is_example: p.is_example,
  };
  if (isAdmin(me) || self || p.manager_id === me.id) out.phone = p.phone;
  if (isAdmin(me) || self) out.salary = p.salary;
  return out;
}

const SELECT = `select u.*, d.name as department, m.name as manager from users u
  left join departments d on d.id=u.department_id left join users m on m.id=u.manager_id`;

async function inviteLink(q, userId) {
  const token = newToken();
  await q("delete from invites where user_id=$1", [userId]);
  await q("insert into invites (token_hash, user_id, expires_at) values ($1,$2, now() + interval '7 days')", [tokenHash(token), userId]);
  return `/invite/${token}`;
}

async function fields(q, me, body, current = {}) {
  const pick = (key) => (body[key] !== undefined ? body[key] : current[key]);
  const role = v.oneOf(pick("role") || "employee", ROLES, "Role");
  if ((role === "owner" || current.role === "owner") && me.role !== "owner" && role !== current.role) fail(403, "Only an owner can change who owns the workspace.");
  const ref = async (key, table, label) => {
    const value = pick(key);
    if (!value) return null;
    const [row] = await q(`select id from ${table} where id=$1 and org_id=$2`, [v.id(value, label), me.org_id]);
    return row ? row.id : fail(400, `${label} was not found.`);
  };
  const start = pick("start_date");
  return {
    name: v.str(pick("name"), "Name", { min: 2, max: 80 }),
    email: v.email(pick("email")),
    role,
    title: v.opt(pick("title"), "Job title", 80),
    phone: v.opt(pick("phone"), "Phone", 40),
    location: v.opt(pick("location"), "Location", 80),
    department_id: await ref("department_id", "departments", "Department"),
    manager_id: await ref("manager_id", "users", "Manager"),
    start_date: start ? v.day(start, "Start date") : null,
    salary: v.num(pick("salary") || 0, "Annual salary", 0, 100000000),
  };
}

export default [
  ["GET", "/people", async ({ db, me, org }) => {
    const rows = await db.query(`${SELECT} where u.org_id=$1 order by u.name`, [me.org_id]);
    const today = await presence(db.query, org);
    const list = isAdmin(me) ? rows : rows.filter((r) => r.status !== "deactivated");
    return { people: list.map((p) => ({ ...view(me, p), today: today.get(p.id)?.state || "out" })) };
  }],

  ["POST", "/people", async ({ db, me, body }) => {
    needAdmin(me);
    return db.tx(async (q) => {
      const f = await fields(q, me, body);
      if ((await q("select 1 from users where email=$1", [f.email])).length) fail(409, "Someone already uses this email.");
      const password = body.password ? await hashPassword(v.password(body.password)) : null;
      const keys = Object.keys(f);
      const [user] = await q(
        `insert into users (org_id, password_hash, status, ${keys.join(",")})
         values ($1,$2,$3,${keys.map((_, i) => `$${i + 4}`).join(",")}) returning id`,
        [me.org_id, password, password ? "active" : "invited", ...keys.map((k) => f[k])]);
      await audit(q, me, `${me.name} added ${f.name}`);
      return { id: user.id, invite: password ? null : await inviteLink(q, user.id) };
    });
  }],

  ["GET", "/people/:id", async ({ db, me, org, params }) => {
    const target = await member(db.query, me, params.id);
    const [row] = await db.query(`${SELECT} where u.id=$1`, [target.id]);
    const today = await presence(db.query, org);
    return { person: { ...view(me, row), today: today.get(row.id)?.state || "out" } };
  }],

  ["PATCH", "/people/:id", async ({ db, me, params, body }) => {
    needAdmin(me);
    return db.tx(async (q) => {
      const current = await member(q, me, params.id);
      if (current.role === "owner" && me.role !== "owner") fail(403, "Only an owner can edit an owner.");
      const f = await fields(q, me, body, current);
      if (f.manager_id === current.id) fail(400, "A person cannot be their own manager.");
      let status = current.status;
      if (body.status === "deactivated" || body.status === "active") {
        if (current.id === me.id) fail(400, "You cannot deactivate your own account.");
        status = body.status === "active" && !current.password_hash ? "invited" : body.status;
      }
      if (current.role === "owner" && (f.role !== "owner" || status !== "active")) {
        const [{ n }] = await q("select count(*)::int as n from users where org_id=$1 and role='owner' and status='active'", [me.org_id]);
        if (n <= 1) fail(400, "A workspace needs at least one active owner.");
      }
      if ((await q("select 1 from users where email=$1 and id<>$2", [f.email, current.id])).length) fail(409, "Someone already uses this email.");
      const keys = Object.keys(f);
      await q(`update users set ${keys.map((k, i) => `${k}=$${i + 1}`).join(",")}, status=$${keys.length + 1} where id=$${keys.length + 2}`,
        [...keys.map((k) => f[k]), status, current.id]);
      if (status === "deactivated") {
        await q("delete from sessions where user_id=$1", [current.id]);
        await q("delete from invites where user_id=$1", [current.id]);
      }
      if (f.role !== current.role) await notify(q, me.org_id, [current.id], "Your role changed", `You are now ${f.role === "admin" ? "an admin" : f.role === "employee" ? "an employee" : `a ${f.role}`}.`);
      await audit(q, me, `${me.name} updated ${f.name}`);
      return { ok: true };
    });
  }],

  ["POST", "/people/:id/invite", async ({ db, me, params }) => {
    needAdmin(me);
    const target = await member(db.query, me, params.id);
    if (target.status === "deactivated") fail(400, "Reactivate this account first.");
    if (target.role === "owner" && me.role !== "owner") fail(403, "Only an owner can reset an owner.");
    if (target.is_example) fail(400, "Example people cannot sign in.");
    await audit(db.query, me, `${me.name} created a sign-in link for ${target.name}`);
    return { invite: await inviteLink(db.query, target.id) };
  }],

  ["DELETE", "/people/:id", async ({ db, me, params }) => {
    needAdmin(me);
    const target = await member(db.query, me, params.id);
    if (target.id === me.id) fail(400, "You cannot delete your own account.");
    if (target.role === "owner") fail(400, "Change this person's role before deleting them.");
    await db.query("update assets set holder_id=null, received_at=null, status=case when status='assigned' then 'available' else status end where holder_id=$1", [target.id]);
    await db.query("delete from users where id=$1", [target.id]);
    await audit(db.query, me, `${me.name} deleted ${target.name} and their records`);
    return { ok: true };
  }],
];
