import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { api } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { isAdmin, isPlanner } from "../../lib/format.js";
import Icon from "../../ui/Icon.jsx";
import { navItems } from "./Shell.jsx";

export default function Palette({ onClose }) {
  const { user, toggleTheme } = useSession();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [found, setFound] = useState(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (q.trim().length < 2) return setFound(null);
    let live = true;
    const id = setTimeout(() => api("GET", `/search?q=${encodeURIComponent(q.trim())}`).then((r) => live && setFound(r), () => {}), 180);
    return () => { live = false; clearTimeout(id); };
  }, [q]);

  const items = useMemo(() => {
    const go = (to) => () => navigate(to);
    const actions = [
      ["Clock in or out", "clock", go("/app")],
      ["Request leave", "leave", go("/app/leave?new=1")],
      ["New expense claim", "receipt", go("/app/expenses?new=1&tab=mine")],
      ["Request a time correction", "edit", go("/app/time")],
      ...(isAdmin(user) ? [["Add a person", "plus", go("/app/people?new=1")], ["Run payroll", "pay", go("/app/payroll")]] : []),
      ...(isPlanner(user) ? [["Review leave requests", "check", go("/app/leave/approvals")]] : []),
      ["Change theme", "moon", toggleTheme],
      ["Account and password", "shield", go("/app/account")],
    ].map(([label, icon, run]) => ({ group: "Actions", label, icon, run }));
    const pages = navItems(user).flatMap(([, list]) => list).map(([to, label, icon]) => ({ group: "Pages", label, icon, run: go(to) }));
    const match = (i) => i.label.toLowerCase().includes(q.trim().toLowerCase());
    return [
      ...(found?.people || []).map((p) => ({ group: "People", label: p.name, hint: p.title, icon: "people", run: go(`/app/people/${p.id}`) })),
      ...(found?.documents || []).map((d) => ({ group: "Documents", label: d.title, icon: "doc", run: go("/app/documents") })),
      ...(found?.announcements || []).map((a) => ({ group: "Announcements", label: a.title, icon: "megaphone", run: go("/app/announcements") })),
      ...actions.filter(match),
      ...pages.filter(match),
    ];
  }, [q, found, user, navigate, toggleTheme]);

  useEffect(() => { setActive(0); }, [q, found]);
  useEffect(() => { document.getElementById(`pal-${active}`)?.scrollIntoView({ block: "nearest" }); }, [active]);

  const run = (item) => { onClose(); item?.run(); };
  const onKey = (e) => {
    if (e.key === "Escape") onClose();
    else if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); run(items[active]); }
    else if (e.key === "Tab") e.preventDefault();
  };

  return createPortal(
    <div className="overlay top" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Search">
        <div className="palette-input">
          <Icon name="search" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Type a name, page or action"
            role="combobox" aria-expanded="true" aria-controls="pal-list" aria-activedescendant={`pal-${active}`} />
        </div>
        <ul id="pal-list" role="listbox">
          {!items.length && <li className="palette-none">Nothing matches "{q}".</li>}
          {items.map((item, i) => (
            <li key={`${item.group}-${item.label}-${i}`}>
              {item.group !== items[i - 1]?.group && <h3>{item.group}</h3>}
              <button type="button" id={`pal-${i}`} role="option" aria-selected={i === active} onMouseMove={() => setActive(i)} onClick={() => run(item)}>
                <Icon name={item.icon} size={16} />{item.label}{item.hint && <small>{item.hint}</small>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
