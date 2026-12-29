import { useState } from "react";
import { api, useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { fmtDay, fmtTime } from "../../lib/format.js";
import { addDays, dayInZone, timeInZone } from "../../../shared/time.js";
import { breakTotal } from "../../../shared/rules.js";
import { Badge, Button, Card, Empty, Field, Form, Load, Modal, useAct } from "../../ui/kit.jsx";

const TONE = { pending: "warn", approved: "good", rejected: "bad", cancelled: "" };

function Ask({ onClose }) {
  const { org } = useSession();
  const today = dayInZone(new Date(), org.timezone);
  const [day, setDay] = useState(addDays(today, -1));
  const records = useApi(`/timesheet?from=${day}&to=${day}`);
  const { user } = useSession();
  const entry = records.data?.records.find((r) => r.user_id === user.id);
  return (
    <Modal title="Request a time correction" onClose={onClose}>
      <Form key={`${day}-${entry?.id || "none"}-${!!records.data}`} submit="Send to manager" extra={<Button onClick={onClose}>Cancel</Button>} onSubmit={async (v) => { await api("POST", "/corrections", { ...v, entry_id: entry?.id }); onClose(); }}>
        <Field label="Day"><input type="date" name="work_date" required max={today} min={addDays(today, -60)} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></Field>
        <p className="notice">{entry ? `Recorded now: ${fmtTime(entry.clock_in, org.timezone)} to ${entry.clock_out ? fmtTime(entry.clock_out, org.timezone) : "still open"}. Your request replaces it.` : "Nothing is recorded for this day. Your request adds it."}</p>
        <div className="form-grid three">
          <Field label="Start"><input type="time" name="start" required defaultValue={entry ? timeInZone(entry.clock_in, org.timezone) : org.work_start} /></Field>
          <Field label="End"><input type="time" name="end" required defaultValue={entry?.clock_out ? timeInZone(entry.clock_out, org.timezone) : org.work_end} /></Field>
          <Field label="Break, minutes"><input type="number" name="break_minutes" min="0" max="600" defaultValue={entry ? breakTotal(entry) : 30} /></Field>
        </div>
        <Field label="Why"><input name="reason" required minLength={3} maxLength={300} placeholder="Forgot to clock out, off-site visit" /></Field>
      </Form>
    </Modal>
  );
}

export default function Corrections() {
  const state = useApi("/corrections", { poll: 60000 });
  const act = useAct();
  const [asking, setAsking] = useState(false);
  const line = (r) => `${fmtDay(r.work_date)}, ${r.start_time} to ${r.end_time}, ${r.break_minutes} min break`;
  return (
    <Card title="Time corrections" action={<Button icon="edit" onClick={() => setAsking(true)}>Request a correction</Button>}>
      <Load state={state}>
        {({ mine, team }) => {
          const waiting = team.filter((r) => r.status === "pending");
          return (
            <>
              {!mine.length && !waiting.length && <Empty icon="clock" title="No corrections">Missed a clock in or out? Ask for it to be fixed here.</Empty>}
              <ul className="rows">
                {waiting.map((r) => (
                  <li key={`t${r.id}`}>
                    <div><strong>{r.name}: {line(r)}</strong><span>{r.reason}</span></div>
                    <Button icon="x" onClick={() => act(() => api("POST", `/corrections/${r.id}/decide`, { status: "rejected" }), "Correction declined")}>Decline</Button>
                    <Button variant="primary" icon="check" onClick={() => act(() => api("POST", `/corrections/${r.id}/decide`, { status: "approved" }), "Timesheet updated")}>Approve</Button>
                  </li>
                ))}
                {mine.map((r) => (
                  <li key={r.id}>
                    <div><strong>{line(r)}</strong><span>{r.reason}{r.note ? `. ${r.note}` : ""}{r.decided_name ? `. Decided by ${r.decided_name}` : ""}</span></div>
                    <Badge tone={TONE[r.status]}>{r.status}</Badge>
                    {r.status === "pending" && <Button onClick={() => act(() => api("POST", `/corrections/${r.id}/cancel`), "Request withdrawn")}>Withdraw</Button>}
                  </li>
                ))}
              </ul>
            </>
          );
        }}
      </Load>
      {asking && <Ask onClose={() => setAsking(false)} />}
    </Card>
  );
}
