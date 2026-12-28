import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { downloadCSV, isAdmin, ROLE } from "../../lib/format.js";
import { Avatar, Badge, Button, Empty, Load, PageHead, StateDot } from "../../ui/kit.jsx";
import Icon from "../../ui/Icon.jsx";
import PersonForm, { InviteLink } from "./PersonForm.jsx";

export default function People() {
  const { user } = useSession();
  const state = useApi("/people", { poll: 60000 });
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [layout, setLayout] = useState("grid");
  const [invite, setInvite] = useState(null);
  const adding = params.has("new") && isAdmin(user);

  const status = (p) => (p.status === "invited" ? <Badge tone="warn">Invite pending</Badge> : p.status === "deactivated" ? <Badge tone="bad">Deactivated</Badge> : <StateDot state={p.today} />);

  return (
    <Load state={state} rows={8}>
      {({ people }) => {
        const departments = [...new Set(people.map((p) => p.department).filter(Boolean))].sort();
        const term = q.trim().toLowerCase();
        const list = people.filter((p) => (!dept || p.department === dept) && `${p.name} ${p.title} ${p.email}`.toLowerCase().includes(term));
        return (
          <>
            <PageHead title="People" sub={`${people.length} ${people.length === 1 ? "person" : "people"} in your workspace`}>
              {isAdmin(user) && <Button icon="download" onClick={() => downloadCSV("people.csv", [["Name", "Email", "Role", "Title", "Department", "Manager", "Start date", "Status"],
                ...list.map((p) => [p.name, p.email, ROLE[p.role], p.title, p.department, p.manager, p.start_date, p.status])])}>Export CSV</Button>}
              {isAdmin(user) && <Button variant="primary" icon="plus" onClick={() => setParams({ new: "1" })}>Add person</Button>}
            </PageHead>
            <div className="toolbar">
              <label className="search-field"><Icon name="search" size={16} /><input type="search" placeholder="Search by name, title or email" aria-label="Search people" value={q} onChange={(e) => setQ(e.target.value)} /></label>
              <select aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)}>
                <option value="">All departments</option>
                {departments.map((d) => <option key={d}>{d}</option>)}
              </select>
              <div className="seg" role="group" aria-label="Layout">
                <button type="button" aria-pressed={layout === "grid"} aria-label="Cards" onClick={() => setLayout("grid")}><Icon name="grid" size={16} /></button>
                <button type="button" aria-pressed={layout === "list"} aria-label="List" onClick={() => setLayout("list")}><Icon name="list" size={16} /></button>
              </div>
            </div>
            {!list.length && <div className="card"><Empty icon="people" title="No one matches">Try a different search or department.</Empty></div>}
            {layout === "grid" ? (
              <ul className="people-grid">
                {list.map((p, i) => (
                  <li key={p.id} style={{ animationDelay: `${Math.min(i, 16) * 30}ms` }}>
                    <Link to={`/app/people/${p.id}`} className="person-card">
                      <Avatar name={p.name} size={52} />
                      <strong>{p.name}</strong>
                      <span>{p.title || ROLE[p.role]}</span>
                      <small>{p.department || "No department"}</small>
                      {status(p)}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="card table-wrap">
                <table>
                  <thead><tr><th>Name</th><th>Title</th><th>Department</th><th>Manager</th><th>Role</th><th>Today</th></tr></thead>
                  <tbody>
                    {list.map((p) => (
                      <tr key={p.id}>
                        <td><Link to={`/app/people/${p.id}`} className="who"><Avatar name={p.name} size={28} />{p.name}</Link></td>
                        <td>{p.title}</td><td>{p.department}</td><td>{p.manager}</td><td>{ROLE[p.role]}</td><td>{status(p)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {adding && <PersonForm onClose={() => setParams({})} onInvite={(path, name) => setInvite({ path, name })} />}
            {invite && <InviteLink {...invite} onClose={() => setInvite(null)} />}
          </>
        );
      }}
    </Load>
  );
}
