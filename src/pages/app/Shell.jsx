import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api, useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { ago, isAdmin, isPlanner, ROLE } from "../../lib/format.js";
import Icon, { Logo } from "../../ui/Icon.jsx";
import { Avatar, Empty } from "../../ui/kit.jsx";
import Palette from "./Palette.jsx";

const Home = lazy(() => import("./Home.jsx"));
const Office = lazy(() => import("./Office.jsx"));
const People = lazy(() => import("./People.jsx"));
const Person = lazy(() => import("./Person.jsx"));
const Time = lazy(() => import("./Time.jsx"));
const Leave = lazy(() => import("./Leave.jsx"));
const Schedule = lazy(() => import("./Schedule.jsx"));
const Payroll = lazy(() => import("./Payroll.jsx"));
const Documents = lazy(() => import("./Documents.jsx"));
const Announcements = lazy(() => import("./Announcements.jsx"));
const Reports = lazy(() => import("./Reports.jsx"));
const Notifications = lazy(() => import("./Notifications.jsx"));
const Settings = lazy(() => import("./Settings.jsx"));
const Account = lazy(() => import("./Account.jsx"));
const Expenses = lazy(() => import("./Expenses.jsx"));
const Checklists = lazy(() => import("./Checklists.jsx"));
const Equipment = lazy(() => import("./Equipment.jsx"));

export const navItems = (user) => [
  ["Workspace", [
    ["/app", "Home", "home"],
    ["/app/office", "Office floor", "office"],
    ["/app/people", "People", "people"],
    ["/app/checklists", "Checklists", "tasks"],
    ["/app/announcements", "Announcements", "megaphone"],
  ]],
  ["Time", [
    ["/app/time", "Timesheets", "clock"],
    ["/app/leave", "Leave", "leave"],
    ["/app/schedule", "Schedule", "calendar"],
  ]],
  ["Records", [
    ["/app/payroll", isAdmin(user) ? "Payroll" : "Payslips", "pay"],
    ["/app/expenses", "Expenses", "receipt"],
    ["/app/equipment", "Equipment", "locker"],
    ["/app/documents", "Documents", "doc"],
    ...(isPlanner(user) ? [["/app/reports", "Reports", "chart"]] : []),
    ["/app/settings", "Settings", "settings"],
  ]],
];

function Bell() {
  const { data } = useApi("/notifications", { poll: 45000 });
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const navigate = useNavigate();
  const list = data?.notifications || [];
  const unread = list.filter((n) => !n.read_at).length;
  useEffect(() => {
    if (!open) return;
    const close = (e) => (e.type === "keydown" ? e.key === "Escape" : !box.current.contains(e.target)) && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  const go = async (n) => {
    setOpen(false);
    if (!n.read_at) await api("POST", "/notifications/read", { id: n.id }).catch(() => {});
    if (n.link) navigate(n.link);
  };
  return (
    <div className="bell" ref={box}>
      <button type="button" className="icon-btn" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
        <Icon name="bell" />{unread > 0 && <b>{unread > 9 ? "9+" : unread}</b>}
      </button>
      {open && (
        <div className="popover">
          <div className="card-head">
            <h2>Notifications</h2>
            {unread > 0 && <button type="button" className="link" onClick={() => api("POST", "/notifications/read", {}).catch(() => {})}>Mark all read</button>}
          </div>
          {!list.length && <Empty icon="bell" title="Nothing yet">Leave decisions and announcements appear here.</Empty>}
          <ul>
            {list.slice(0, 6).map((n) => (
              <li key={n.id} className={n.read_at ? "" : "unread"}>
                <button type="button" onClick={() => go(n)}><strong>{n.title}</strong><span>{n.body}</span><time>{ago(n.created_at)}</time></button>
              </li>
            ))}
          </ul>
          <Link className="popover-foot" to="/app/notifications" onClick={() => setOpen(false)}>See all</Link>
        </div>
      )}
    </div>
  );
}

export default function Shell() {
  const { user, org, theme, toggleTheme, signOut } = useSession();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState(false);

  useEffect(() => { setDrawer(false); }, [pathname]);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearch((s) => !s); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    const title = navItems(user).flatMap(([, items]) => items).filter(([to]) => (to === "/app" ? pathname === to : pathname.startsWith(to))).at(-1)?.[1];
    document.title = `${title || "Workspace"} - Floorline`;
    return () => { document.title = "Floorline - attendance, leave, scheduling and payroll"; };
  }, [pathname, user]);

  return (
    <div className="shell">
      <a href="#content" className="skip">Skip to content</a>
      <aside className={`sidebar ${drawer ? "open" : ""}`}>
        <Link to="/app" className="brand"><Logo /> <span>Floorline<small>{org.name}</small></span></Link>
        <nav aria-label="Main">
          {navItems(user).map(([group, items]) => (
            <div key={group}>
              <h2>{group}</h2>
              {items.map(([to, text, icon]) => (
                <NavLink key={to} to={to} end={to === "/app"}><Icon name={icon} />{text}</NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="me">
          <Link to="/app/account"><Avatar name={user.name} /><span>{user.name}<small>{ROLE[user.role]}</small></span></Link>
          <button type="button" className="icon-btn" aria-label="Sign out" title="Sign out" onClick={async () => { await signOut(); navigate("/signin"); }}><Icon name="out" /></button>
        </div>
      </aside>
      {drawer && <button type="button" className="scrim" aria-label="Close menu" onClick={() => setDrawer(false)} />}
      <div className="main">
        <header className="topbar">
          <button type="button" className="icon-btn menu" aria-label="Open menu" aria-expanded={drawer} onClick={() => setDrawer(true)}><Icon name="menu" /></button>
          <button type="button" className="search-btn" onClick={() => setSearch(true)}>
            <Icon name="search" size={16} /><span>Search people, pages and actions</span><kbd>Ctrl K</kbd>
          </button>
          <button type="button" className="icon-btn" onClick={toggleTheme} aria-label={theme === "dark" ? "Use light theme" : "Use dark theme"}><Icon name={theme === "dark" ? "sun" : "moon"} /></button>
          <Bell />
        </header>
        <main id="content" className="content" key={pathname.split("/").slice(0, 3).join("/")}>
          <Suspense fallback={<div className="card skeleton"><span /><span /><span /></div>}>
            <Routes>
              <Route index element={<Home />} />
              <Route path="office" element={<Office />} />
              <Route path="people" element={<People />} />
              <Route path="people/:id" element={<Person />} />
              <Route path="time" element={<Time />} />
              <Route path="leave/:tab?" element={<Leave />} />
              <Route path="schedule" element={<Schedule />} />
              <Route path="payroll/:id?" element={<Payroll />} />
              <Route path="documents" element={<Documents />} />
              <Route path="announcements" element={<Announcements />} />
              <Route path="reports" element={<Reports />} />
              <Route path="notifications" element={<Notifications />} />
              <Route path="settings/:tab?" element={<Settings />} />
              <Route path="account" element={<Account />} />
              <Route path="expenses" element={<Expenses />} />
              <Route path="checklists" element={<Checklists />} />
              <Route path="equipment" element={<Equipment />} />
              <Route path="*" element={<Empty icon="search" title="Page not found"><Link to="/app">Go to Home</Link></Empty>} />
            </Routes>
          </Suspense>
        </main>
      </div>
      {search && <Palette onClose={() => setSearch(false)} />}
    </div>
  );
}
