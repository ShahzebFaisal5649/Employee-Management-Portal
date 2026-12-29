// The newer workflows end to end, and who is allowed to do what in each of them.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { handle } from "../server/app.js";
import { connectPglite, migrate } from "../server/db.js";
import { dayInZone, addDays } from "../shared/time.js";
import { shiftsClash } from "../shared/rules.js";

let db;
function client(ip) {
  let cookie = "";
  return async (method, url, body) => {
    const [path, search] = url.split("?");
    const res = await handle({ method, path, body, ip, query: Object.fromEntries(new URLSearchParams(search)), headers: { cookie, "x-requested-with": "floorline" } }, db);
    if (res.headers["Set-Cookie"]) cookie = res.headers["Set-Cookie"].split(";")[0];
    const json = res.headers["Content-Type"].startsWith("application/json");
    return { status: res.status, data: json ? JSON.parse(res.body.toString()) : res.body.toString() };
  };
}

const owner = client("o"), admin = client("a"), lead = client("m"), lead2 = client("m2"), ana = client("e1"), ben = client("e2"), outsider = client("x");
const ids = {};
const today = dayInZone(new Date(), "UTC");

async function join(who, key, fields) {
  const added = await owner("POST", "/people", { email: `${key}@example.com`, salary: 36000, ...fields });
  assert.equal(added.status, 200, JSON.stringify(added.data));
  ids[key] = added.data.id;
  assert.equal((await who("POST", `/invite/${added.data.invite.split("/").pop()}`, { password: "a-long-password" })).status, 200);
}

before(async () => {
  db = await migrate(await connectPglite());
  const up = await owner("POST", "/signup", { company: "Northwind", name: "Rita Owner", email: "rita@example.com", password: "a-long-password", timezone: "UTC" });
  ids.owner = up.data.user.id;
  await join(admin, "admin", { name: "Ada Admin", role: "admin" });
  await join(lead, "lead", { name: "Lee Lead", role: "manager" });
  await join(lead2, "lead2", { name: "Max Other", role: "manager" });
  await join(ana, "ana", { name: "Ana Staff", manager_id: ids.lead });
  await join(ben, "ben", { name: "Ben Staff", manager_id: ids.lead });
  await outsider("POST", "/signup", { company: "Elsewhere", name: "Olga", email: "olga@example.com", password: "a-long-password" });
});
after(() => db.close());

test("shifts that run past midnight are compared properly", () => {
  const night = { day: "2026-03-02", start_time: "22:00", end_time: "06:00" };
  assert.ok(shiftsClash(night, { day: "2026-03-02", start_time: "23:00", end_time: "01:00" }));
  assert.ok(shiftsClash(night, { day: "2026-03-03", start_time: "05:00", end_time: "09:00" }));
  assert.ok(!shiftsClash(night, { day: "2026-03-03", start_time: "06:00", end_time: "09:00" }));
});

test("expense claims: submit, scope, approve, reimburse through payroll", async () => {
  const claim = { spent_on: today, category: "Travel", amount: "45.50", description: "Train fare", receipt: { name: "r.pdf", mime: "application/pdf", data: Buffer.from("%PDF").toString("base64") } };
  for (const bad of [{ amount: "-1" }, { amount: "abc" }, { category: "Bribes" }, { spent_on: addDays(today, 2) }, { description: "" }, { receipt: { name: "x.html", mime: "text/html", data: "aGk=" } }]) {
    assert.equal((await ana("POST", "/expenses", { ...claim, ...bad })).status, 400, JSON.stringify(bad));
  }
  const { data } = await ana("POST", "/expenses", claim);
  assert.equal((await ana("GET", `/expenses/${data.id}/receipt`)).data, "%PDF");
  assert.equal((await lead("GET", `/expenses/${data.id}/receipt`)).status, 200);
  for (const who of [ben, lead2, outsider]) assert.equal((await who("GET", `/expenses/${data.id}/receipt`)).status, 404);
  assert.equal((await ben("GET", "/expenses")).data.mine.length, 0);
  assert.equal((await ben("GET", "/expenses")).data.team.length, 0);
  assert.equal((await lead2("GET", "/expenses")).data.team.length, 0);
  assert.equal((await lead("GET", "/expenses")).data.team.length, 1);
  assert.equal((await ana("POST", `/expenses/${data.id}/decide`, { status: "approved" })).status, 403);
  assert.equal((await lead2("POST", `/expenses/${data.id}/decide`, { status: "approved" })).status, 403);
  assert.equal((await outsider("POST", `/expenses/${data.id}/decide`, { status: "approved" })).status, 404);
  assert.equal((await ben("POST", `/expenses/${data.id}/cancel`)).status, 404);
  assert.equal((await lead("POST", `/expenses/${data.id}/decide`, { status: "approved" })).status, 200);
  assert.equal((await lead("POST", `/expenses/${data.id}/decide`, { status: "rejected" })).status, 409);
  assert.equal((await lead("POST", `/expenses/${data.id}/paid`)).status, 403, "only admins pay");

  const period = today.slice(0, 7);
  const run = (await owner("POST", "/payroll", { period })).data.id;
  assert.equal((await owner("POST", `/expenses/${data.id}/paid`)).status, 409, "already in a draft");
  await owner("POST", "/payroll", { period });
  let slip = (await owner("GET", `/payroll/${run}`)).data.slips.find((s) => s.user_id === ids.ana);
  assert.equal(slip.adjustments.filter((a) => a.auto).length, 1, "recalculating does not add the claim twice");
  await owner("PATCH", `/payslips/${slip.id}`, { adjustments: [{ label: "Bonus", amount: 10 }] });
  slip = (await owner("GET", `/payroll/${run}`)).data.slips.find((s) => s.user_id === ids.ana);
  assert.equal(slip.adjustments.reduce((t, a) => t + a.amount, 0), 55.5);
  await owner("POST", `/payroll/${run}/finalise`);
  assert.equal((await ana("GET", "/expenses")).data.mine[0].status, "paid");
});

test("time corrections update the timesheet only once approved by the right person", async () => {
  const req = { work_date: addDays(today, -3), start: "09:00", end: "17:00", break_minutes: 30, reason: "Forgot to clock in" };
  assert.equal((await ana("POST", "/corrections", { ...req, work_date: addDays(today, 1) })).status, 400);
  assert.equal((await ana("POST", "/corrections", { ...req, reason: "" })).status, 400);
  assert.equal((await ana("POST", "/corrections", { ...req, break_minutes: 600 })).status, 400);
  const { data } = await ana("POST", "/corrections", req);
  assert.equal((await ana("POST", "/corrections", req)).status, 409);
  const sheet = () => ana("GET", `/timesheet?from=${req.work_date}&to=${req.work_date}`);
  assert.equal((await sheet()).data.records.length, 0);
  assert.equal((await ana("POST", `/corrections/${data.id}/decide`, { status: "approved" })).status, 403);
  assert.equal((await ben("POST", `/corrections/${data.id}/decide`, { status: "approved" })).status, 403);
  assert.equal((await lead2("POST", `/corrections/${data.id}/decide`, { status: "approved" })).status, 403);
  assert.equal((await outsider("POST", `/corrections/${data.id}/decide`, { status: "approved" })).status, 404);
  assert.equal((await ben("POST", `/corrections/${data.id}/cancel`)).status, 404);
  assert.equal((await lead("POST", `/corrections/${data.id}/decide`, { status: "approved" })).status, 200);
  const [entry] = (await sheet()).data.records;
  assert.equal(entry.breaks.length, 1);
  assert.match(entry.note, /Correction/);
  // Someone else's entry cannot be named in a request.
  assert.equal((await ben("POST", "/corrections", { ...req, entry_id: entry.id })).status, 404);
});

test("shift cover: offered, accepted and signed off", async () => {
  const day = addDays(today, 10);
  await owner("POST", "/shifts", { user_id: ids.ana, day, start_time: "09:00", end_time: "17:00" });
  await owner("POST", "/shifts/publish", { week: day });
  const shift = (await ana("GET", `/shifts?week=${day}`)).data.shifts.find((s) => s.user_id === ids.ana);
  assert.equal((await ben("POST", "/swaps", { shift_id: shift.id })).status, 404, "not your shift");
  assert.equal((await ana("POST", "/swaps", { shift_id: shift.id, to_user: ids.ana })).status, 400);
  assert.equal((await ana("POST", "/swaps", { shift_id: shift.id, reason: "Appointment" })).status, 200);
  assert.equal((await ana("POST", "/swaps", { shift_id: shift.id })).status, 409);
  const offer = (await ben("GET", "/swaps")).data.swaps[0];
  assert.equal(offer.can_take, true);
  assert.equal((await ana("POST", `/swaps/${offer.id}/accept`)).status, 403);
  assert.equal((await outsider("POST", `/swaps/${offer.id}/accept`)).status, 404);
  assert.equal((await lead("POST", `/swaps/${offer.id}/decide`, { status: "approved" })).status, 409, "nobody has taken it yet");
  assert.equal((await ben("POST", `/swaps/${offer.id}/accept`)).status, 200);
  assert.equal((await ben("POST", `/swaps/${offer.id}/decide`, { status: "approved" })).status, 403);
  assert.equal((await lead2("POST", `/swaps/${offer.id}/decide`, { status: "approved" })).status, 403);
  assert.equal((await lead("POST", `/swaps/${offer.id}/decide`, { status: "approved" })).status, 200);
  const after = (await ben("GET", `/shifts?week=${day}`)).data.shifts.find((s) => s.id === shift.id);
  assert.equal(after.user_id, ids.ben);
});

test("checklists are started by admins and ticked by the people involved", async () => {
  assert.equal((await lead("POST", "/tasks/apply", { user_id: ids.ana, list: "Onboarding" })).status, 403);
  assert.equal((await outsider("POST", "/tasks/apply", { user_id: ids.ana, list: "Onboarding" })).status, 404);
  assert.equal((await admin("POST", "/tasks/apply", { user_id: ids.ana, list: "Onboarding" })).data.added, 6);
  assert.equal((await admin("POST", "/tasks/apply", { user_id: ids.ana, list: "Onboarding" })).status, 409);
  const mine = (await ana("GET", "/tasks")).data.tasks;
  assert.equal(mine.length, 6);
  assert.equal((await ben("GET", "/tasks")).data.tasks.length, 0);
  assert.equal((await lead2("GET", "/tasks")).data.tasks.length, 0);
  const adminJob = mine.find((t) => t.assignee_id !== ids.ana && t.assignee_id !== ids.lead);
  assert.equal((await ana("POST", `/tasks/${adminJob.id}/toggle`)).status, 403);
  assert.equal((await ben("POST", `/tasks/${adminJob.id}/toggle`)).status, 403);
  assert.equal((await outsider("POST", `/tasks/${adminJob.id}/toggle`)).status, 404);
  const own = mine.find((t) => t.assignee_id === ids.ana);
  assert.equal((await ana("POST", `/tasks/${own.id}/toggle`)).status, 200);
  assert.ok((await ana("GET", "/tasks")).data.tasks.find((t) => t.id === own.id).done_at);
  assert.equal((await ana("DELETE", `/tasks/${own.id}`)).status, 403);
  assert.equal((await ana("POST", "/tasks", { subject_id: ids.ben, title: "Sneaky job" })).status, 403);
  assert.equal((await lead("POST", "/tasks", { subject_id: ids.ana, title: "Shadow a support call" })).status, 200);
  assert.equal((await lead("POST", "/tasks", { subject_id: ids.lead, title: "Plan the next quarter" })).status, 200, "a manager's own list");
  assert.equal((await admin("DELETE", `/tasks/${own.id}`)).status, 200);
});

test("equipment: only admins manage it and only the holder confirms it", async () => {
  const item = { tag: "eq-1", kind: "Laptop", name: "Work laptop", serial_no: "SN-SECRET" };
  assert.equal((await lead("POST", "/assets", item)).status, 403);
  const { data } = await admin("POST", "/assets", item);
  assert.equal((await admin("POST", "/assets", item)).status, 409);
  assert.equal((await ana("GET", "/assets")).data.assets.length, 0);
  assert.equal((await outsider("POST", `/assets/${data.id}/assign`, { user_id: ids.ana })).status, 404);
  assert.equal((await ana("POST", `/assets/${data.id}/assign`, { user_id: ids.ana })).status, 403);
  assert.equal((await admin("POST", `/assets/${data.id}/assign`, { user_id: ids.ana })).status, 200);
  assert.equal((await admin("POST", `/assets/${data.id}/assign`, { user_id: ids.ben })).status, 409);
  assert.equal((await ben("POST", `/assets/${data.id}/received`)).status, 404);
  assert.equal((await ben("POST", `/assets/${data.id}/fault`, { fault: "Broken" })).status, 404);
  assert.equal((await ana("POST", `/assets/${data.id}/received`)).status, 200);
  assert.equal((await ana("POST", `/assets/${data.id}/fault`, { fault: "Screen flickers" })).status, 200);
  assert.equal((await lead("GET", "/assets")).data.assets[0].serial_no, "", "managers do not see serial numbers");
  assert.equal((await ana("GET", "/assets")).data.assets[0].serial_no, "SN-SECRET");
  assert.equal((await lead2("GET", "/assets")).data.assets.length, 0);
  assert.equal((await admin("DELETE", `/assets/${data.id}`)).status, 409);
  await owner("DELETE", `/people/${ids.ana}`);
  const [left] = (await admin("GET", "/assets")).data.assets;
  assert.equal(left.status, "available");
  assert.equal(left.holder_id, null);
});

test("employees cannot delete a document the company put in their file", async () => {
  const file = { title: "Contract", category: "Contract", filename: "c.txt", mime: "text/plain", data: "aGk=" };
  await owner("POST", "/documents", { ...file, owner_id: ids.ben });
  await ben("POST", "/documents", { ...file, title: "My certificate", owner_id: ids.ben });
  const docs = (await ben("GET", "/documents")).data.documents;
  assert.equal((await ben("DELETE", `/documents/${docs.find((d) => d.title === "Contract").id}`)).status, 403);
  assert.equal((await ben("DELETE", `/documents/${docs.find((d) => d.title === "My certificate").id}`)).status, 200);
});

test("requests still reach someone when the manager has left", async () => {
  await owner("PATCH", `/people/${ids.lead}`, { status: "deactivated" });
  await ben("POST", "/expenses", { spent_on: today, category: "Meals", amount: 9, description: "Team lunch" });
  const notes = (await admin("GET", "/notifications")).data.notifications;
  assert.ok(notes.some((n) => n.title === "Ben Staff sent an expense claim"));
});

test("every admin route refuses staff, and every route refuses strangers", async () => {
  const adminOnly = [["POST", "/people"], ["PATCH", `/people/${ids.ben}`], ["DELETE", `/people/${ids.lead2}`], ["POST", `/people/${ids.lead2}/invite`], ["POST", "/payroll"],
    ["GET", "/payroll/1"], ["POST", "/payroll/1/finalise"], ["DELETE", "/payroll/1"], ["PATCH", "/payslips/1"], ["POST", "/announcements"], ["PATCH", "/company"], ["POST", "/departments"],
    ["DELETE", "/departments/1"], ["POST", "/leave-types"], ["PATCH", "/leave-types/1"], ["DELETE", "/leave-types/1"], ["POST", "/holidays"], ["DELETE", "/holidays/1"], ["POST", "/example"],
    ["DELETE", "/example"], ["POST", "/assets"], ["POST", "/assets/1/status"], ["DELETE", "/assets/1"], ["POST", "/tasks/apply"]];
  for (const [method, path] of adminOnly) assert.equal((await ben(method, path, {})).status, 403, `${method} ${path}`);
  const private_ = ["/people", "/dashboard", "/expenses", "/corrections", "/swaps", "/tasks", "/assets", "/documents", "/payroll", "/leave", "/timesheet", "/settings"];
  for (const path of private_) assert.equal((await client("z")("GET", path)).status, 401, path);
});

test("example data covers the newer pages and leaves nothing behind", async () => {
  assert.equal((await outsider("POST", "/example")).status, 200);
  for (const [path, key] of [["/assets", "assets"], ["/tasks", "tasks"], ["/swaps", "swaps"]]) assert.ok((await outsider("GET", path)).data[key].length, path);
  assert.ok((await outsider("GET", "/expenses")).data.team.length >= 4);
  const signOff = (await outsider("GET", "/swaps")).data.swaps.find((s) => s.status === "accepted");
  assert.equal((await outsider("POST", `/swaps/${signOff.id}/decide`, { status: "approved" })).status, 200, "the seeded swap can be approved");
  assert.equal((await outsider("DELETE", "/example")).status, 200);
  for (const [path, key] of [["/assets", "assets"], ["/tasks", "tasks"], ["/swaps", "swaps"]]) assert.equal((await outsider("GET", path)).data[key].length, 0, path);
});
