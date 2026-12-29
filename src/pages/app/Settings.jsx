import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { ago, fmtDate, isAdmin } from "../../lib/format.js";
import { Button, Card, ConfirmButton, Empty, Field, Form, Load, PageHead, Tabs, useAct, useToast } from "../../ui/kit.jsx";
import Icon from "../../ui/Icon.jsx";

const DAYS = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [0, "Sun"]];
const CURRENCIES = ["USD", "EUR", "GBP", "PKR", "INR", "AED", "SAR", "CAD", "AUD", "SGD", "CHF", "JPY", "ZAR", "BRL"];

function Company({ admin }) {
  const { org, refresh } = useSession();
  const toast = useToast();
  const [zones] = useState(() => (Intl.supportedValuesOf ? ["UTC", ...Intl.supportedValuesOf("timeZone").filter((z) => z !== "UTC")] : [org.timezone]));
  return (
    <Card title="Company and working week">
      {!admin && <p className="notice"><Icon name="shield" size={16} />Only admins can change these.</p>}
      <Form submit="Save settings" onSubmit={async (v, form) => {
        await api("PATCH", "/company", { ...v, work_days: [...form.querySelectorAll("[name=day]:checked")].map((c) => Number(c.value)), standard_minutes: Number(v.hours) * 60 });
        await refresh();
        toast("Settings saved");
      }}>
        <fieldset disabled={!admin}>
          <div className="form-grid">
            <Field label="Company name"><input name="name" defaultValue={org.name} required /></Field>
            <Field label="Time zone" hint="Attendance days follow this zone."><select name="timezone" defaultValue={org.timezone}>{[...new Set([org.timezone, ...zones])].map((z) => <option key={z}>{z}</option>)}</select></Field>
            <Field label="Day starts"><input type="time" name="work_start" defaultValue={org.work_start} required /></Field>
            <Field label="Day ends"><input type="time" name="work_end" defaultValue={org.work_end} required /></Field>
            <Field label="Paid hours in a day"><input type="number" name="hours" step="0.25" min="1" max="16" defaultValue={org.standard_minutes / 60} required /></Field>
            <Field label="Break allowance, minutes"><input type="number" name="break_limit" min="0" max="240" defaultValue={org.break_limit} required /></Field>
            <Field label="Overtime rate" hint="1.25 pays overtime at 125 percent."><input type="number" name="overtime_multiplier" step="0.05" min="0" max="4" defaultValue={Number(org.overtime_multiplier)} required /></Field>
            <Field label="Currency"><select name="currency" defaultValue={org.currency}>{[...new Set([org.currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}</select></Field>
          </div>
          <div className="field"><span>Working days</span><div className="day-picks">{DAYS.map(([n, label]) => <label key={n}><input type="checkbox" name="day" value={n} defaultChecked={org.work_days.includes(n)} />{label}</label>)}</div></div>
        </fieldset>
      </Form>
    </Card>
  );
}

export default function Settings() {
  const { user, org } = useSession();
  const { tab = "company" } = useParams();
  const navigate = useNavigate();
  const act = useAct();
  const admin = isAdmin(user);
  const state = useApi("/settings");
  const dash = useApi(admin ? "/dashboard" : null);
  return (
    <>
      <PageHead title="Settings" sub={org.name} />
      <Tabs label="Settings sections" value={tab} onChange={(t) => navigate(`/app/settings/${t}`)}
        items={[["company", "Company"], ["departments", "Departments"], ["leave", "Leave types"], ["holidays", "Holidays"], ["roles", "Roles"], ...(admin ? [["data", "Data"], ["activity", "Activity"]] : [])]} />
      {tab === "company" && <Company admin={admin} />}
      {tab === "roles" && (
        <Card title="What each role can do" className="table-wrap">
          <table className="matrix">
            <thead><tr><th>Permission</th><th>Owner</th><th>Admin</th><th>Manager</th><th>Employee</th></tr></thead>
            <tbody>
              {[["Clock in and request leave", 1, 1, 1, 1], ["See directory and office floor", 1, 1, 1, 1], ["Approve leave and edit time", 1, 1, "Team", 0], ["Build schedules and see reports", 1, 1, "Team", 0],
                ["Add people and see salaries", 1, 1, 0, 0], ["Run payroll and publish announcements", 1, 1, 0, 0], ["Claim expenses and request corrections", 1, 1, 1, 1], ["Approve expenses, corrections and shift cover", 1, 1, "Team", 0], ["Manage equipment and start checklists", 1, 1, 0, 0], ["Change company settings", 1, 1, 0, 0], ["Appoint or edit owners", 1, 0, 0, 0]].map(([label, ...cells]) => (
                <tr key={label}><th scope="row">{label}</th>{cells.map((c, i) => <td key={i}>{c === 1 ? <Icon name="check" aria-label="Yes" aria-hidden="false" role="img" /> : c === 0 ? <span className="muted">No</span> : c}</td>)}</tr>
              ))}
            </tbody>
          </table>
          <p className="muted">Change someone's role from their profile.</p>
        </Card>
      )}
      {!["company", "roles"].includes(tab) && (
        <Load state={state}>
          {(d) => (
            <>
              {tab === "departments" && (
                <Card title="Departments">
                  <ul className="rows">
                    {d.departments.map((x) => <li key={x.id}><Icon name="people" /><div><strong>{x.name}</strong><span>{x.people} people</span></div>{admin && <ConfirmButton icon="trash" confirm="Delete" aria-label={`Delete ${x.name}`} onConfirm={() => act(() => api("DELETE", `/departments/${x.id}`), "Department deleted")} />}</li>)}
                  </ul>
                  {!d.departments.length && <Empty icon="people" title="No departments yet" />}
                  {admin && <Form className="form inline" submit="Add" onSubmit={async (v, f) => { await api("POST", "/departments", v); f.reset(); }}><Field label="New department"><input name="name" required maxLength={60} /></Field></Form>}
                </Card>
              )}
              {tab === "leave" && (
                <Card title="Leave types">
                  <ul className="rows">
                    {d.leaveTypes.map((t) => (
                      <li key={t.id}>
                        <Icon name="leave" />
                        <div><strong>{t.name}</strong><span>{t.paid ? "Paid" : "Unpaid, deducted in payroll"}{Number(t.days_per_year) === 0 && ", no yearly limit"}</span></div>
                        <label className="inline-num">Days a year
                          <input type="number" min="0" max="366" step="0.5" defaultValue={Number(t.days_per_year)} disabled={!admin}
                            onBlur={(e) => Number(e.target.value) !== Number(t.days_per_year) && act(() => api("PATCH", `/leave-types/${t.id}`, { days_per_year: e.target.value }), "Allowance updated")} />
                        </label>
                        {admin && <ConfirmButton icon="trash" confirm="Delete" aria-label={`Delete ${t.name}`} onConfirm={() => act(() => api("DELETE", `/leave-types/${t.id}`), "Leave type deleted")} />}
                      </li>
                    ))}
                  </ul>
                  {admin && (
                    <Form className="form inline" submit="Add type" onSubmit={async (v, f) => { await api("POST", "/leave-types", { ...v, paid: !!v.paid }); f.reset(); }}>
                      <Field label="Name"><input name="name" required maxLength={40} /></Field>
                      <Field label="Days a year"><input name="days_per_year" type="number" min="0" max="366" step="0.5" defaultValue={5} required /></Field>
                      <label className="check"><input type="checkbox" name="paid" defaultChecked />Paid</label>
                    </Form>
                  )}
                </Card>
              )}
              {tab === "holidays" && (
                <Card title="Public holidays">
                  <ul className="rows">
                    {d.holidays.map((h) => <li key={h.id}><Icon name="calendar" /><div><strong>{h.name}</strong><span>{fmtDate(h.day)}</span></div>{admin && <ConfirmButton icon="trash" confirm="Delete" aria-label={`Delete ${h.name}`} onConfirm={() => act(() => api("DELETE", `/holidays/${h.id}`), "Holiday removed")} />}</li>)}
                  </ul>
                  {!d.holidays.length && <Empty icon="calendar" title="No holidays listed">Holidays are skipped when leave days and payroll are counted.</Empty>}
                  {admin && <Form className="form inline" submit="Add holiday" onSubmit={async (v, f) => { await api("POST", "/holidays", v); f.reset(); }}><Field label="Date"><input type="date" name="day" required /></Field><Field label="Name"><input name="name" required maxLength={80} /></Field></Form>}
                </Card>
              )}
              {tab === "data" && admin && (
                <Card title="Example data">
                  <p>Sixteen fictional colleagues with attendance, leave, shifts and announcements, so you can try every screen. They cannot sign in, and removing them leaves your real records untouched.</p>
                  {dash.data && (dash.data.setup.example
                    ? <ConfirmButton icon="trash" confirm="Remove all example data" onConfirm={() => act(() => api("DELETE", "/example"), "Example data removed")}>Remove example data ({dash.data.setup.example} people)</ConfirmButton>
                    : <Button variant="primary" icon="plus" onClick={() => act(() => api("POST", "/example"), "Example data added")}>Add example data</Button>)}
                </Card>
              )}
              {tab === "activity" && admin && (
                <Card title="Activity log">
                  {!d.audit.length && <Empty icon="shield" title="Nothing logged yet" />}
                  <ul className="rows">{d.audit.map((a) => <li key={a.id}><Icon name="shield" /><div><strong>{a.action}</strong></div><time className="muted">{ago(a.at)}</time></li>)}</ul>
                </Card>
              )}
            </>
          )}
        </Load>
      )}
    </>
  );
}
