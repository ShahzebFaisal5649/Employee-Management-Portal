import { fail, v, isAdmin, needAdmin, member, canManage, visibleIds, notify, approverIds, audit } from "../lib.js";
import { dayInZone, addDays, niceDay } from "../../shared/time.js";
import { EXPENSE_CATEGORIES } from "../../shared/rules.js";

const MAX_RECEIPT = 1024 * 1024;
const RECEIPT_TYPES = ["application/pdf", "image/png", "image/jpeg"];

// The receipt itself is left out of lists; it is fetched one at a time.
const LIST = `select e.id, e.user_id, e.spent_on, e.category, e.amount, e.description, e.receipt_name, e.status, e.note, e.run_id, e.created_at,
  u.name, d.name as decided_name, r.period from expenses e join users u on u.id=e.user_id
  left join users d on d.id=e.decided_by left join payroll_runs r on r.id=e.run_id`;

async function claim(q, me, id) {
  const [row] = await q("select * from expenses where id=$1 and org_id=$2", [v.id(id, "Claim"), me.org_id]);
  return row || fail(404, "Claim was not found.");
}

export default [
  ["GET", "/expenses", async ({ db, me }) => {
    const mine = await db.query(`${LIST} where e.user_id=$1 order by e.spent_on desc, e.id desc`, [me.id]);
    if (!isAdmin(me) && me.role !== "manager") return { mine, team: [] };
    const ids = (await visibleIds(db.query, me)).filter((id) => id !== me.id || me.role === "owner");
    const team = ids.length ? await db.query(`${LIST} where e.user_id in (${ids.map(Number).join(",")}) and e.status <> 'cancelled'
      order by (e.status='pending') desc, e.created_at desc limit 200`) : [];
    return { mine, team };
  }],

  ["POST", "/expenses", async ({ db, org, me, body }) => {
    const spent = v.day(body.spent_on, "Date spent");
    const today = dayInZone(new Date(), org.timezone);
    if (spent > today) fail(400, "The date spent cannot be in the future.");
    if (spent < addDays(today, -180)) fail(400, "Claims older than 180 days are not accepted.");
    const category = v.oneOf(body.category, EXPENSE_CATEGORIES, "Category");
    const amount = Math.round(v.num(body.amount, "Amount", 0.01, 1000000) * 100) / 100;
    const description = v.str(body.description, "Description", { min: 3, max: 300 });
    let receipt = ["", "", ""];
    if (body.receipt) {
      const mime = String(body.receipt.mime || "");
      if (!RECEIPT_TYPES.includes(mime)) fail(400, "A receipt must be a PDF, PNG or JPEG file.");
      const data = String(body.receipt.data || "");
      if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) fail(400, "The receipt file could not be read.");
      if (Buffer.from(data, "base64").length > MAX_RECEIPT) fail(413, "Receipts can be up to 1 MB.");
      const [{ total }] = await db.query("select coalesce(sum(length(receipt_data)),0)::int as total from expenses where org_id=$1", [me.org_id]);
      if (total + data.length > 140 * 1024 * 1024) fail(413, "This workspace has used its 100 MB of receipt storage.");
      receipt = [v.str(body.receipt.name, "File name", { max: 160 }), mime, data];
    }
    const [row] = await db.query(
      `insert into expenses (org_id, user_id, spent_on, category, amount, description, receipt_name, receipt_mime, receipt_data)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`, [me.org_id, me.id, spent, category, amount, description, ...receipt]);
    await notify(db.query, me.org_id, await approverIds(db.query, me), `${me.name} sent an expense claim`, `${category}, ${niceDay(spent)}`, "/app/expenses");
    return { id: row.id };
  }],

  ["GET", "/expenses/:id/receipt", async ({ db, me, params }) => {
    const row = await claim(db.query, me, params.id);
    const target = await member(db.query, me, row.user_id);
    if (target.id !== me.id && !canManage(me, target)) fail(404, "Claim was not found.");
    if (!row.receipt_data) fail(404, "This claim has no receipt.");
    return {
      raw: Buffer.from(row.receipt_data, "base64"),
      headers: { "Content-Type": row.receipt_mime, "X-Content-Type-Options": "nosniff", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(row.receipt_name)}` },
    };
  }],

  ["POST", "/expenses/:id/decide", async ({ db, me, params, body }) => {
    const status = v.oneOf(body.status, ["approved", "rejected"], "Decision");
    const note = v.opt(body.note, "Note", 300);
    return db.tx(async (q) => {
      const row = await claim(q, me, params.id);
      const target = await member(q, me, row.user_id);
      if (!canManage(me, target)) fail(403, "This claim is not yours to decide.");
      if (target.id === me.id && me.role !== "owner") fail(403, "Someone else has to approve your own claim.");
      const done = await q("update expenses set status=$1, decided_by=$2, note=$3 where id=$4 and status='pending' returning id", [status, me.id, note, row.id]);
      if (!done.length) fail(409, "This claim has already been decided.");
      if (target.id !== me.id) await notify(q, me.org_id, [target.id], `Your expense claim was ${status}`, `${row.category}, ${niceDay(row.spent_on)}${note ? `. ${note}` : ""}`, "/app/expenses");
      await audit(q, me, `${me.name} ${status} an expense claim from ${target.name}`);
      return { ok: true };
    });
  }],

  ["POST", "/expenses/:id/cancel", async ({ db, me, params }) => {
    const row = await claim(db.query, me, params.id);
    if (row.user_id !== me.id) fail(404, "Claim was not found.");
    const done = await db.query("update expenses set status='cancelled' where id=$1 and status='pending' returning id", [row.id]);
    if (!done.length) fail(409, "Only a claim that is still waiting can be withdrawn.");
    return { ok: true };
  }],

  // For money handed over outside payroll.
  ["POST", "/expenses/:id/paid", async ({ db, me, params }) => {
    needAdmin(me);
    const row = await claim(db.query, me, params.id);
    if (row.status !== "approved") fail(409, "Only an approved claim can be marked as paid.");
    if (row.run_id) fail(409, "This claim is already in a payroll draft. Delete that draft first, or finalise it.");
    await db.query("update expenses set status='paid' where id=$1", [row.id]);
    await audit(db.query, me, `${me.name} marked an expense claim as paid`);
    return { ok: true };
  }],
];
