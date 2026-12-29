import { fail, v, isAdmin, needAdmin, member, notify, audit } from "../lib.js";

const MAX_FILE = 2 * 1024 * 1024;
const MIMES = {
  "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg", "text/plain": "txt", "text/csv": "csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};

const activeIds = async (db, org) => (await db.query("select id from users where org_id=$1 and status='active'", [org])).map((r) => r.id);

async function document(db, me, id) {
  const [doc] = await db.query("select * from documents where id=$1 and org_id=$2", [v.id(id, "Document"), me.org_id]);
  if (!doc || (doc.owner_id && doc.owner_id !== me.id && !isAdmin(me))) fail(404, "Document was not found.");
  return doc;
}

export default [
  ["GET", "/announcements", async ({ db, me }) => ({
    announcements: await db.query(
      `select a.*, u.name as author from announcements a left join users u on u.id=a.author_id
       where a.org_id=$1 order by a.pinned desc, a.created_at desc limit 100`, [me.org_id]),
  })],
  ["POST", "/announcements", async ({ db, me, body }) => {
    needAdmin(me);
    const title = v.str(body.title, "Title", { max: 120 });
    await db.query("insert into announcements (org_id, author_id, title, body, pinned) values ($1,$2,$3,$4,$5)",
      [me.org_id, me.id, title, v.str(body.body, "Message", { max: 4000 }), !!body.pinned]);
    await notify(db.query, me.org_id, (await activeIds(db, me.org_id)).filter((id) => id !== me.id), "New announcement", title, "/app/announcements");
    return { ok: true };
  }],
  ["PATCH", "/announcements/:id", async ({ db, me, params, body }) => {
    needAdmin(me);
    await db.query("update announcements set pinned=$1 where id=$2 and org_id=$3", [!!body.pinned, v.id(params.id), me.org_id]);
    return { ok: true };
  }],
  ["DELETE", "/announcements/:id", async ({ db, me, params }) => {
    needAdmin(me);
    await db.query("delete from announcements where id=$1 and org_id=$2", [v.id(params.id), me.org_id]);
    return { ok: true };
  }],

  ["GET", "/documents", async ({ db, me, query }) => {
    const only = query.user ? (await member(db.query, me, query.user)).id : null;
    if (only && only !== me.id && !isAdmin(me)) fail(403, "You cannot see this person's documents.");
    const rows = await db.query(
      `select d.id, d.owner_id, d.title, d.category, d.filename, d.mime, d.size, d.needs_ack, d.created_at, d.uploaded_by,
         o.name as owner, a.at as acked_at,
         (select count(*)::int from document_acks k where k.document_id=d.id) as acks
       from documents d left join users o on o.id=d.owner_id
       left join document_acks a on a.document_id=d.id and a.user_id=$2
       where d.org_id=$1 ${isAdmin(me) ? "" : "and (d.owner_id is null or d.owner_id=$2)"} order by d.created_at desc`,
      [me.org_id, me.id]);
    return { documents: only ? rows.filter((r) => r.owner_id === only) : rows };
  }],
  ["POST", "/documents", async ({ db, me, body }) => {
    const owner = body.owner_id ? (await member(db.query, me, body.owner_id)).id : null;
    if (!isAdmin(me) && owner !== me.id) fail(403, "You can only upload to your own file.");
    const mime = String(body.mime || "");
    if (!MIMES[mime]) fail(400, "Upload a PDF, Word, Excel, CSV, text, PNG or JPEG file.");
    const data = String(body.data || "");
    if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) fail(400, "Choose a file to upload.");
    const size = Buffer.from(data, "base64").length;
    if (size > MAX_FILE) fail(413, "Files can be up to 2 MB.");
    const [{ total }] = await db.query("select coalesce(sum(size),0)::int as total from documents where org_id=$1", [me.org_id]);
    if (total + size > 100 * 1024 * 1024) fail(413, "This workspace has used its 100 MB of document storage.");
    const title = v.str(body.title, "Title", { max: 120 });
    const needsAck = !owner && isAdmin(me) && !!body.needs_ack;
    await db.query(
      `insert into documents (org_id, owner_id, title, category, filename, mime, size, data, needs_ack, uploaded_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [me.org_id, owner, title, v.str(body.category, "Category", { max: 40 }), v.str(body.filename, "File name", { max: 160 }), mime, size, data, needsAck, me.id]);
    if (needsAck) await notify(db.query, me.org_id, (await activeIds(db, me.org_id)).filter((id) => id !== me.id), "Please read and acknowledge", title, "/app/documents");
    else if (owner && owner !== me.id) await notify(db.query, me.org_id, [owner], "A document was added to your file", title, "/app/documents");
    await audit(db.query, me, `${me.name} uploaded "${title}"`);
    return { ok: true };
  }],
  ["GET", "/documents/:id/file", async ({ db, me, params }) => {
    const doc = await document(db, me, params.id);
    return {
      raw: Buffer.from(doc.data, "base64"),
      headers: {
        "Content-Type": doc.mime, "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(doc.filename)}`,
      },
    };
  }],
  ["POST", "/documents/:id/ack", async ({ db, me, params }) => {
    const doc = await document(db, me, params.id);
    await db.query("insert into document_acks (document_id, user_id) values ($1,$2) on conflict do nothing", [doc.id, me.id]);
    return { ok: true };
  }],
  ["DELETE", "/documents/:id", async ({ db, me, params }) => {
    const doc = await document(db, me, params.id);
    if (!isAdmin(me) && (doc.owner_id !== me.id || doc.uploaded_by !== me.id)) fail(403, "Only admins can delete documents the company added.");
    await db.query("delete from documents where id=$1", [doc.id]);
    await audit(db.query, me, `${me.name} deleted "${doc.title}"`);
    return { ok: true };
  }],

  ["GET", "/notifications", async ({ db, me }) => ({
    notifications: await db.query("select * from notifications where user_id=$1 order by id desc limit 60", [me.id]),
  })],
  ["POST", "/notifications/read", async ({ db, me, body }) => {
    if (body.id) await db.query("update notifications set read_at=now() where id=$1 and user_id=$2 and read_at is null", [v.id(body.id), me.id]);
    else await db.query("update notifications set read_at=now() where user_id=$1 and read_at is null", [me.id]);
    return { ok: true };
  }],
];
