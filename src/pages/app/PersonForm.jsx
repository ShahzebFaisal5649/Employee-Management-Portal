import { useState } from "react";
import { api, useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { ROLE } from "../../lib/format.js";
import { Button, Field, Form, Modal } from "../../ui/kit.jsx";

export function InviteLink({ path, name, onClose }) {
  const link = `${location.origin}${path}`;
  const [copied, setCopied] = useState(false);
  return (
    <Modal title="Sign-in link ready" onClose={onClose}>
      <p>Send this link to {name}. No email is sent for you. It lets them choose a password, works once and expires in seven days.</p>
      <div className="copy-row">
        <input readOnly value={link} aria-label="Sign-in link" onFocus={(e) => e.target.select()} />
        <Button variant="primary" icon={copied ? "check" : "copy"} onClick={() => navigator.clipboard?.writeText(link).then(() => setCopied(true))}>{copied ? "Copied" : "Copy"}</Button>
      </div>
    </Modal>
  );
}

export default function PersonForm({ person, onClose, onInvite }) {
  const { user } = useSession();
  const settings = useApi("/settings");
  const people = useApi("/people");
  const p = person || {};
  if (!settings.data || !people.data) return <Modal title="Loading" onClose={onClose}><div className="skeleton"><span /><span /></div></Modal>;
  return (
    <Modal title={person ? `Edit ${p.name}` : "Add a person"} onClose={onClose} wide>
      <Form submit={person ? "Save changes" : "Add person"} extra={<Button onClick={onClose}>Cancel</Button>} onSubmit={async (v) => {
        const res = person ? await api("PATCH", `/people/${p.id}`, v) : await api("POST", "/people", v);
        onClose();
        if (res.invite) onInvite(res.invite, v.name);
      }}>
        <div className="form-grid">
          <Field label="Full name"><input name="name" defaultValue={p.name} required minLength={2} /></Field>
          <Field label="Work email"><input name="email" type="email" defaultValue={p.email} required /></Field>
          <Field label="Job title"><input name="title" defaultValue={p.title} maxLength={80} /></Field>
          <Field label="Role">
            <select name="role" defaultValue={p.role || "employee"}>
              {Object.entries(ROLE).filter(([k]) => k !== "owner" || user.role === "owner").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Department">
            <select name="department_id" defaultValue={p.department_id || ""}>
              <option value="">None</option>
              {settings.data.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label="Manager">
            <select name="manager_id" defaultValue={p.manager_id || ""}>
              <option value="">None</option>
              {people.data.people.filter((m) => m.id !== p.id && m.role !== "employee" && m.status !== "deactivated").map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </Field>
          <Field label="Annual salary" hint="Visible to admins and this person only."><input name="salary" type="number" min="0" step="any" defaultValue={p.salary || ""} /></Field>
          <Field label="Start date"><input name="start_date" type="date" defaultValue={p.start_date || ""} /></Field>
          <Field label="Phone"><input name="phone" defaultValue={p.phone} maxLength={40} /></Field>
          <Field label="Location"><input name="location" defaultValue={p.location} maxLength={80} /></Field>
        </div>
      </Form>
    </Modal>
  );
}
