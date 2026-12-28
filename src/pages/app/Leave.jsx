import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { fmtDate, fmtDay, fmtMonth, fmtRange, isPlanner } from "../../lib/format.js";
import { addDays, dayInZone, daysBetween, monthRange, weekday, weekStart } from "../../../shared/time.js";
import { leaveDays } from "../../../shared/rules.js";
import { Avatar, Badge, Button, Card, ConfirmButton, Empty, Field, Form, Load, Modal, PageHead, Tabs, toneOf, useAct } from "../../ui/kit.jsx";
import Icon from "../../ui/Icon.jsx";

const TONE = { approved: "good", pending: "warn", rejected: "bad", cancelled: "" };

export const Balances = ({ balances }) => (
  <ul className="balances">
    {balances.map((b) => (
      <li key={b.type_id} className="card">
        <span>{b.name}</span>
        {b.unlimited ? <b className="num">{b.used}<small> days taken</small></b> : <b className="num">{b.left}<small> of {b.allowance} left</small></b>}
        <div className="meter"><i style={{ width: b.unlimited ? "0%" : `${Math.min(100, (b.used / b.allowance) * 100)}%` }} /><i className="pend" style={{ width: b.unlimited ? "0%" : `${Math.min(100, (b.pending / b.allowance) * 100)}%` }} /></div>
        <small className="muted">{b.used} used, {b.pending} waiting{!b.paid && ", unpaid"}</small>
      </li>
    ))}
  </ul>
);

export function RequestTable({ requests, onCancel, today }) {
  if (!requests.length) return <Empty icon="leave" title="No leave requests yet" />;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Dates</th><th>Type</th><th>Days</th><th>Status</th><th>Note</th>{onCancel && <th><span className="sr">Actions</span></th>}</tr></thead>
        <tbody>
          {requests.map((r) => (
            <tr key={r.id}>
              <td>{fmtRange(r.start_date, r.end_date)}{r.half_day && " (half day)"}</td><td>{r.type}</td><td className="num">{Number(r.days)}</td>
              <td><Badge tone={TONE[r.status]}>{r.status}</Badge></td>
              <td className="muted">{r.note || r.reason}</td>
              {onCancel && <td>{(r.status === "pending" || (r.status === "approved" && r.start_date > today)) && <ConfirmButton confirm="Confirm cancel" onConfirm={() => onCancel(r.id)}>Cancel</ConfirmButton>}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RequestModal({ data, onClose }) {
  const { org } = useSession();
  const today = dayInZone(new Date(), org.timezone);
  const [f, setF] = useState({ type_id: data.balances[0]?.type_id, start_date: "", end_date: "", half_day: false });
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value, ...(k === "start_date" && (!p.end_date || p.end_date < e.target.value) ? { end_date: e.target.value } : {}) }));
  const days = f.start_date && f.end_date >= f.start_date
    ? leaveDays({ from: f.start_date, to: f.end_date, halfDay: f.half_day, workDays: org.work_days, holidays: data.holidays.map((h) => h.day) }) : null;
  const balance = data.balances.find((b) => b.type_id === Number(f.type_id));
  return (
    <Modal title="Request leave" onClose={onClose}>
      <Form submit="Send request" extra={<Button onClick={onClose}>Close</Button>} onSubmit={async (v) => { await api("POST", "/leave", { ...v, half_day: f.half_day && f.start_date === f.end_date }); onClose(); }}>
        <Field label="Type"><select name="type_id" value={f.type_id} onChange={set("type_id")}>{data.balances.map((b) => <option key={b.type_id} value={b.type_id}>{b.name}</option>)}</select></Field>
        <div className="form-grid">
          <Field label="First day"><input type="date" name="start_date" required min={addDays(today, -30)} value={f.start_date} onChange={set("start_date")} /></Field>
          <Field label="Last day"><input type="date" name="end_date" required min={f.start_date} value={f.end_date} onChange={set("end_date")} /></Field>
        </div>
        {f.start_date && f.start_date === f.end_date && <label className="check"><input type="checkbox" checked={f.half_day} onChange={set("half_day")} />Half day only</label>}
        <Field label="Reason (optional)"><textarea name="reason" rows={2} maxLength={300} /></Field>
        {days != null && (
          <p className={`notice ${balance && !balance.unlimited && days > balance.left ? "bad" : ""}`}>
            <Icon name="calendar" size={16} />{days === 0 ? "Those are all days off." : `${days} working day${days === 1 ? "" : "s"}${balance && !balance.unlimited ? `, ${balance.left} left before this request` : ""}.`}
          </p>
        )}
      </Form>
    </Modal>
  );
}

function Mine() {
  const { org } = useSession();
  const [params, setParams] = useSearchParams();
  const state = useApi("/leave");
  const act = useAct();
  const today = dayInZone(new Date(), org.timezone);
  return (
    <Load state={state}>
      {(d) => (
        <>
          <Balances balances={d.balances} />
          <Card title="Your requests" action={<Button variant="primary" icon="plus" onClick={() => setParams({ new: "1" })}>Request leave</Button>}>
            <RequestTable requests={d.requests} today={today} onCancel={(id) => act(() => api("POST", `/leave/${id}/cancel`), "Request cancelled")} />
          </Card>
          <Card title="Public holidays">
            {!d.holidays.some((h) => h.day >= today) && <p className="muted">No upcoming holidays are listed.</p>}
            <ul className="holiday-row">{d.holidays.filter((h) => h.day >= today).slice(0, 6).map((h) => <li key={h.id}><b>{fmtDate(h.day)}</b><span>{h.name}</span></li>)}</ul>
          </Card>
          {params.has("new") && <RequestModal data={d} onClose={() => setParams({})} />}
        </>
      )}
    </Load>
  );
}

function Calendar() {
  const { org } = useSession();
  const today = dayInZone(new Date(), org.timezone);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [first, last] = monthRange(month);
  const from = weekStart(first);
  const to = addDays(weekStart(last), 6);
  const state = useApi(`/calendar?from=${from}&to=${to}`);
  const shift = (n) => {
    const [y, m] = month.split("-").map(Number);
    setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7));
  };
  return (
    <Card>
      <div className="week-nav">
        <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => shift(-1)}><Icon name="left" /></button>
        <strong>{fmtMonth(month)}</strong>
        <button type="button" className="icon-btn" aria-label="Next month" onClick={() => shift(1)}><Icon name="right" /></button>
        {month !== today.slice(0, 7) && <Button onClick={() => setMonth(today.slice(0, 7))}>Today</Button>}
      </div>
      <Load state={state}>
        {({ leave, holidays }) => (
          <>
            <div className="month">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <b key={d}>{d}</b>)}
              {daysBetween(from, to).map((day) => {
                const off = !org.work_days.includes(weekday(day));
                const holiday = holidays.find((h) => h.day === day);
                const items = off || holiday ? [] : leave.filter((l) => l.start_date <= day && l.end_date >= day);
                return (
                  <div key={day} className={`${day.slice(0, 7) !== month ? "out" : ""} ${off ? "off" : ""} ${day === today ? "today" : ""}`}>
                    <time dateTime={day}>{Number(day.slice(8))}</time>
                    {holiday && <span className="holiday">{holiday.name}</span>}
                    {items.slice(0, 3).map((l) => (
                      <span key={l.id} className={l.status} style={{ borderColor: toneOf(l.name) }} title={`${l.name}, ${l.type}, ${l.status}`}>{l.name.split(" ")[0]}</span>
                    ))}
                    {items.length > 3 && <small>+{items.length - 3} more</small>}
                  </div>
                );
              })}
            </div>
            <ul className="month-list">
              {!leave.length && <li className="muted">No one is away this month.</li>}
              {leave.map((l) => <li key={l.id}><Avatar name={l.name} size={28} /><div><strong>{l.name}</strong><span>{fmtRange(l.start_date, l.end_date)}, {l.type}{l.status === "pending" && " (waiting)"}</span></div></li>)}
            </ul>
          </>
        )}
      </Load>
    </Card>
  );
}

function Approvals() {
  const state = useApi("/approvals", { poll: 60000 });
  const act = useAct();
  const [notes, setNotes] = useState({});
  const decide = (r, status) => act(() => api("POST", `/leave/${r.id}/decide`, { status, note: notes[r.id] || "" }), `${status === "approved" ? "Approved" : "Declined"} ${r.name}'s leave`);
  return (
    <Load state={state}>
      {({ requests }) => {
        const pending = requests.filter((r) => r.status === "pending");
        const decided = requests.filter((r) => r.status !== "pending");
        return (
          <>
            {!pending.length && <Card><Empty icon="check" title="Nothing waiting for you">New requests from your team appear here.</Empty></Card>}
            <ul className="approvals">
              {pending.map((r) => (
                <li key={r.id} className="card">
                  <header><Avatar name={r.name} size={40} /><div><strong>{r.name}</strong><span>{r.title}</span></div><Badge>{r.type}</Badge></header>
                  <p className="big">{fmtRange(r.start_date, r.end_date)} <span>{Number(r.days)} day{Number(r.days) === 1 ? "" : "s"}</span></p>
                  {r.reason && <p className="muted">{r.reason}</p>}
                  <input aria-label={`Note to ${r.name}`} placeholder="Add a note (optional)" maxLength={300} value={notes[r.id] || ""} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} />
                  <div className="actions">
                    <Button icon="x" onClick={() => decide(r, "rejected")}>Decline</Button>
                    <Button variant="primary" icon="check" onClick={() => decide(r, "approved")}>Approve</Button>
                  </div>
                </li>
              ))}
            </ul>
            {decided.length > 0 && (
              <Card title="Decided">
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Person</th><th>Dates</th><th>Type</th><th>Status</th><th>Decided by</th></tr></thead>
                    <tbody>{decided.slice(0, 30).map((r) => <tr key={r.id}><td>{r.name}</td><td>{fmtDay(r.start_date)} to {fmtDay(r.end_date)}</td><td>{r.type}</td><td><Badge tone={TONE[r.status]}>{r.status}</Badge></td><td>{r.decided_name}</td></tr>)}</tbody>
                  </table>
                </div>
              </Card>
            )}
          </>
        );
      }}
    </Load>
  );
}

export default function Leave() {
  const { user } = useSession();
  const { tab = "mine" } = useParams();
  const navigate = useNavigate();
  const planner = isPlanner(user);
  const approvals = useApi(planner ? "/approvals" : null);
  return (
    <>
      <PageHead title="Leave" sub="Balances count working days only and skip public holidays." />
      <Tabs label="Leave sections" value={tab} onChange={(t) => navigate(t === "mine" ? "/app/leave" : `/app/leave/${t}`)}
        items={[["mine", "My leave"], ["calendar", "Team calendar"], ...(planner ? [["approvals", "Approvals", approvals.data?.requests.filter((r) => r.status === "pending").length || 0]] : [])]} />
      {tab === "calendar" ? <Calendar /> : tab === "approvals" && planner ? <Approvals /> : <Mine />}
    </>
  );
}
