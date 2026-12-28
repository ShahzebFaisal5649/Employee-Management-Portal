import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { fmtTime, STATE } from "../../lib/format.js";
import { Avatar, Load, PageHead, StateDot } from "../../ui/kit.jsx";
import Icon from "../../ui/Icon.jsx";
import OfficeView from "../../three/OfficeView.jsx";

const VIEWS = [["overview", "Overview"], ["plan", "Floor plan"], ["desks", "Desks"], ["meeting", "Meeting room"], ["lounge", "Lounge"]];

export default function Office() {
  const { org, theme } = useSession();
  const floor = useApi("/presence", { poll: 30000 });
  const [params] = useSearchParams();
  const [selected, setSelected] = useState(Number(params.get("person")) || null);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [view, setView] = useState("overview");
  const [night, setNight] = useState(theme === "dark");
  const office = useRef(null);
  useEffect(() => setNight(theme === "dark"), [theme]);

  return (
    <>
      <PageHead title="Office floor" sub="Who is where, updated as people clock in, take breaks and leave. Click a desk for details." />
      <Load state={floor} rows={8}>
        {({ people }) => {
          const person = people.find((p) => p.id === selected);
          const listed = people.filter((p) => (filter === "all" || p.state === filter) && p.name.toLowerCase().includes(q.toLowerCase()));
          return (
            <div className="office-page">
              <section className="office-stage card">
                <OfficeView ref={office} people={people} night={night} companyName={org.name} selected={selected} onSelect={setSelected} />
                <div className="office-tools" role="group" aria-label="Camera views">
                  {VIEWS.map(([key, label]) => (
                    <button key={key} type="button" aria-pressed={view === key && !selected} onClick={() => { setSelected(null); setView(key); office.current?.current?.setView(key); }}>{label}</button>
                  ))}
                </div>
                <div className="office-zoom">
                  <button type="button" className="icon-btn" aria-label="Zoom in" onClick={() => office.current?.current?.zoom(0.82)}><Icon name="plus" /></button>
                  <button type="button" className="icon-btn" aria-label="Zoom out" onClick={() => office.current?.current?.zoom(1.22)}><Icon name="x" style={{ display: "none" }} /><span aria-hidden="true">&minus;</span></button>
                  <button type="button" className="icon-btn" aria-label={night ? "Daylight" : "Evening light"} onClick={() => setNight(!night)}><Icon name={night ? "sun" : "moon"} /></button>
                </div>
                {person && (
                  <div className="office-card">
                    <Avatar name={person.name} size={44} state={person.state} />
                    <div>
                      <strong>{person.name}</strong>
                      <span>{[person.title, person.department].filter(Boolean).join(", ")}</span>
                      <span><StateDot state={person.state} />{person.clock_in && `, in at ${fmtTime(person.clock_in, org.timezone)}`}</span>
                      <Link to={`/app/people/${person.id}`}>Open profile</Link>
                    </div>
                    <button type="button" className="icon-btn" aria-label="Close" onClick={() => setSelected(null)}><Icon name="x" /></button>
                  </div>
                )}
              </section>
              <aside className="card office-list">
                <input type="search" placeholder="Find someone" aria-label="Find someone" value={q} onChange={(e) => setQ(e.target.value)} />
                <div className="chips" role="group" aria-label="Filter by status">
                  <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All <b>{people.length}</b></button>
                  {Object.entries(STATE).map(([key, s]) => (
                    <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}><i style={{ background: s.color }} />{s.label} <b>{people.filter((p) => p.state === key).length}</b></button>
                  ))}
                </div>
                <ul className="rows">
                  {listed.map((p) => (
                    <li key={p.id}>
                      <button type="button" aria-pressed={p.id === selected} onClick={() => setSelected(p.id === selected ? null : p.id)}>
                        <Avatar name={p.name} state={p.state} />
                        <div><strong>{p.name}</strong><span>{p.department}</span></div>
                      </button>
                    </li>
                  ))}
                  {!listed.length && <li className="muted">No one matches.</li>}
                </ul>
              </aside>
            </div>
          );
        }}
      </Load>
    </>
  );
}
