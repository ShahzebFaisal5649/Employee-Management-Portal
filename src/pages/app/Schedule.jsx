import { useState } from "react";
import { api, useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { fmtDay, isPlanner } from "../../lib/format.js";
import { addDays, dayInZone, daysBetween, weekday, weekStart } from "../../../shared/time.js";
import { Avatar, Button, Card, Empty, Field, Form, Load, Modal, PageHead, useAct } from "../../ui/kit.jsx";
import Icon from "../../ui/Icon.jsx";
import { WeekNav } from "./Time.jsx";
import Cover, { AskCover } from "./Cover.jsx";

export default function Schedule() {
  const { user, org } = useSession();
  const today = dayInZone(new Date(), org.timezone);
  const [week, setWeek] = useState(weekStart(today));
  const state = useApi(`/shifts?week=${week}`);
  const act = useAct();
  const [adding, setAdding] = useState(null);
  const [cover, setCover] = useState(null);
  const swaps = useApi("/swaps");
  const asked = new Set(swaps.data?.swaps.filter((s) => ["open", "accepted"].includes(s.status)).map((s) => s.shift_id));
  const planner = isPlanner(user);
  const days = daysBetween(week, addDays(week, 6));
  const drafts = state.data?.shifts.filter((s) => !s.published).length || 0;

  return (
    <>
      <PageHead title="Schedule" sub={planner ? "Drafts stay private until you publish the week." : "Published shifts for the team."}>
        {planner && <Button icon="copy" onClick={() => act(() => api("POST", "/shifts/copy", { week }), "Copied last week's shifts")}>Copy last week</Button>}
        {planner && <Button variant="primary" icon="check" disabled={!drafts} onClick={() => act(() => api("POST", "/shifts/publish", { week }), "Week published")}>{drafts ? `Publish ${drafts} shift${drafts === 1 ? "" : "s"}` : "Published"}</Button>}
      </PageHead>
      <WeekNav week={week} setWeek={setWeek} today={today} />
      <Load state={state} rows={6}>
        {({ people, shifts, leave }) => (
          <Card className="table-wrap roster">
            {!people.length && <Empty icon="calendar" title="No people to schedule" />}
            <table>
              <thead><tr><th>Person</th>{days.map((d) => <th key={d} className={d === today ? "today" : ""}>{fmtDay(d, { weekday: "short", day: "numeric" })}</th>)}</tr></thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.id}>
                    <th scope="row"><span className="who"><Avatar name={p.name} size={28} /><span>{p.name}<small>{p.department}</small></span></span></th>
                    {days.map((d) => {
                      const mine = shifts.filter((s) => s.user_id === p.id && s.day === d);
                      const away = leave.some((l) => l.user_id === p.id && l.start_date <= d && l.end_date >= d);
                      return (
                        <td key={d} className={`${d === today ? "today" : ""} ${org.work_days.includes(weekday(d)) ? "" : "off"}`}>
                          {away && <span className="shift away">On leave</span>}
                          {mine.map((s) => (
                            <span key={s.id} className={`shift ${s.published ? "" : "draft"} ${asked.has(s.id) ? "asking" : ""}`}>
                              <b className="num">{s.start_time}-{s.end_time}</b>
                              {s.label && <small>{s.label}</small>}
                              {p.id === user.id && s.published && s.day >= today && !asked.has(s.id) && <button type="button" className="cover" onClick={() => setCover(s)}>Cover</button>}
                              {p.editable && <button type="button" aria-label={`Remove shift for ${p.name} on ${fmtDay(d)}`} onClick={() => act(() => api("DELETE", `/shifts/${s.id}`), "Shift removed")}><Icon name="x" size={12} /></button>}
                            </span>
                          ))}
                          {p.editable && !away && <button type="button" className="add-shift" aria-label={`Add shift for ${p.name} on ${fmtDay(d)}`} onClick={() => setAdding({ person: p, day: d })}><Icon name="plus" size={14} /></button>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </Load>
      <Cover />
      {cover && <AskCover shift={cover} people={state.data?.people || []} onClose={() => setCover(null)} />}
      {adding && (
        <Modal title={`Shift for ${adding.person.name}`} onClose={() => setAdding(null)}>
          <p className="muted">{fmtDay(adding.day, { weekday: "long", day: "numeric", month: "long" })}</p>
          <Form submit="Add shift" onSubmit={async (v) => { await api("POST", "/shifts", { ...v, user_id: adding.person.id, day: adding.day }); setAdding(null); }}>
            <div className="form-grid">
              <Field label="Start"><input type="time" name="start_time" defaultValue={org.work_start} required /></Field>
              <Field label="End"><input type="time" name="end_time" defaultValue={org.work_end} required /></Field>
            </div>
            <Field label="Label (optional)"><input name="label" maxLength={40} placeholder="Front desk, on call" /></Field>
          </Form>
        </Modal>
      )}
    </>
  );
}
