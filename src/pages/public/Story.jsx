import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import OfficeView from "../../three/OfficeView.jsx";
import Icon from "../../ui/Icon.jsx";
import { FLOOR } from "./illustration.js";
import { STATE } from "../../lib/format.js";

const CHAPTERS = [
  { time: "07:45" },
  { time: "09:05", title: "People arrive", text: "One tap clocks someone in. Their desk lights up on the floor and the day's timesheet starts counting." },
  { time: "12:30", title: "Lunch, then back", text: "Breaks are recorded as they happen. Anyone on one is shown in the lounge, so you know not to wait at their desk." },
  { time: "14:10", title: "Time off is already on the plan", text: "Approved leave marks the desk as away, comes out of the balance and blocks that day in the schedule." },
  { time: "17:30", title: "Month end, without the spreadsheet", text: "Hours, overtime and unpaid leave flow into a draft payroll. Review it, adjust it, then lock it." },
];

// Which state each person is in during a chapter.
function statesAt(chapter, local) {
  return FLOOR.map((p, i) => {
    let state;
    if (chapter === 0) state = i % 5 === 0 ? "in" : "out";
    else if (chapter === 1) state = ((i * 7) % FLOOR.length) / FLOOR.length < local * 1.3 ? "in" : "out";
    else if (chapter === 2) state = i % 3 === 1 && local > 0.15 ? "break" : "in";
    else if (chapter === 3) state = i % 6 === 2 ? "leave" : i % 11 === 4 ? "break" : "in";
    else state = i % 6 === 2 ? "leave" : ((i * 5) % FLOOR.length) / FLOOR.length < local * 1.4 ? "done" : "in";
    return { ...p, state };
  });
}

export default function Story() {
  const track = useRef(null);
  const view = useRef(null);
  const [pos, setPos] = useState({ chapter: 0, local: 0 });
  const [ready, setReady] = useState(0);

  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      const r = track.current.getBoundingClientRect();
      const p = Math.min(0.999, Math.max(0, -r.top / (r.height - innerHeight))) * CHAPTERS.length;
      setPos({ chapter: Math.floor(p), local: Math.round((p % 1) * 20) / 20 });
    };
    const onScroll = () => { frame ||= requestAnimationFrame(read); };
    read();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    return () => { removeEventListener("scroll", onScroll); removeEventListener("resize", onScroll); cancelAnimationFrame(frame); };
  }, []);

  const people = useMemo(() => statesAt(pos.chapter, pos.local), [pos.chapter, pos.local]);

  useEffect(() => {
    const office = view.current?.current;
    if (!office) return;
    const { span, roomMid, lz, left, deskW } = office.frame;
    const narrow = innerWidth < 900;
    const t = pos.local;
    const shots = [
      { target: [left + deskW * 0.45, 0.8, 1], az: 0.62 - t * 0.2, el: 0.4 + t * 0.1, dist: span * (1.14 + t * 0.14) },
      { target: [left + deskW / 2, 0.5, 0], az: 0.3 - t * 0.6, el: 0.62, dist: span * 1.25 },
      { target: [roomMid - 2.5, 0.6, lz - 1], az: -0.35 - t * 0.35, el: 0.52, dist: span * 0.82 },
      { target: [left + deskW / 2, 0.4, -0.5], az: 0.5 - t * 0.25, el: 0.78, dist: span * 1.18 },
      { target: [0, 0, 0.5], az: 0.25 - t * 0.25, el: 0.9 + t * 0.55, dist: span * 1.5 },
    ];
    office.goto({ ...shots[pos.chapter], shift: narrow ? [0, pos.chapter === 0 ? 0.2 : -0.12] : [pos.chapter === 0 ? 0.37 : 0.14, 0] });
  }, [pos, ready]);

  const count = (s) => people.filter((p) => p.state === s).length;

  return (
    <div className="story" ref={track}>
      <div className="story-stage">
        <OfficeView ref={view} className="story-view" people={people} night={false} companyName="Floorline" interactive={false} story onReady={() => setReady((n) => n + 1)} />

        <div className={`story-hero ${pos.chapter === 0 ? "on" : ""}`} inert={pos.chapter !== 0}>
          <h1>See your whole team <em>at a glance.</em></h1>
          <p>Attendance, leave, shifts, expenses, equipment and payroll in one workspace, drawn on a living floor plan of your office.</p>
          <div className="hero-actions">
            <Link className="btn primary lg" to="/signup">Create your workspace <Icon name="arrow" size={16} /></Link>
            <Link className="btn ghost lg" to="/signin">Sign in</Link>
          </div>
          <small>Scroll to walk through a working day</small>
        </div>

        {CHAPTERS.slice(1).map((c, i) => (
          <article key={c.title} className={`story-card ${pos.chapter === i + 1 ? "on" : ""}`}>
            <span className="num">{c.time}</span>
            <h2>{c.title}</h2>
            <p>{c.text}</p>
          </article>
        ))}

        <div className="story-hud" aria-hidden="true">
          <b className="num">{CHAPTERS[pos.chapter].time}</b>
          {["in", "break", "leave"].map((s) => (
            <span key={s}><i style={{ background: STATE[s].color }} />{STATE[s].label} <b className="num">{count(s)}</b></span>
          ))}
          <div className="story-progress"><i style={{ width: `${((pos.chapter + pos.local) / CHAPTERS.length) * 100}%` }} /></div>
          <em>Illustration of the floor view</em>
        </div>
      </div>
    </div>
  );
}
