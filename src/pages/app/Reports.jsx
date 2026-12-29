import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { downloadCSV, fmtDay, fmtMinutes, isPlanner } from "../../lib/format.js";
import { addDays, dayInZone, daysBetween, weekday } from "../../../shared/time.js";
import { workedMinutes } from "../../../shared/rules.js";
import { Button, Card, CountUp, Empty, Load, PageHead } from "../../ui/kit.jsx";
import { Bars } from "../../ui/charts.jsx";
import { webglAvailable } from "../../three/support.js";

function Skyline({ rows, days, standard }) {
  const { theme } = useSession();
  const host = useRef(null);
  const [tip, setTip] = useState(null);
  const signature = JSON.stringify([rows.map((r) => [r.name, r.hours]), days.map((d) => d.label)]);
  const [ok] = useState(webglAvailable);
  useEffect(() => {
    if (!ok) return;
    let view, cancelled = false;
    Promise.all([import("../../three/skyline.js"), document.fonts.ready]).then(([{ createSkyline }]) => {
      if (!cancelled) view = createSkyline(host.current, { rows, days, standard, dark: theme === "dark", onHover: setTip });
    });
    return () => { cancelled = true; view?.dispose(); };
  }, [signature, standard, theme, ok]);
  if (!ok) return <p className="muted">3D is not available in this browser. The table below has the same figures.</p>;
  return (
    <div className="skyline">
      <div ref={host} className="skyline-canvas" role="img" aria-label="Hours worked per person per day, as bars. The table below lists the totals." />
      {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}><b>{fmtMinutes(Math.round(tip.hours * 60))}</b><span>{tip.row.name}, {fmtDay(tip.day.day)}</span></div>}
    </div>
  );
}

function ReportsFor() {
  const { org } = useSession();
  const today = dayInZone(new Date(), org.timezone);
  const [range, setRange] = useState(14);
  const [dept, setDept] = useState("");
  const from = addDays(today, -range + 1);
  const state = useApi(`/reports?from=${from}&to=${today}`);
  const narrow = matchMedia("(max-width: 700px)").matches;

  return (
    <>
      <PageHead title="Reports" sub="Hours, attendance and leave for the people you can see.">
        <div className="seg" role="group" aria-label="Period">
          {[14, 30, 90].map((n) => <button type="button" key={n} aria-pressed={range === n} onClick={() => setRange(n)}>{n} days</button>)}
        </div>
      </PageHead>
      <Load state={state} rows={8}>
        {({ people, records }) => {
          const departments = [...new Set(people.map((p) => p.department).filter(Boolean))].sort();
          const shown = people.filter((p) => !dept || p.department === dept);
          const days = daysBetween(from, today).filter((d) => org.work_days.includes(weekday(d)));
          const stats = shown.map((p) => {
            const mine = records.filter((r) => r.user_id === p.id);
            const minutes = mine.reduce((t, r) => t + workedMinutes(r), 0);
            const present = new Set(mine.map((r) => r.work_date)).size;
            const overtime = mine.reduce((t, r) => t + Math.max(0, workedMinutes(r) - org.standard_minutes), 0);
            return { ...p, mine, minutes, present, overtime, average: present ? Math.round(minutes / present) : 0 };
          });
          const total = stats.reduce((t, s) => t + s.minutes, 0);
          const rows = stats.filter((s) => s.minutes).slice(0, narrow ? 6 : 14)
            .map((s) => ({ name: s.name, hours: days.slice(narrow ? -7 : -20).map((d) => s.mine.filter((r) => r.work_date === d).reduce((t, r) => t + workedMinutes(r), 0) / 60) }));
          return (
            <>
              <div className="toolbar">
                <select aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)}>
                  <option value="">All departments</option>
                  {departments.map((d) => <option key={d}>{d}</option>)}
                </select>
                <Button icon="download" onClick={() => downloadCSV(`report-${from}-to-${today}.csv`, [["Name", "Department", "Days present", "Hours", "Average minutes a day", "Overtime minutes", "Leave days"],
                  ...stats.map((s) => [s.name, s.department, s.present, (s.minutes / 60).toFixed(2), s.average, s.overtime, s.leave_days])])}>Export CSV</Button>
              </div>
              <Card className="counts">
                <div><span>Hours worked</span><b><CountUp value={total / 60} format={(n) => Math.round(n).toLocaleString("en")} /></b></div>
                <div><span>People</span><b><CountUp value={shown.length} /></b></div>
                <div><span>Average day</span><b>{fmtMinutes(stats.reduce((t, s) => t + s.present, 0) ? total / stats.reduce((t, s) => t + s.present, 0) : 0)}</b></div>
                <div><span>Overtime</span><b>{fmtMinutes(stats.reduce((t, s) => t + s.overtime, 0))}</b></div>
              </Card>
              <Card title="Hours skyline" action={<span className="muted">Hover a bar. Drag to turn.</span>}>
                {rows.length ? <Skyline rows={rows} days={days.slice(narrow ? -7 : -20).map((d) => ({ day: d, label: fmtDay(d, { day: "numeric", month: "short" }) }))} standard={org.standard_minutes / 60} />
                  : <Empty icon="cube" title="No hours in this period" />}
                {stats.filter((s) => s.minutes).length > rows.length && <p className="muted">Showing {rows.length} people. Filter by department to see others.</p>}
              </Card>
              <div className="grid-two">
                <Card title="Hours by department">
                  <Bars format={(v) => `${v} h`} data={(dept ? [dept] : departments).map((d) => ({ label: d, value: Math.round(stats.filter((s) => s.department === d).reduce((t, s) => t + s.minutes, 0) / 60) })).sort((a, b) => b.value - a.value)} />
                </Card>
                <Card title="Overtime, top six">
                  <Bars format={(v) => `${v} h`} data={stats.slice().sort((a, b) => b.overtime - a.overtime).slice(0, 6).map((s) => ({ label: s.name, value: Math.round(s.overtime / 6) / 10 }))} />
                </Card>
              </div>
              <Card title="By person" className="table-wrap">
                <table>
                  <thead><tr><th>Name</th><th>Department</th><th>Days present</th><th>Hours</th><th>Average day</th><th>Overtime</th><th>Leave days</th></tr></thead>
                  <tbody>{stats.map((s) => <tr key={s.id}><td>{s.name}</td><td>{s.department}</td><td className="num">{s.present}</td><td className="num">{fmtMinutes(s.minutes)}</td><td className="num">{fmtMinutes(s.average)}</td><td className="num">{fmtMinutes(s.overtime)}</td><td className="num">{s.leave_days}</td></tr>)}</tbody>
                </table>
              </Card>
            </>
          );
        }}
      </Load>
    </>
  );
}

export default function Reports() {
  const { user } = useSession();
  if (isPlanner(user)) return <ReportsFor />;
  return <Card><Empty icon="chart" title="Reports are for managers and admins"><Link to="/app/time">See your own hours</Link></Empty></Card>;
}
