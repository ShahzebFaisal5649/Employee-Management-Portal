import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { handle } from "../server/app.js";
import { connectPglite, migrate } from "../server/db.js";
import { dayInZone, addDays, weekStart } from "../shared/time.js";

let db;
before(async () => { db = await migrate(await connectPglite()); });
after(() => db.close());

// A tiny client with its own cookie jar.
function client(ip) {
  let cookie = "";
  return async (method, url, body) => {
    const [path, search] = url.split("?");
    const res = await handle({ method, path, body, ip, query: Object.fromEntries(new URLSearchParams(search)), headers: { cookie, "x-requested-with": "floorline" } }, db);
    if (res.headers["Set-Cookie"]) cookie = res.headers["Set-Cookie"].split(";")[0];
    const text = res.body.toString();
    return { status: res.status, data: res.headers["Content-Type"].startsWith("application/json") ? JSON.parse(text) : text };
  };
}

const owner = client("a"), staff = client("b"), other = client("c");
const today = dayInZone(new Date(), "UTC");
const monday = addDays(weekStart(today), 7);
let staffId, annual;

test("sign up creates a workspace and a session", async () => {
  const res = await owner("POST", "/signup", { company: "Northwind Works", name: "Rita Owner", email: "rita@example.com", password: "a-long-password", timezone: "UTC" });
  assert.equal(res.status, 200);
  assert.equal(res.data.user.role, "owner");
  assert.equal((await owner("GET", "/me")).data.org.name, "Northwind Works");
  const [row] = await db.query("select password_hash from users where email='rita@example.com'");
  assert.match(row.password_hash, /^scrypt\$/);
  assert.equal((await other("POST", "/signup", { company: "Again", name: "Rita", email: "RITA@example.com", password: "a-long-password" })).status, 409);
});

test("requests without a session or the CSRF header are refused", async () => {
  assert.equal((await client("x")("GET", "/people")).status, 401);
  const res = await handle({ method: "POST", path: "/signin", headers: {}, body: {} }, db);
  assert.equal(res.status, 403);
});

test("invite link sets a password once and signs the person in", async () => {
  const added = await owner("POST", "/people", { name: "Sam Staff", email: "sam@example.com", salary: 26400 });
  assert.equal(added.status, 200);
  staffId = added.data.id;
  const token = added.data.invite.split("/").pop();
  assert.equal((await staff("GET", `/invite/${token}`)).data.company, "Northwind Works");
  assert.equal((await staff("POST", `/invite/${token}`, { password: "short" })).status, 400);
  assert.equal((await staff("POST", `/invite/${token}`, { password: "sam-password-1" })).status, 200);
  assert.equal((await client("y")("POST", `/invite/${token}`, { password: "sam-password-2" })).status, 404);
});

test("employees cannot use admin actions or see salaries", async () => {
  assert.equal((await staff("POST", "/people", { name: "Eve", email: "eve@example.com" })).status, 403);
  assert.equal((await staff("PATCH", `/people/${staffId}`, { role: "admin" })).status, 403);
  assert.equal((await staff("POST", "/payroll", { period: "2026-01" })).status, 403);
  const people = (await staff("GET", "/people")).data.people;
  assert.equal(people.find((p) => p.name === "Rita Owner").salary, undefined);
  assert.equal(people.find((p) => p.id === staffId).salary, 26400);
});

test("another workspace cannot reach these records", async () => {
  await other("POST", "/signup", { company: "Elsewhere", name: "Olga Other", email: "olga@example.com", password: "a-long-password" });
  assert.equal((await other("GET", `/people/${staffId}`)).status, 404);
  assert.equal((await other("PATCH", `/people/${staffId}`, { title: "x" })).status, 404);
  assert.equal((await other("GET", "/people")).data.people.length, 1);
});

test("clock in, break and clock out follow the only valid order", async () => {
  assert.equal((await staff("POST", "/clock", { action: "out" })).status, 409);
  assert.equal((await staff("POST", "/clock", { action: "in" })).status, 200);
  assert.equal((await staff("POST", "/clock", { action: "in" })).status, 409);
  assert.equal((await staff("POST", "/clock", { action: "break" })).status, 200);
  assert.equal((await staff("POST", "/clock", { action: "break" })).status, 409);
  const out = await staff("POST", "/clock", { action: "out" });
  assert.equal(out.data.open, null);
  assert.ok(out.data.records[0].breaks[0].end_at, "an open break is closed with the shift");
});

test("leave: balance, overlap, self approval and decisions", async () => {
  annual = (await staff("GET", "/leave")).data.balances[0];
  const year = monday.slice(0, 4);
  const req = { type_id: annual.type_id, start_date: monday, end_date: addDays(monday, 4), reason: "Rest" };
  assert.equal((await staff("POST", "/leave", req)).data.days, 5);
  assert.equal((await staff("POST", "/leave", req)).status, 409);
  const huge = { ...req, start_date: addDays(monday, 14), end_date: addDays(monday, 60) };
  if (huge.end_date.startsWith(year)) assert.equal((await staff("POST", "/leave", huge)).status, 400);
  const inbox = (await owner("GET", "/approvals")).data.requests;
  assert.equal(inbox.length, 1);
  assert.equal((await staff("POST", `/leave/${inbox[0].id}/decide`, { status: "approved" })).status, 403);
  assert.equal((await other("POST", `/leave/${inbox[0].id}/decide`, { status: "approved" })).status, 404);
  assert.equal((await owner("POST", `/leave/${inbox[0].id}/decide`, { status: "approved" })).status, 200);
  assert.equal((await owner("POST", `/leave/${inbox[0].id}/decide`, { status: "rejected" })).status, 409);
  const notes = (await staff("GET", "/notifications")).data.notifications;
  assert.ok(notes.some((n) => n.title === "Your leave was approved"));
});

test("shifts cannot overlap or land on approved leave", async () => {
  const shift = { user_id: staffId, day: addDays(monday, 7), start_time: "09:00", end_time: "17:00" };
  assert.equal((await owner("POST", "/shifts", shift)).status, 200);
  assert.equal((await owner("POST", "/shifts", { ...shift, start_time: "12:00", end_time: "20:00" })).status, 409);
  assert.equal((await owner("POST", "/shifts", { ...shift, day: monday })).status, 409);
  assert.equal((await staff("GET", `/shifts?week=${addDays(monday, 7)}`)).data.shifts.length, 0, "drafts are hidden from staff");
  assert.equal((await owner("POST", "/shifts/publish", { week: addDays(monday, 7) })).data.published, 1);
  assert.equal((await staff("GET", `/shifts?week=${addDays(monday, 7)}`)).data.shifts.length, 1);
});

test("manual time entries reject overlaps", async () => {
  const entry = { user_id: staffId, work_date: addDays(today, -3), start: "09:00", end: "17:00", break_minutes: 30 };
  assert.equal((await staff("POST", "/attendance", entry)).status, 403);
  assert.equal((await owner("POST", "/attendance", entry)).status, 200);
  assert.equal((await owner("POST", "/attendance", { ...entry, start: "16:00", end: "18:00" })).status, 409);
});

test("payroll is drafted, adjusted, finalised and then locked", async () => {
  const period = today.slice(0, 7);
  const run = await owner("POST", "/payroll", { period });
  assert.equal(run.status, 200, JSON.stringify(run.data));
  let slips = (await owner("GET", `/payroll/${run.data.id}`)).data.slips;
  assert.equal((await owner("PATCH", `/payslips/${slips[0].id}`, { adjustments: [{ label: "Bonus", amount: 100 }] })).status, 200);
  await owner("POST", "/payroll", { period });
  slips = (await owner("GET", `/payroll/${run.data.id}`)).data.slips;
  assert.equal(slips[0].adjustments[0].label, "Bonus", "recalculating keeps adjustments");
  assert.equal((await staff("GET", "/payroll")).data.mine.length, 0, "drafts stay private");
  assert.equal((await owner("POST", `/payroll/${run.data.id}/finalise`)).status, 200);
  assert.equal((await owner("POST", "/payroll", { period })).status, 409);
  assert.equal((await owner("PATCH", `/payslips/${slips[0].id}`, { adjustments: [] })).status, 409);
  assert.equal((await staff("GET", "/payroll")).data.mine.length, 1);
});

test("documents: personal files stay private", async () => {
  const file = { title: "Contract", category: "Contract", filename: "c.txt", mime: "text/plain", data: Buffer.from("hello").toString("base64") };
  assert.equal((await staff("POST", "/documents", file)).status, 403, "staff cannot publish company documents");
  assert.equal((await owner("POST", "/documents", { ...file, owner_id: staffId })).status, 200);
  assert.equal((await owner("POST", "/documents", { ...file, mime: "text/html" })).status, 400);
  const [doc] = (await staff("GET", "/documents")).data.documents;
  assert.equal((await staff("GET", `/documents/${doc.id}/file`)).data, "hello");
  assert.equal((await other("GET", `/documents/${doc.id}/file`)).status, 404);
});

test("example data fills the workspace and can be removed", async () => {
  assert.equal((await owner("POST", "/example")).data.people, 16);
  assert.equal((await owner("POST", "/example")).status, 409);
  const dash = (await owner("GET", "/dashboard")).data;
  assert.ok(dash.counts.in > 5 && dash.pending.length >= 3 && dash.trend.length >= 8);
  assert.equal((await owner("GET", `/reports?from=${addDays(today, -30)}&to=${today}`)).status, 200);
  assert.equal((await owner("GET", "/search?q=amara")).data.people.length, 1);
  assert.equal((await owner("DELETE", "/example")).data.removed, 16);
  assert.equal((await owner("GET", "/people")).data.people.length, 2);
});

test("deactivating someone ends their session", async () => {
  assert.equal((await owner("PATCH", `/people/${staffId}`, { status: "deactivated" })).status, 200);
  assert.equal((await staff("GET", "/people")).status, 401);
  assert.equal((await staff("POST", "/signin", { email: "sam@example.com", password: "sam-password-1" })).status, 401);
});

test("sign in is rate limited", async () => {
  const attacker = client("z");
  let last;
  for (let i = 0; i < 9; i++) last = await attacker("POST", "/signin", { email: "rita@example.com", password: "wrong-password" });
  assert.equal(last.status, 429);
});

test("every table lives in the hr schema and migrating again is safe", async () => {
  await migrate(db);
  const rows = await db.query("select table_schema, count(*)::int as n from information_schema.tables where table_schema in ('hr','public') group by table_schema");
  assert.deepEqual(rows.map((r) => r.table_schema), ["hr"]);
});

test("a recovery code resets a forgotten password once", async () => {
  const boss = client("r1"), visitor = client("r2"), email = "lost@example.com";
  const made = (await boss("POST", "/signup", { company: "Recovery Co", name: "Lee Lost", email, password: "first-password" })).data;
  assert.match(made.recoveryCode, /^([A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}$/);
  assert.equal(made.user.has_recovery, true);
  assert.equal((await boss("GET", "/me")).data.user.recovery_hash, undefined);
  assert.equal((await visitor("POST", "/reset", { email, code: "AAAA-AAAA-AAAA-AAAA", password: "second-password" })).status, 400);
  const typed = made.recoveryCode.toLowerCase().replaceAll("-", " ");
  const reset = await visitor("POST", "/reset", { email, code: typed, password: "second-password" });
  assert.equal(reset.status, 200);
  assert.notEqual(reset.data.recoveryCode, made.recoveryCode);
  assert.equal((await boss("GET", "/me")).data.user, null);
  assert.equal((await client("r3")("POST", "/reset", { email, code: made.recoveryCode, password: "third-password" })).status, 400);
  assert.equal((await client("r4")("POST", "/signin", { email, password: "second-password" })).status, 200);
  assert.equal((await visitor("POST", "/recovery-code", { current: "wrong-password" })).status, 400);
  const fresh = (await visitor("POST", "/recovery-code", { current: "second-password" })).data.recoveryCode;
  assert.equal((await client("r5")("POST", "/reset", { email, code: reset.data.recoveryCode, password: "third-password" })).status, 400);
  assert.equal((await client("r6")("POST", "/reset", { email, code: fresh, password: "third-password" })).status, 200);
});

test("a deactivated person cannot use a recovery code, and the column is added to an existing table", async () => {
  const boss = client("s1"), worker = client("s2");
  await boss("POST", "/signup", { company: "Gate Co", name: "Gina Gate", email: "gina@example.com", password: "a-long-password" });
  const added = (await boss("POST", "/people", { name: "Del Gone", email: "del@example.com" })).data;
  const joined = (await worker("POST", `/invite/${added.invite.split("/").pop()}`, { password: "del-password-1" })).data;
  await boss("PATCH", `/people/${added.id}`, { status: "deactivated" });
  assert.equal((await client("s3")("POST", "/reset", { email: "del@example.com", code: joined.recoveryCode, password: "del-password-2" })).status, 400);

  await db.query("alter table users drop column recovery_hash");
  await db.query("update meta set version=2");
  await migrate(db);
  const [row] = await db.query("select count(*)::int as n from users where recovery_hash is null");
  assert.ok(row.n > 0);
});
