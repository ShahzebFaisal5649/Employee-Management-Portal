import { fail, v, hashPassword, verifyPassword, newToken, tokenHash, rateLimit, audit, newRecoveryCode, recoveryHash } from "../lib.js";
import { isTimeZone } from "../../shared/time.js";

const SESSION_DAYS = 14;
const DEFAULT_LEAVE = [["Annual leave", 20, true], ["Sick leave", 10, true], ["Unpaid leave", 0, false]];

export async function startSession(q, ctx, userId) {
  const token = newToken();
  await q("delete from sessions where expires_at < now()");
  await q("insert into sessions (token_hash, user_id, expires_at) values ($1,$2, now() + make_interval(days => $3))",
    [tokenHash(token), userId, SESSION_DAYS]);
  ctx.setCookie(token, SESSION_DAYS * 86400);
}

export const profile = async (q, userId) => {
  const [user] = await q(
    `select u.id, u.org_id, u.name, u.email, u.role, u.title, u.phone, u.location, u.start_date, u.salary,
            u.manager_id, u.department_id, d.name as department, m.name as manager,
            u.recovery_hash is not null as has_recovery
     from users u left join departments d on d.id = u.department_id left join users m on m.id = u.manager_id
     where u.id=$1`, [userId]);
  const [org] = await q("select * from orgs where id=$1", [user.org_id]);
  return { user, org };
};

// Replaces any earlier code, and returns the new one to show once.
async function issueRecoveryCode(q, userId) {
  const code = newRecoveryCode();
  await q("update users set recovery_hash=$1 where id=$2", [recoveryHash(code), userId]);
  return code;
}

export default [
  ["POST", "/signup", async (ctx) => {
    const { db, body } = ctx;
    await rateLimit(db, `signup:${ctx.ip}`, 10, 3600);
    const company = v.str(body.company, "Company name", { min: 2, max: 80 });
    const name = v.str(body.name, "Your name", { min: 2, max: 80 });
    const email = v.email(body.email);
    const hash = await hashPassword(v.password(body.password));
    const timezone = isTimeZone(body.timezone) ? body.timezone : "UTC";
    return db.tx(async (q) => {
      if ((await q("select 1 from users where email=$1", [email])).length) fail(409, "An account with this email already exists. Sign in instead.");
      const [org] = await q("insert into orgs (name, timezone) values ($1,$2) returning id", [company, timezone]);
      const [user] = await q(
        `insert into users (org_id, email, name, password_hash, role, title, start_date)
         values ($1,$2,$3,$4,'owner','Workspace owner', current_date) returning id`, [org.id, email, name, hash]);
      for (const [n, days, paid] of DEFAULT_LEAVE) {
        await q("insert into leave_types (org_id, name, days_per_year, paid) values ($1,$2,$3,$4)", [org.id, n, days, paid]);
      }
      await startSession(q, ctx, user.id);
      const recoveryCode = await issueRecoveryCode(q, user.id);
      return { ...(await profile(q, user.id)), recoveryCode };
    });
  }, { public: true }],

  ["POST", "/signin", async (ctx) => {
    const { db, body } = ctx;
    const email = v.email(body.email);
    await rateLimit(db, `signin:${ctx.ip}:${email}`, 8, 900);
    await rateLimit(db, `signin-ip:${ctx.ip}`, 60, 900);
    const [user] = await db.query("select id, password_hash, status from users where email=$1", [email]);
    // Verify against a throwaway hash when the account is unknown, so timing does not reveal it.
    const ok = await verifyPassword(String(body.password || ""), user?.password_hash || "scrypt$AAAA$AAAA");
    if (!user || !ok || user.status !== "active") fail(401, "Email or password is not correct.");
    await startSession(db.query, ctx, user.id);
    return profile(db.query, user.id);
  }, { public: true }],

  ["POST", "/signout", async (ctx) => {
    if (ctx.token) await ctx.db.query("delete from sessions where token_hash=$1", [tokenHash(ctx.token)]);
    ctx.setCookie("", 0);
    return { ok: true };
  }, { public: true }],

  ["GET", "/me", async (ctx) => (ctx.me ? profile(ctx.db.query, ctx.me.id) : { user: null }), { public: true }],

  ["GET", "/invite/:token", async ({ db, params }) => {
    const [row] = await db.query(
      `select u.name, u.email, o.name as company from invites i join users u on u.id=i.user_id join orgs o on o.id=u.org_id
       where i.token_hash=$1 and i.expires_at > now()`, [tokenHash(params.token)]);
    return row || fail(404, "This invite link has expired or was already used. Ask your admin for a new one.");
  }, { public: true }],

  ["POST", "/invite/:token", async (ctx) => {
    const { db, params, body } = ctx;
    await rateLimit(db, `invite:${ctx.ip}`, 20, 900);
    const hash = await hashPassword(v.password(body.password));
    return db.tx(async (q) => {
      const [row] = await q("delete from invites where token_hash=$1 and expires_at > now() returning user_id", [tokenHash(params.token)]);
      if (!row) fail(404, "This invite link has expired or was already used. Ask your admin for a new one.");
      await q("update users set password_hash=$1, status='active' where id=$2 and status <> 'deactivated'", [hash, row.user_id]);
      await q("delete from sessions where user_id=$1", [row.user_id]);
      await startSession(q, ctx, row.user_id);
      const recoveryCode = await issueRecoveryCode(q, row.user_id);
      return { ...(await profile(q, row.user_id)), recoveryCode };
    });
  }, { public: true }],

  ["POST", "/reset", async (ctx) => {
    const { db, body } = ctx;
    const email = v.email(body.email);
    await rateLimit(db, `reset:${ctx.ip}:${email}`, 8, 900);
    await rateLimit(db, `reset-ip:${ctx.ip}`, 30, 900);
    const hash = await hashPassword(v.password(body.password));
    const next = newRecoveryCode();
    return db.tx(async (q) => {
      // One statement checks and replaces the code, so it cannot be used twice.
      const [row] = await q(
        "update users set password_hash=$1, recovery_hash=$2 where email=$3 and recovery_hash=$4 and status='active' returning id, org_id, name",
        [hash, recoveryHash(next), email, recoveryHash(body.code)]);
      if (!row) fail(400, "That email and recovery code do not match an active account.");
      await q("delete from sessions where user_id=$1", [row.id]);
      await q("delete from invites where user_id=$1", [row.id]);
      await audit(q, row, `${row.name} reset their password with a recovery code`);
      await startSession(q, ctx, row.id);
      return { ...(await profile(q, row.id)), recoveryCode: next };
    });
  }, { public: true }],

  ["POST", "/recovery-code", async ({ db, me, body }) => {
    await rateLimit(db, `password:${me.id}`, 8, 900);
    if (!(await verifyPassword(String(body.current || ""), me.password_hash))) fail(400, "Current password is not correct.");
    const recoveryCode = await issueRecoveryCode(db.query, me.id);
    await audit(db.query, me, `${me.name} created a new recovery code`);
    return { recoveryCode };
  }],

  ["POST", "/password", async (ctx) => {
    const { db, me, body } = ctx;
    await rateLimit(db, `password:${me.id}`, 8, 900);
    if (!(await verifyPassword(String(body.current || ""), me.password_hash))) fail(400, "Current password is not correct.");
    await db.query("update users set password_hash=$1 where id=$2", [await hashPassword(v.password(body.next)), me.id]);
    await db.query("delete from sessions where user_id=$1 and token_hash <> $2", [me.id, tokenHash(ctx.token)]);
    await audit(db.query, me, `${me.name} changed their password`);
    return { ok: true };
  }],

  ["PATCH", "/profile", async ({ db, me, body }) => {
    await db.query("update users set name=$1, phone=$2, location=$3 where id=$4",
      [v.str(body.name, "Name", { min: 2, max: 80 }), v.opt(body.phone, "Phone", 40), v.opt(body.location, "Location", 80), me.id]);
    return profile(db.query, me.id);
  }],
];
