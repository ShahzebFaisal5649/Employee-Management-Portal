import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { isDay } from "../shared/time.js";

const scryptAsync = promisify(scrypt);

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const fail = (status, message) => { throw new HttpError(status, message); };

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password, stored) {
  const [, salt, key] = (stored || "").split("$");
  if (!key) return false;
  const expected = Buffer.from(key, "base64");
  const actual = await scryptAsync(password, Buffer.from(salt, "base64"), expected.length);
  return timingSafeEqual(actual, expected);
}

export const newToken = () => randomBytes(32).toString("base64url");
export const tokenHash = (t) => createHash("sha256").update(t).digest("hex");

/* ---------- Recovery codes ---------- */

// Shown to its owner once and stored only as a hash. No look-alike letters or digits.
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newRecoveryCode = () =>
  Array.from({ length: 16 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("").replace(/(.{4})(?=.)/g, "$1-");
// Spacing, dashes and letter case do not matter when it is typed back.
export const recoveryHash = (code) => tokenHash(String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, ""));

/* ---------- Input validation ---------- */

export const v = {
  str(value, label, { min = 1, max = 200 } = {}) {
    const s = typeof value === "string" ? value.trim() : "";
    if (s.length < min) fail(400, min > 1 ? `${label} needs at least ${min} characters.` : `${label} is required.`);
    if (s.length > max) fail(400, `${label} is too long (${max} characters at most).`);
    return s;
  },
  opt(value, label, max = 200) { return value == null || value === "" ? "" : v.str(value, label, { max }); },
  email(value) {
    const s = v.str(value, "Email", { max: 120 }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) fail(400, "Enter a valid email address.");
    return s;
  },
  password(value) {
    if (typeof value !== "string" || value.length < 8) fail(400, "Use a password with at least 8 characters.");
    if (value.length > 128) fail(400, "Password is too long.");
    return value;
  },
  day(value, label = "Date") {
    if (typeof value !== "string" || !isDay(value)) fail(400, `${label} is not a valid date.`);
    return value;
  },
  time(value, label = "Time") {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value || "")) fail(400, `${label} must be a time such as 09:00.`);
    return value;
  },
  num(value, label, min = 0, max = 1e9) {
    const n = Number(value);
    if (value === "" || value == null || !Number.isFinite(n) || n < min || n > max) fail(400, `${label} must be between ${min} and ${max}.`);
    return n;
  },
  id(value, label = "Item") {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 2147483647) fail(404, `${label} was not found.`);
    return n;
  },
  oneOf(value, list, label) {
    if (!list.includes(value)) fail(400, `${label} is not valid.`);
    return value;
  },
};

/* ---------- Shared helpers ---------- */

export const isAdmin = (u) => u.role === "owner" || u.role === "admin";
export const needAdmin = (u) => isAdmin(u) || fail(403, "Only workspace admins can do that.");

export async function rateLimit(db, key, limit, seconds) {
  const [row] = await db.query(
    `insert into rate_limits (key, count, reset_at) values ($1, 1, now() + make_interval(secs => $2))
     on conflict (key) do update set
       count = case when rate_limits.reset_at < now() then 1 else rate_limits.count + 1 end,
       reset_at = case when rate_limits.reset_at < now() then excluded.reset_at else rate_limits.reset_at end
     returning count`, [key, seconds]);
  if (row.count > limit) fail(429, "Too many attempts. Wait a few minutes and try again.");
}

export const notify = (q, org, userIds, title, body = "", link = "") =>
  Promise.all([...new Set(userIds)].filter(Boolean).map((id) =>
    q("insert into notifications (org_id, user_id, title, body, link) values ($1,$2,$3,$4,$5)", [org, id, title, body, link])));

export const audit = (q, me, action) => q("insert into audit (org_id, actor_id, action) values ($1,$2,$3)", [me.org_id, me.id, action]);

export const adminIds = async (q, org) =>
  (await q("select id from users where org_id=$1 and role in ('owner','admin') and status='active'", [org])).map((r) => r.id);

// Who should hear about a request: the person's manager while they can still act, otherwise the admins.
export async function approverIds(q, person) {
  if (person.manager_id) {
    const [m] = await q("select id from users where id=$1 and status='active' and role <> 'employee'", [person.manager_id]);
    if (m && m.id !== person.id) return [m.id];
  }
  return (await adminIds(q, person.org_id)).filter((id) => id !== person.id);
}

// A person in the caller's workspace, or 404. Never leaks other workspaces.
export async function member(q, me, id) {
  const [row] = await q("select * from users where id=$1 and org_id=$2", [v.id(id, "Person"), me.org_id]);
  return row || fail(404, "Person was not found.");
}

// Whose records `me` may read: admins all, managers their reports and themselves.
export async function visibleIds(q, me) {
  const rows = isAdmin(me)
    ? await q("select id from users where org_id=$1", [me.org_id])
    : await q("select id from users where org_id=$1 and (id=$2 or (manager_id=$2 and $3))", [me.org_id, me.id, me.role === "manager"]);
  return rows.map((r) => r.id);
}

export const canManage = (me, target) => isAdmin(me) || (me.role === "manager" && target.manager_id === me.id);
