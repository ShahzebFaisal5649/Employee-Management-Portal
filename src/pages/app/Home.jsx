import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { ago, fmtDay, fmtRange, isAdmin, isPlanner, STATE } from "../../lib/format.js";
import { Avatar, Button, Card, CountUp, Empty, Load, PageHead, useAct } from "../../ui/kit.jsx";
import { Bars, Columns, Donut } from "../../ui/charts.jsx";
import Icon from "../../ui/Icon.jsx";
import ClockCard from "./ClockCard.jsx";
import OfficeView from "../../three/OfficeView.jsx";

function Setup({ setup }) {
  const act = useAct();
  const [busy, setBusy] = useState(false);
  const steps = [
    ["Add your departments", setup.departments > 0, "/app/settings/departments"],
    ["Invite your first colleague", setup.people > 1, "/app/people?new=1"],
    ["Enter salaries for payroll", setup.salaries > 0, "/app/people"],
    ["Add public holidays", setup.holidays > 0, "/app/settings/holidays"],
  ];
  const done = steps.filter((s) => s[1]).length;
  if (done === steps.length) return null;
  return (
    <Card className="setup span-2" title="Set up your workspace" action={<span className="muted">{done} of {steps.length} done</span>}>
      <div className="meter"><i style={{ width: `${(done / steps.length) * 100}%` }} /></div>
      <ul>
        {steps.map(([label, ok, to]) => (
          <li key={label} className={ok ? "ok" : ""}><span>{ok && <Icon name="check" size={14} />}</span><Link to={to}>{label}</Link></li>
        ))}
      </ul>
      {setup.people === 1 && (
        <div className="setup-example">
          <p>Want to look around first? Fill the workspace with sixteen fictional colleagues, six weeks of hours, leave and shifts. You can remove it all in one click.</p>
          <Button icon="plus" busy={busy} onClick={async () => { setBusy(true); await act(() => api("POST", "/example"), "Example data added"); setBusy(false); }}>Add example data</Button>
        </div>
      )}
    </Card>
  );
}

function Attention({ attention }) {
  const items = [
    ["expenses", "Expense claims to review", "/app/expenses?tab=team"],
    ["corrections", "Time corrections to review", "/app/time"],
    ["cover", "Shift swaps to sign off", "/app/schedule"],
    ["offers", "Shifts needing cover", "/app/schedule"],
    ["tasks", "Checklist tasks for you", "/app/checklists"],
    ["equipment", "Equipment to confirm", "/app/equipment"],
  ].filter(([k]) => attention[k] > 0);
  if (!items.length) return null;
  return (
    <Card className="span-2" title="Needs you">
      <div className="attention">{items.map(([k, label, to]) => <Link key={k} to={to}><b><CountUp value={attention[k]} /></b>{label}</Link>)}</div>
    </Card>
  );
}

function Approvals({ pending }) {
  const act = useAct();
  return (
    <Card title="Waiting for you" action={<Link to="/app/leave/approvals">All requests</Link>}>
      {!pending.length && <Empty icon="check" title="All caught up">No leave requests are waiting.</Empty>}
      <ul className="rows">
        {pending.map((r) => (
          <li key={r.id}>
            <Avatar name={r.name} />
            <div><strong>{r.name}</strong><span>{r.type}, {fmtRange(r.start_date, r.end_date)} ({Number(r.days)} d)</span></div>
            <button type="button" className="icon-btn ok" aria-label={`Approve leave for ${r.name}`} onClick={() => act(() => api("POST", `/leave/${r.id}/decide`, { status: "approved" }), `Approved ${r.name}'s leave`)}><Icon name="check" /></button>
            <button type="button" className="icon-btn no" aria-label={`Decline leave for ${r.name}`} onClick={() => act(() => api("POST", `/leave/${r.id}/decide`, { status: "rejected" }), `Declined ${r.name}'s leave`)}><Icon name="x" /></button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function Home() {
  const { user, org } = useSession();
  const navigate = useNavigate();
  const dash = useApi("/dashboard", { poll: 60000 });
  const planner = isPlanner(user);
  const floor = useApi("/presence", { poll: 60000 });
  const hour = Number(new Date().toLocaleTimeString("en-GB", { timeZone: org.timezone, hour: "2-digit", hourCycle: "h23" }));

  return (
    <>
      <PageHead title={`Good ${hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, ${user.name.split(" ")[0]}`} sub={planner ? "Here is how the day looks." : "Your day at a glance."}>
        <Link className="btn" to="/app/leave?new=1"><Icon name="leave" size={16} />Request leave</Link>
        {isAdmin(user) && <Link className="btn primary" to="/app/people?new=1"><Icon name="plus" size={16} />Add person</Link>}
      </PageHead>
      <Load state={dash} rows={8}>
        {(d) => {
          const trend = d.trend.map((t) => ({ key: t.day, short: fmtDay(t.day, { day: "numeric" }), label: fmtDay(t.day), value: planner ? t.people : t.hours }));
          return (
            <div className="grid-dash">
              {!user.has_recovery && <p className="notice span-2"><Icon name="doc" size={16} /><Link to="/app/account">Create a recovery code so you can reset a forgotten password</Link></p>}
              {isAdmin(user) && <Setup setup={d.setup} />}
              <Attention attention={d.attention} />
              <ClockCard />
              <Card className="floor-mini" title="The floor right now" action={<Link to="/app/office">Open</Link>}>
                {floor.data && <OfficeView people={floor.data.people.slice(0, 24)} night={false} companyName={org.name} onSelect={(id) => navigate(id ? `/app/office?person=${id}` : "/app/office")} />}
              </Card>

              {planner && (
                <Card className="span-2 counts">
                  {["in", "break", "leave", "done", "out"].map((s) => (
                    <div key={s}><span><i style={{ background: STATE[s].color }} />{STATE[s].label}</span><b><CountUp value={d.counts[s]} /></b></div>
                  ))}
                </Card>
              )}

              <Card title={planner ? "People who worked, last 12 working days" : "Your hours, last 12 working days"}>
                {trend.some((t) => t.value) ? <Columns data={trend} label={planner ? "People present per day" : "Hours per day"} format={(v) => (planner ? `${v} ${v === 1 ? "person" : "people"}` : `${v} h`)} />
                  : <Empty icon="chart" title="No hours yet">The chart fills in as time is recorded.</Empty>}
              </Card>

              {planner ? <Approvals pending={d.pending} /> : (
                <Card title="Your next shifts" action={<Link to="/app/schedule">Schedule</Link>}>
                  {!d.myShifts.length && <Empty icon="calendar" title="No published shifts">Your manager has not published any yet.</Empty>}
                  <ul className="rows">
                    {d.myShifts.map((s) => <li key={s.id}><Icon name="calendar" /><div><strong>{fmtDay(s.day)}</strong><span>{s.start_time} to {s.end_time}{s.label && `, ${s.label}`}</span></div></li>)}
                  </ul>
                </Card>
              )}

              <Card title="Away in the next two weeks" action={<Link to="/app/leave/calendar">Calendar</Link>}>
                {!d.away.length && <Empty icon="leave" title="Everyone is around" />}
                <ul className="rows">
                  {d.away.map((a) => <li key={a.id}><Avatar name={a.name} /><div><strong>{a.name}</strong><span>{fmtRange(a.start_date, a.end_date)}</span></div></li>)}
                </ul>
              </Card>

              <Card title="Announcements" action={<Link to="/app/announcements">All</Link>}>
                {!d.news.length && <Empty icon="megaphone" title="No announcements yet" />}
                <ul className="news">
                  {d.news.map((n) => <li key={n.id}><strong>{n.pinned && <Icon name="pin" size={14} />}{n.title}</strong><p>{n.body}</p><time>{ago(n.created_at)}</time></li>)}
                </ul>
                {d.toAck.length > 0 && <p className="notice"><Icon name="doc" size={16} /><Link to="/app/documents">{d.toAck.length} document(s) need your acknowledgement</Link></p>}
              </Card>

              <Card title="Approved leave this year">
                <Donut unit="days" data={d.byType.map((t) => ({ label: t.name, value: Number(t.days) }))} />
              </Card>

              {planner && (
                <Card title="Headcount by department" action={<Link to="/app/reports">Reports</Link>}>
                  <Bars data={Object.entries(d.departments).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value)} />
                </Card>
              )}
            </div>
          );
        }}
      </Load>
    </>
  );
}
