import { useState } from "react";
import { api, useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { downloadCSV, fmtDay, fmtMinutes, fmtTime, isAdmin, isPlanner } from "../../lib/format.js";
import { addDays, dayInZone, daysBetween, timeInZone, weekStart } from "../../../shared/time.js";
import { workedMinutes, breakTotal } from "../../../shared/rules.js";
import { Avatar, Button, Card, ConfirmButton, Empty, Field, Form, Load, Modal, PageHead, useAct } from "../../ui/kit.jsx";
import Icon from "../../ui/Icon.jsx";
import ClockCard from "./ClockCard.jsx";
import Corrections from "./Corrections.jsx";

export function WeekNav({ week, setWeek, today }) {
  return (
    <div className="week-nav">
      <button type="button" className="icon-btn" aria-label="Previous week" onClick={() => setWeek(addDays(week, -7))}><Icon name="left" /></button>
      <strong>{fmtDay(week, { day: "numeric", month: "short" })} to {fmtDay(addDays(week, 6), { day: "numeric", month: "short", year: "numeric" })}</strong>
      <button type="button" className="icon-btn" aria-label="Next week" onClick={() => setWeek(addDays(week, 7))}><Icon name="right" /></button>
      {week !== weekStart(today) && <Button onClick={() => setWeek(weekStart(today))}>This week</Button>}
    </div>
  );
}

function DayEditor({ person, day, records, onClose }) {
  const { user, org } = useSession();
  const act = useAct();
  const [editing, setEditing] = useState(null);
  const canEdit = isPlanner(user) && (person.id !== user.id || isAdmin(user));
  const entries = records.filter((r) => r.user_id === person.id && r.work_date === day);
  const form = editing || (entries.length === 0 && canEdit ? {} : null);
  return (
    <Modal title={`${person.name}, ${fmtDay(day)}`} onClose={onClose}>
      {!entries.length && <p className="muted">Nothing is recorded for this day.</p>}
      <ul className="rows">
        {entries.map((r) => (
          <li key={r.id}>
            <Icon name="clock" />
            <div>
              <strong className="num">{fmtTime(r.clock_in, org.timezone)} to {r.clock_out ? fmtTime(r.clock_out, org.timezone) : "now"}</strong>
              <span>{fmtMinutes(workedMinutes(r))} worked, {breakTotal(r)} min break{r.edited_by ? ", edited" : ""}{r.note && `. ${r.note}`}</span>
            </div>
            {canEdit && <button type="button" className="icon-btn" aria-label="Edit entry" onClick={() => setEditing(r)}><Icon name="edit" /></button>}
            {canEdit && <ConfirmButton icon="trash" confirm="Delete" aria-label="Delete entry" onConfirm={() => act(() => api("DELETE", `/attendance/${r.id}`), "Entry deleted")} />}
          </li>
        ))}
      </ul>
      {canEdit && !form && <Button icon="plus" onClick={() => setEditing({})}>Add another entry</Button>}
      {form && day <= dayInZone(new Date(), org.timezone) && (
        <Form key={form.id || "new"} submit={form.id ? "Save correction" : "Add entry"} onSubmit={async (v) => {
          const body = { ...v, user_id: person.id, work_date: day };
          await api(form.id ? "PATCH" : "POST", form.id ? `/attendance/${form.id}` : "/attendance", body);
          onClose();
        }}>
          <div className="form-grid three">
            <Field label="Start"><input type="time" name="start" required defaultValue={form.clock_in ? timeInZone(form.clock_in, org.timezone) : org.work_start} /></Field>
            <Field label="End"><input type="time" name="end" required defaultValue={form.clock_out ? timeInZone(form.clock_out, org.timezone) : org.work_end} /></Field>
            <Field label="Break, minutes"><input type="number" name="break_minutes" min="0" max="600" defaultValue={form.id ? breakTotal(form) : 30} /></Field>
          </div>
          <Field label="Note"><input name="note" defaultValue={form.note} maxLength={200} placeholder="Why was this changed?" /></Field>
        </Form>
      )}
    </Modal>
  );
}

export default function Time() {
  const { user, org } = useSession();
  const today = dayInZone(new Date(), org.timezone);
  const [week, setWeek] = useState(weekStart(today));
  const state = useApi(`/timesheet?from=${week}&to=${addDays(week, 6)}`, { poll: 60000 });
  const [open, setOpen] = useState(null);
  const days = daysBetween(week, addDays(week, 6));
  const planner = isPlanner(user);

  const exportCSV = ({ people, records }) => downloadCSV(`timesheet-${week}.csv`, [
    ["Name", "Date", "Clock in", "Clock out", "Break minutes", "Worked minutes", "Note"],
    ...records.slice().reverse().map((r) => [people.find((p) => p.id === r.user_id)?.name, r.work_date, fmtTime(r.clock_in, org.timezone),
      r.clock_out ? fmtTime(r.clock_out, org.timezone) : "", breakTotal(r), workedMinutes(r), r.note]),
  ]);

  return (
    <>
      <PageHead title="Timesheets" sub={planner ? "Hours for your team. Select any cell to see or correct the entries." : "Your recorded hours. Request a correction below if something is wrong."}>
        {state.data && <Button icon="download" onClick={() => exportCSV(state.data)}>Export CSV</Button>}
      </PageHead>
      {!planner && <div className="grid-two"><ClockCard /></div>}
      <WeekNav week={week} setWeek={setWeek} today={today} />
      <Load state={state} rows={6}>
        {({ people, records }) => {
          const minutes = (id, day) => records.filter((r) => r.user_id === id && r.work_date === day).reduce((t, r) => t + workedMinutes(r), 0);
          const active = people.filter((p) => p.status !== "deactivated" || records.some((r) => r.user_id === p.id));
          return (
            <Card className="table-wrap sheet">
              {!active.length && <Empty icon="clock" title="No people yet" />}
              <table>
                <thead><tr><th>Person</th>{days.map((d) => <th key={d} className={d === today ? "today" : ""}>{fmtDay(d, { weekday: "short", day: "numeric" })}</th>)}<th>Total</th></tr></thead>
                <tbody>
                  {active.map((p) => (
                    <tr key={p.id}>
                      <th scope="row"><span className="who"><Avatar name={p.name} size={28} />{p.name}</span></th>
                      {days.map((d) => {
                        const m = minutes(p.id, d);
                        const running = records.some((r) => r.user_id === p.id && r.work_date === d && !r.clock_out);
                        return (
                          <td key={d} className={d === today ? "today" : ""}>
                            <button type="button" className={`cell ${running ? "live" : m > org.standard_minutes ? "over" : m ? "has" : ""}`} onClick={() => setOpen({ person: p, day: d })}
                              aria-label={`${p.name}, ${fmtDay(d)}, ${m ? fmtMinutes(m) : "no time"}`}>{m || running ? fmtMinutes(m) : "-"}</button>
                          </td>
                        );
                      })}
                      <td className="num strong">{fmtMinutes(days.reduce((t, d) => t + minutes(p.id, d), 0))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="key"><span className="cell has">Recorded</span><span className="cell over">Above standard day</span><span className="cell live">In progress</span></p>
              {open && <DayEditor {...open} records={records} onClose={() => setOpen(null)} />}
            </Card>
          );
        }}
      </Load>
      <Corrections />
    </>
  );
}
