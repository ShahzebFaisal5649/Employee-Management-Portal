import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { fmtDate, fmtDay, fmtMinutes, fmtMoney, fmtTime, isAdmin, ROLE } from "../../lib/format.js";
import { addDays, dayInZone } from "../../../shared/time.js";
import { workedMinutes, breakTotal } from "../../../shared/rules.js";
import { Avatar, Badge, Button, Card, ConfirmButton, Empty, Load, StateDot, Tabs, useAct } from "../../ui/kit.jsx";
import Icon from "../../ui/Icon.jsx";
import PersonForm, { InviteLink } from "./PersonForm.jsx";
import { Balances, RequestTable } from "./Leave.jsx";
import { DocumentList } from "./Documents.jsx";

function TimeTab({ id }) {
  const { org } = useSession();
  const today = dayInZone(new Date(), org.timezone);
  const state = useApi(`/timesheet?from=${addDays(today, -30)}&to=${today}&user=${id}`);
  return (
    <Load state={state}>
      {({ records }) => (
        <Card title="Last 30 days" action={<Link to="/app/time">Timesheets</Link>}>
          {!records.length && <Empty icon="clock" title="No time recorded" />}
          {records.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Date</th><th>In</th><th>Out</th><th>Breaks</th><th>Worked</th></tr></thead>
                <tbody>
                  {records.map((r) => (
                    <tr key={r.id}>
                      <td>{fmtDay(r.work_date)}</td><td className="num">{fmtTime(r.clock_in, org.timezone)}</td>
                      <td className="num">{r.clock_out ? fmtTime(r.clock_out, org.timezone) : <Badge tone="good">Open</Badge>}</td>
                      <td className="num">{breakTotal(r)} min</td><td className="num">{fmtMinutes(workedMinutes(r))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </Load>
  );
}

function LeaveTab({ id }) {
  const state = useApi(`/leave?user=${id}`);
  return (
    <Load state={state}>
      {(d) => <><Balances balances={d.balances} /><Card title="Requests"><RequestTable requests={d.requests} /></Card></>}
    </Load>
  );
}

export default function Person() {
  const { id } = useParams();
  const { user, org } = useSession();
  const navigate = useNavigate();
  const act = useAct();
  const state = useApi(`/people/${id}`);
  const [tab, setTab] = useState("overview");
  const [editing, setEditing] = useState(false);
  const [invite, setInvite] = useState(null);

  return (
    <Load state={state}>
      {({ person: p }) => {
        const admin = isAdmin(user);
        const self = p.id === user.id;
        const close = admin || self || p.manager_id === user.id;
        const facts = [
          ["Email", <a key="m" href={`mailto:${p.email}`}>{p.email}</a>], ["Phone", p.phone], ["Location", p.location], ["Department", p.department],
          ["Manager", p.manager && <Link key="g" to={`/app/people/${p.manager_id}`}>{p.manager}</Link>], ["Role", ROLE[p.role]],
          ["Start date", p.start_date && fmtDate(p.start_date)], ["Annual salary", p.salary ? fmtMoney(p.salary, org.currency) : null],
        ].filter(([, v]) => v);
        return (
          <>
            <Link to="/app/people" className="back"><Icon name="left" size={16} />People</Link>
            <header className="profile">
              <Avatar name={p.name} size={72} />
              <div>
                <h1>{p.name}</h1>
                <p>{p.title || ROLE[p.role]}{p.department && `, ${p.department}`}</p>
                {p.status === "active" ? <StateDot state={p.today} /> : <Badge tone={p.status === "invited" ? "warn" : "bad"}>{p.status === "invited" ? "Invite pending" : "Deactivated"}</Badge>}
                {p.is_example && <Badge>Example data</Badge>}
              </div>
              {(admin || self) && (
                <div className="actions">
                  {self && <Link className="btn" to="/app/account">My account</Link>}
                  {admin && <Button icon="edit" onClick={() => setEditing(true)}>Edit</Button>}
                  {admin && !self && !p.is_example && p.status !== "deactivated" && <Button icon="copy" onClick={() => act(async () => setInvite((await api("POST", `/people/${p.id}/invite`)).invite))}>Create sign-in link</Button>}
                </div>
              )}
            </header>
            <Tabs label="Profile sections" value={tab} onChange={setTab} items={[["overview", "Overview"], ...(close ? [["time", "Time"], ["leave", "Leave"]] : []), ...(admin || self ? [["documents", "Documents"]] : [])]} />
            {tab === "overview" && (
              <>
                <Card title="Details"><dl className="details">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></Card>
                {admin && !self && p.role !== "owner" && (
                  <Card title="Account">
                    <p className="muted">Deactivating signs the person out and keeps their records. Deleting removes them and everything recorded about them.</p>
                    <div className="actions">
                      <ConfirmButton onConfirm={() => act(() => api("PATCH", `/people/${p.id}`, { status: p.status === "deactivated" ? "active" : "deactivated" }), p.status === "deactivated" ? "Account reactivated" : "Account deactivated")}>
                        {p.status === "deactivated" ? "Reactivate account" : "Deactivate account"}
                      </ConfirmButton>
                      <ConfirmButton icon="trash" confirm="Delete permanently" onConfirm={async () => { if (await act(() => api("DELETE", `/people/${p.id}`), `${p.name} was deleted`)) navigate("/app/people"); }}>Delete</ConfirmButton>
                    </div>
                  </Card>
                )}
              </>
            )}
            {tab === "time" && <TimeTab id={p.id} />}
            {tab === "leave" && <LeaveTab id={p.id} />}
            {tab === "documents" && <DocumentList ownerId={p.id} />}
            {editing && <PersonForm person={p} onClose={() => setEditing(false)} onInvite={() => {}} />}
            {invite && <InviteLink path={invite} name={p.name} onClose={() => setInvite(null)} />}
          </>
        );
      }}
    </Load>
  );
}
