// The equipment register: who holds what, whether it arrived and whether it works.
import { fail, v, isAdmin, needAdmin, member, visibleIds, notify, adminIds, audit } from "../lib.js";
import { ASSET_KINDS } from "../../shared/rules.js";

async function asset(q, me, id) {
  const [row] = await q("select * from assets where id=$1 and org_id=$2", [v.id(id, "Item"), me.org_id]);
  return row || fail(404, "Item was not found.");
}
const record = (q, me, id, what) => q("insert into asset_events (org_id, asset_id, what) values ($1,$2,$3)", [me.org_id, id, what]);

export default [
  ["GET", "/assets", async ({ db, me }) => {
    let rows = await db.query("select a.*, u.name as holder from assets a left join users u on u.id=a.holder_id where a.org_id=$1 order by a.tag", [me.org_id]);
    if (!isAdmin(me)) {
      // Managers can see what their team holds; serial numbers stay with admins and the holder.
      const team = new Set(await visibleIds(db.query, me));
      rows = rows.filter((r) => r.holder_id && team.has(r.holder_id)).map((r) => (r.holder_id === me.id ? r : { ...r, serial_no: "", fault: "" }));
    }
    const ids = rows.filter((r) => isAdmin(me) || r.holder_id === me.id).map((r) => r.id);
    const events = ids.length ? await db.query(`select asset_id, what, at from asset_events where asset_id in (${ids.map(Number).join(",")}) order by id desc`) : [];
    return { assets: rows.map((r) => ({ ...r, history: events.filter((e) => e.asset_id === r.id).slice(0, 6) })) };
  }],

  ["POST", "/assets", async ({ db, me, body }) => {
    needAdmin(me);
    const tag = v.str(body.tag, "Asset tag", { max: 24 }).toUpperCase();
    const [row] = await db.query("insert into assets (org_id, tag, kind, name, serial_no) values ($1,$2,$3,$4,$5) on conflict (org_id, tag) do nothing returning id",
      [me.org_id, tag, v.oneOf(body.kind, ASSET_KINDS, "Type"), v.str(body.name, "Name", { min: 2, max: 80 }), v.opt(body.serial_no, "Serial number", 60)]);
    if (!row) fail(409, "That asset tag is already in use.");
    await record(db.query, me, row.id, "Added to the register");
    await audit(db.query, me, `${me.name} added equipment ${tag}`);
    return { id: row.id };
  }],

  ["POST", "/assets/:id/assign", async ({ db, me, params, body }) => {
    needAdmin(me);
    return db.tx(async (q) => {
      const row = await asset(q, me, params.id);
      if (row.status !== "available") fail(409, "Only an available item can be handed out.");
      const person = await member(q, me, body.user_id);
      if (person.status === "deactivated") fail(400, "That account is deactivated.");
      await q("update assets set holder_id=$1, status='assigned', received_at=null, fault='' where id=$2", [person.id, row.id]);
      await record(q, me, row.id, `Handed to ${person.name}`);
      if (person.id !== me.id) await notify(q, me.org_id, [person.id], "Equipment assigned to you", `${row.name} (${row.tag}). Confirm when you have it.`, "/app/equipment");
      await audit(q, me, `${me.name} assigned ${row.tag} to ${person.name}`);
      return { ok: true };
    });
  }],

  // Admin moves an item back to stock, off to repair or out of service.
  ["POST", "/assets/:id/status", async ({ db, me, params, body }) => {
    needAdmin(me);
    const status = v.oneOf(body.status, ["available", "repair", "retired"], "Status");
    return db.tx(async (q) => {
      const row = await asset(q, me, params.id);
      await q("update assets set status=$1, holder_id=null, received_at=null, fault=case when $1='available' then '' else fault end where id=$2", [status, row.id]);
      await record(q, me, row.id, { available: "Returned to stock", repair: "Sent for repair", retired: "Retired" }[status]);
      await audit(q, me, `${me.name} marked ${row.tag} as ${status}`);
      return { ok: true };
    });
  }],

  ["POST", "/assets/:id/received", async ({ db, me, params }) => {
    const row = await asset(db.query, me, params.id);
    if (row.holder_id !== me.id) fail(404, "Item was not found.");
    if (row.received_at) fail(409, "You already confirmed this item.");
    await db.query("update assets set received_at=now() where id=$1", [row.id]);
    await record(db.query, me, row.id, `${me.name} confirmed receipt`);
    return { ok: true };
  }],

  ["POST", "/assets/:id/fault", async ({ db, me, params, body }) => {
    const fault = v.str(body.fault, "What is wrong", { min: 3, max: 300 });
    const row = await asset(db.query, me, params.id);
    if (row.holder_id !== me.id && !isAdmin(me)) fail(404, "Item was not found.");
    await db.query("update assets set fault=$1 where id=$2", [fault, row.id]);
    await record(db.query, me, row.id, `Fault reported: ${fault}`);
    await notify(db.query, me.org_id, (await adminIds(db.query, me.org_id)).filter((id) => id !== me.id), "Equipment fault reported", `${row.name} (${row.tag})`, "/app/equipment");
    return { ok: true };
  }],

  ["DELETE", "/assets/:id", async ({ db, me, params }) => {
    needAdmin(me);
    const row = await asset(db.query, me, params.id);
    if (row.status === "assigned") fail(409, "Take the item back before deleting it.");
    await db.query("delete from assets where id=$1", [row.id]);
    await audit(db.query, me, `${me.name} deleted equipment ${row.tag}`);
    return { ok: true };
  }],
];
