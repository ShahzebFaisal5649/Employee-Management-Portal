import { useState } from "react";
import { api, useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { fmtDay } from "../../lib/format.js";
import { Badge, Button, Card, Empty, Field, Form, Load, Modal, useAct } from "../../ui/kit.jsx";

const STATUS = { open: ["warn", "Looking for cover"], accepted: ["warn", "Waiting for sign-off"], approved: ["good", "Approved"], declined: ["bad", "Declined"] };

export function AskCover({ shift, people, onClose }) {
  const { user } = useSession();
  return (
    <Modal title="Ask for cover" onClose={onClose}>
      <p className="muted">{fmtDay(shift.day, { weekday: "long", day: "numeric", month: "long" })}, {shift.start_time} to {shift.end_time}. It stays yours until a colleague accepts and a manager approves.</p>
      <Form submit="Ask" extra={<Button onClick={onClose}>Cancel</Button>} onSubmit={async (v) => { await api("POST", "/swaps", { ...v, shift_id: shift.id }); onClose(); }}>
        <Field label="Who"><select name="to_user"><option value="">Anyone on the team</option>{people.filter((p) => p.id !== user.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Reason (optional)"><input name="reason" maxLength={200} /></Field>
      </Form>
    </Modal>
  );
}

export default function Cover() {
  const state = useApi("/swaps", { poll: 60000 });
  const act = useAct();
  const [busy, setBusy] = useState(0);
  const run = async (id, fn, done) => { setBusy(id); await act(fn, done); setBusy(0); };
  return (
    <Card title="Shift cover">
      <Load state={state}>
        {({ swaps }) => (
          <>
            {!swaps.length && <Empty icon="swap" title="Nobody needs cover">To hand over one of your published shifts, press Cover on it in the rota.</Empty>}
            <ul>
              {swaps.map((s) => (
                <li className="ticket" key={s.id}>
                  <span className="stamp"><b>{Number(s.day.slice(8))}</b><small>{fmtDay(s.day, { month: "short" })}</small></span>
                  <div>
                    <strong>{s.from_name}, {s.start_time} to {s.end_time}</strong>
                    <span>{s.to_name ? `${s.status === "open" ? "Offered to" : "Covered by"} ${s.to_name}` : "Open to anyone"}{s.reason && `. ${s.reason}`}</span>
                  </div>
                  <div className="actions">
                    <Badge tone={STATUS[s.status][0]}>{STATUS[s.status][1]}</Badge>
                    {s.can_take && <Button variant="primary" icon="check" busy={busy === s.id} onClick={() => run(s.id, () => api("POST", `/swaps/${s.id}/accept`), "Thanks. Waiting for your manager.")}>Take this shift</Button>}
                    {s.can_sign && <Button icon="x" onClick={() => run(s.id, () => api("POST", `/swaps/${s.id}/decide`, { status: "declined" }), "Cover declined")}>Decline</Button>}
                    {s.can_sign && <Button variant="primary" icon="check" busy={busy === s.id} onClick={() => run(s.id, () => api("POST", `/swaps/${s.id}/decide`, { status: "approved" }), "Rota updated")}>Approve</Button>}
                    {s.mine && ["open", "accepted"].includes(s.status) && <Button onClick={() => run(s.id, () => api("POST", `/swaps/${s.id}/cancel`), "Request withdrawn")}>Withdraw</Button>}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Load>
    </Card>
  );
}
