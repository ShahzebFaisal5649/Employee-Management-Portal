import { useState } from "react";
import { api, useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { ago, isAdmin } from "../../lib/format.js";
import { Avatar, Badge, Button, Card, ConfirmButton, Empty, Field, Form, Load, Modal, PageHead, useAct } from "../../ui/kit.jsx";

export default function Announcements() {
  const { user } = useSession();
  const act = useAct();
  const state = useApi("/announcements");
  const [writing, setWriting] = useState(false);
  const admin = isAdmin(user);
  return (
    <>
      <PageHead title="Announcements" sub="News for the whole company.">
        {admin && <Button variant="primary" icon="megaphone" onClick={() => setWriting(true)}>New announcement</Button>}
      </PageHead>
      <Load state={state}>
        {({ announcements }) => (
          <div className="feed">
            {!announcements.length && <Card><Empty icon="megaphone" title="Nothing posted yet" /></Card>}
            {announcements.map((a) => (
              <article className={`card post ${a.pinned ? "pinned" : ""}`} key={a.id}>
                <header><Avatar name={a.author || "Admin"} /><div><strong>{a.author || "Former admin"}</strong><time>{ago(a.created_at)}</time></div>{a.pinned && <Badge tone="warn">Pinned</Badge>}</header>
                <h2>{a.title}</h2>
                <p>{a.body}</p>
                {admin && (
                  <div className="actions">
                    <Button icon="pin" onClick={() => act(() => api("PATCH", `/announcements/${a.id}`, { pinned: !a.pinned }))}>{a.pinned ? "Unpin" : "Pin"}</Button>
                    <ConfirmButton icon="trash" onConfirm={() => act(() => api("DELETE", `/announcements/${a.id}`), "Announcement deleted")}>Delete</ConfirmButton>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </Load>
      {writing && (
        <Modal title="New announcement" onClose={() => setWriting(false)}>
          <Form submit="Publish" onSubmit={async (v) => { await api("POST", "/announcements", { ...v, pinned: !!v.pinned }); setWriting(false); }}>
            <Field label="Title"><input name="title" required maxLength={120} /></Field>
            <Field label="Message"><textarea name="body" rows={6} required maxLength={4000} /></Field>
            <label className="check"><input type="checkbox" name="pinned" />Pin to the top</label>
          </Form>
        </Modal>
      )}
    </>
  );
}
