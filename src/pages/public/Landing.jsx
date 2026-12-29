import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Story from "./Story.jsx";
import Icon, { Logo } from "../../ui/Icon.jsx";
import { useSession } from "../../lib/session.jsx";
import Lockers from "../../three/Lockers.jsx";

export function useReveal() {
  useEffect(() => {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    }, { threshold: 0.18 });
    document.querySelectorAll("[data-reveal]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

const ClockPanel = () => (
  <div className="panel p-clock">
    <span>Today</span>
    <b className="num">06:42:18</b>
    <div className="p-bar"><i style={{ width: "46%" }} /><i className="brk" style={{ width: "8%" }} /><i style={{ width: "30%" }} /></div>
    <div className="p-row"><span>In 09:02</span><span>Break 34 min</span></div>
    <div className="p-buttons"><span className="p-btn">Start break</span><span className="p-btn solid">Clock out</span></div>
  </div>
);
const LeavePanel = () => (
  <div className="panel p-leave">
    {[["Annual leave", 14, 20], ["Sick leave", 8, 10]].map(([n, left, all]) => (
      <div key={n}><div className="p-row"><span>{n}</span><b>{left} of {all} left</b></div><div className="p-meter"><i style={{ width: `${(left / all) * 100}%` }} /></div></div>
    ))}
    <div className="p-request"><div><b>Mon 8 to Wed 10</b><span>3 working days, waiting for approval</span></div><span className="p-btn solid">Approve</span></div>
  </div>
);
const WeekPanel = () => (
  <div className="panel p-week">
    <span />{["Mon", "Tue", "Wed", "Thu", "Fri"].map((d) => <b key={d}>{d}</b>)}
    {[["AB", [1, 1, 1, 1, 2]], ["KI", [2, 2, 0, 1, 1]], ["MH", [1, 1, 1, 0, 0]]].map(([n, days]) => [
      <b key={n}>{n}</b>,
      ...days.map((d, i) => <span key={n + i} className={d ? (d === 2 ? "late" : "day") : "off"}>{d ? (d === 2 ? "12-20" : "09-17") : "Leave"}</span>),
    ])}
  </div>
);
const PayPanel = () => (
  <div className="panel p-pay">
    <div className="p-row"><b>Payslip, March</b><span>Draft</span></div>
    {[["Basic pay", "3,200.00"], ["Overtime, 4h 30m", "103.12"], ["Unpaid leave, 1 day", "-145.45"]].map(([a, b]) => (
      <div className="p-row line" key={a}><span>{a}</span><span className="num">{b}</span></div>
    ))}
    <div className="p-row total"><b>Net pay</b><b className="num">3,157.67</b></div>
  </div>
);

const ExpensePanel = () => (
  <div className="panel p-pay">
    <div className="p-row"><b>Train to the client</b><span>Travel</span></div>
    <div className="p-row line"><span>Receipt attached</span><span className="num">42.80</span></div>
    <div className="p-row line"><span>Approved by manager</span><span>Yes</span></div>
    <div className="p-row total"><b>On the next payslip</b><b className="num">+ 42.80</b></div>
  </div>
);
const CoverPanel = () => (
  <div className="panel p-leave">
    <div className="p-row"><b>Fri, 09:00 to 17:30</b><span>Needs cover</span></div>
    <div className="p-row line"><span>Offered to the team</span><span>Done</span></div>
    <div className="p-row line"><span>Taken by a colleague</span><span>Done</span></div>
    <div className="p-request"><div><b>Manager sign-off</b><span>The rota updates on approval</span></div><span className="p-btn solid">Approve</span></div>
  </div>
);

const FEATURES = [
  ["Time", "Clock in, breaks and timesheets", "Live timers for staff, a weekly grid for managers, corrections with a trail of who changed what, and CSV export.", ClockPanel],
  ["Leave", "Balances that are never out of date", "Working days only, holidays skipped, half days, overlap checks, a team calendar and an approvals inbox.", LeavePanel],
  ["Schedule", "Plan the week, then publish it", "Draft shifts stay private until you publish. Copy last week in one click; approved leave is respected.", WeekPanel],
  ["Expenses", "Claims that pay themselves", "Staff attach the receipt, their manager approves, and the amount lands on the next payslip automatically.", ExpensePanel],
  ["Cover", "Swap a shift without the group chat", "Offer a published shift, a colleague takes it, a manager signs it off and the rota updates.", CoverPanel],
  ["Payroll", "From hours to payslips", "Pro-rata pay, overtime and unpaid leave calculated for you, manual adjustments, PDF payslips and a locked record.", PayPanel],
];

const KIT = [
  ["EQ-101", "Laptop", "assigned"], ["EQ-102", "Monitor", "available"], ["EQ-103", "Headset", "assigned"],
  ["EQ-104", "Access card", "assigned"], ["EQ-105", "Key", "available"], ["EQ-106", "Phone", "repair"],
].map(([tag, kind, status], i) => ({ id: i + 1, tag, kind, status }));

function KitStory() {
  const [open, setOpen] = useState(1);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (touched || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => !document.hidden && setOpen((n) => (n % KIT.length) + 1), 2800);
    return () => clearInterval(id);
  }, [touched]);
  return (
    <section className="land-section" id="kit">
      <h2 className="land-title" data-reveal>Every laptop and key <em>has a name on it.</em></h2>
      <div className="kit-story" data-reveal>
        <div>
          <ul>
            {["Hand out items and see who holds each one", "The holder confirms they received it", "Faults are reported straight from the locker", "Onboarding and offboarding checklists keep the handover on time"].map((t) => <li key={t}><Icon name="check" />{t}</li>)}
          </ul>
          <small>Illustration. Click a door to open it.</small>
        </div>
        <Lockers items={KIT} selected={open} onSelect={(id) => { setTouched(true); setOpen(id); }} />
      </div>
    </section>
  );
}

const ROLES = {
  Admins: ["Set up the company, departments, holidays and leave types", "Add people and hand each one a private sign-in link", "Run payroll, publish announcements and documents", "Read the activity log of every important change"],
  Managers: ["See their own team on the floor and in reports", "Approve or decline leave requests", "Build and publish the weekly schedule", "Correct a missed clock in or out"],
  Employees: ["Clock in, take breaks and clock out from any device", "Request leave and watch the balance", "Check published shifts and download payslips", "Read and acknowledge company documents"],
};

export default function Landing() {
  const { user } = useSession();
  const [role, setRole] = useState("Admins");
  const [solid, setSolid] = useState(false);
  useReveal();
  useEffect(() => {
    const on = () => setSolid(scrollY > 40);
    on();
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, []);

  return (
    <div className="landing">
      <a href="#features" className="skip">Skip to features</a>
      <header className={`land-nav ${solid ? "solid" : ""}`}>
        <Link to="/" className="brand"><Logo /> Floorline</Link>
        <nav aria-label="Page">
          <a href="#features">Features</a>
          <a href="#kit">Equipment</a>
          <a href="#roles">For your team</a>
          <a href="#security">Security</a>
        </nav>
        <div>
          {user ? <Link className="btn primary" to="/app">Open workspace</Link> : <>
            <Link className="btn ghost hide-sm" to="/signin">Sign in</Link>
            <Link className="btn primary" to="/signup">Get started</Link>
          </>}
        </div>
      </header>

      <Story />
      <hr className="hazard" />

      <main>
        <section className="land-section" id="features">
          <h2 className="land-title" data-reveal>Everything the working day <em>leaves behind,</em> in one place.</h2>
          {FEATURES.map(([tag, title, text, Panel], i) => (
            <div className="feature" key={tag} data-reveal>
              <div className="feature-text">
                <span className="num">0{i + 1} / {tag}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
              <div className="feature-art" aria-hidden="true"><Panel /></div>
            </div>
          ))}
        </section>

        <KitStory />

        <section className="land-section roles" id="roles">
          <h2 className="land-title" data-reveal>Each person sees <em>their own</em> part.</h2>
          <div data-reveal>
            <div className="role-tabs" role="tablist" aria-label="Roles">
              {Object.keys(ROLES).map((r) => <button key={r} role="tab" aria-selected={role === r} onClick={() => setRole(r)}>{r}</button>)}
            </div>
            <ul key={role} className="role-list">
              {ROLES[role].map((line, i) => <li key={line} style={{ animationDelay: `${i * 70}ms` }}><Icon name="check" />{line}</li>)}
            </ul>
          </div>
        </section>

        <section className="land-section" id="security">
          <h2 className="land-title" data-reveal>Staff records deserve <em>care.</em></h2>
          <dl className="facts" data-reveal>
            <div><dt>Passwords</dt><dd>Salted and hashed with scrypt on the server. Nobody, including your admins, can read them.</dd></div>
            <div><dt>Sessions</dt><dd>Held in an HttpOnly cookie, stored hashed, and ended the moment an account is deactivated.</dd></div>
            <div><dt>Access</dt><dd>Every request checks the person's role. Salaries are visible only to admins and their owner.</dd></div>
            <div><dt>Separation</dt><dd>Each company is its own workspace. Records are never readable across workspaces.</dd></div>
          </dl>
        </section>

        <section className="land-section start">
          <ol data-reveal>
            <li><b>1</b><h3>Create a workspace</h3><p>Name your company and yourself. Leave types are ready to edit.</p></li>
            <li><b>2</b><h3>Add your people</h3><p>Each gets a private link to choose a password. You send it however you like.</p></li>
            <li><b>3</b><h3>Clock in</h3><p>The floor fills as the team arrives.</p></li>
          </ol>
          <div className="closing" data-reveal>
            <h2>Your office, <em>on one screen.</em></h2>
            <Link className="btn primary lg" to="/signup">Create your workspace <Icon name="arrow" size={16} /></Link>
          </div>
        </section>
      </main>
      <footer className="land-foot"><span className="brand"><Logo size={20} /> Floorline</span><span>Attendance, leave, shifts, expenses, equipment and payroll</span><Link to="/signin">Sign in</Link></footer>
    </div>
  );
}
