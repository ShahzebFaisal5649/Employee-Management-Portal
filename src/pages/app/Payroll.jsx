import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { downloadCSV, fmtMinutes, fmtMoney, fmtMonth, isAdmin } from "../../lib/format.js";
import { downloadPayslip } from "../../lib/pdf.js";
import { dayInZone } from "../../../shared/time.js";
import { Avatar, Badge, Button, Card, ConfirmButton, CountUp, Empty, Field, Form, Load, Modal, PageHead, useAct } from "../../ui/kit.jsx";
import { Columns } from "../../ui/charts.jsx";
import Icon from "../../ui/Icon.jsx";

function MySlips({ slips }) {
  const { org } = useSession();
  return (
    <Card title="Your payslips">
      {!slips.length && <Empty icon="pay" title="No payslips yet">They appear here once a month is finalised.</Empty>}
      <ul className="rows">
        {slips.map((s) => (
          <li key={s.id}>
            <Icon name="doc" />
            <div><strong>{fmtMonth(s.period)}</strong><span>Net pay {fmtMoney(s.net, org.currency)}</span></div>
            <Button icon="download" onClick={() => downloadPayslip(s, org)}>PDF</Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Adjust({ slip, onClose }) {
  const manual = slip.adjustments.filter((a) => !a.auto);
  const [rows, setRows] = useState(manual.length ? manual : [{ label: "", amount: "" }]);
  const set = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <Modal title={`Adjustments for ${slip.name}`} onClose={onClose}>
      <p className="muted">Bonuses are positive amounts, deductions such as tax are negative. Approved expense claims are added by the run itself.</p>
      <Form submit="Save" onSubmit={async () => { await api("PATCH", `/payslips/${slip.id}`, { adjustments: rows.filter((r) => r.label || r.amount) }); onClose(); }}>
        {rows.map((r, i) => (
          <div className="adjust-row" key={i}>
            <input aria-label="Name" placeholder="Bonus, tax, advance" value={r.label} onChange={(e) => set(i, "label", e.target.value)} />
            <input aria-label="Amount" type="number" step="any" placeholder="0.00" value={r.amount} onChange={(e) => set(i, "amount", e.target.value)} />
            <button type="button" className="icon-btn" aria-label="Remove line" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Icon name="trash" /></button>
          </div>
        ))}
        <Button icon="plus" disabled={rows.length >= 10} onClick={() => setRows([...rows, { label: "", amount: "" }])}>Add line</Button>
      </Form>
    </Modal>
  );
}

function Run({ id }) {
  const { org } = useSession();
  const act = useAct();
  const navigate = useNavigate();
  const state = useApi(`/payroll/${id}`);
  const [adjust, setAdjust] = useState(null);
  return (
    <Load state={state}>
      {({ run, slips }) => {
        const total = slips.reduce((t, s) => t + s.net, 0);
        const extra = (s) => s.adjustments.reduce((t, a) => t + a.amount, 0);
        const draft = run.status === "draft";
        return (
          <>
            <Link to="/app/payroll" className="back"><Icon name="left" size={16} />Payroll</Link>
            <PageHead title={fmtMonth(run.period)} sub={draft ? "Draft. Check the figures, then finalise to release payslips." : "Finalised. Payslips are available to each person."}>
              <Button icon="download" onClick={() => downloadCSV(`payroll-${run.period}.csv`, [["Name", "Email", "Basic", "Overtime minutes", "Overtime pay", "Unpaid days", "Unpaid deduction", "Adjustments", "Net", "Currency"],
                ...slips.map((s) => [s.name, s.email, s.base, s.overtime_minutes, s.overtime_pay, s.unpaid_days, s.unpaid_deduction, extra(s), s.net, org.currency])])}>CSV</Button>
              {draft && <Button icon="clock" onClick={() => act(() => api("POST", "/payroll", { period: run.period }), "Recalculated")}>Recalculate</Button>}
              {draft && <ConfirmButton variant="primary" icon="check" confirm="Finalise for good" onConfirm={() => act(() => api("POST", `/payroll/${run.id}/finalise`), "Payroll finalised")}>Finalise</ConfirmButton>}
            </PageHead>
            <Card className="counts">
              <div><span>Total net pay</span><b><CountUp value={total} format={(n) => fmtMoney(n, org.currency)} /></b></div>
              <div><span>People</span><b><CountUp value={slips.length} /></b></div>
              <div><span>Overtime</span><b>{fmtMinutes(slips.reduce((t, s) => t + s.overtime_minutes, 0))}</b></div>
              <div><span>Status</span><b><Badge tone={draft ? "warn" : "good"}>{run.status}</Badge></b></div>
            </Card>
            <Card className="table-wrap">
              <table>
                <thead><tr><th>Person</th><th>Basic</th><th>Overtime</th><th>Unpaid leave</th><th>Adjustments</th><th>Net</th><th><span className="sr">Actions</span></th></tr></thead>
                <tbody>
                  {slips.map((s) => (
                    <tr key={s.id}>
                      <td><span className="who"><Avatar name={s.name} size={28} />{s.name}</span></td>
                      <td className="num">{fmtMoney(s.base, org.currency)}</td>
                      <td className="num">{fmtMoney(s.overtime_pay, org.currency)}</td>
                      <td className="num">{s.unpaid_deduction ? fmtMoney(-s.unpaid_deduction, org.currency) : "-"}</td>
                      <td className="num">{extra(s) ? fmtMoney(extra(s), org.currency) : "-"}</td>
                      <td className="num strong">{fmtMoney(s.net, org.currency)}</td>
                      <td className="row-actions">
                        {draft && <button type="button" className="icon-btn" aria-label={`Adjust ${s.name}`} onClick={() => setAdjust(s)}><Icon name="edit" /></button>}
                        <button type="button" className="icon-btn" aria-label={`Download payslip for ${s.name}`} onClick={() => downloadPayslip(s, org)}><Icon name="download" /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            {draft && <ConfirmButton icon="trash" confirm="Delete this draft" onConfirm={async () => { if (await act(() => api("DELETE", `/payroll/${run.id}`), "Draft deleted")) navigate("/app/payroll"); }}>Delete draft</ConfirmButton>}
            {adjust && <Adjust slip={adjust} onClose={() => setAdjust(null)} />}
          </>
        );
      }}
    </Load>
  );
}

export default function Payroll() {
  const { user, org } = useSession();
  const { id } = useParams();
  const navigate = useNavigate();
  const state = useApi(id ? null : "/payroll");
  if (id && isAdmin(user)) return <Run id={id} />;
  const admin = isAdmin(user);
  return (
    <>
      <PageHead title={admin ? "Payroll" : "Payslips"} sub={admin ? "A month is calculated from salaries, working days, unpaid leave and recorded overtime. Tax is not calculated." : "Download any finalised month."} />
      <Load state={state}>
        {({ runs, mine }) => (
          <>
            {admin && (
              <div className="grid-two">
                <Card title="Calculate a month">
                  <Form submit="Calculate" onSubmit={async (v) => { const r = await api("POST", "/payroll", v); navigate(`/app/payroll/${r.id}`); }}>
                    <Field label="Month" hint="People need an annual salary on their profile to be included."><input type="month" name="period" required defaultValue={dayInZone(new Date(), org.timezone).slice(0, 7)} /></Field>
                  </Form>
                </Card>
                <Card title="Net pay by month">
                  {!runs.length ? <Empty icon="chart" title="No months calculated yet" /> : (
                    <Columns label="Net pay by month" format={(v) => fmtMoney(v, org.currency)}
                      data={runs.slice(0, 8).reverse().map((r) => ({ key: r.period, short: fmtMonth(r.period).slice(0, 3), label: fmtMonth(r.period), value: Math.round(r.total) }))} />
                  )}
                </Card>
              </div>
            )}
            {admin && runs.length > 0 && (
              <Card title="Months">
                <ul className="rows">
                  {runs.map((r) => (
                    <li key={r.id}>
                      <Icon name="pay" />
                      <div><strong><Link to={`/app/payroll/${r.id}`}>{fmtMonth(r.period)}</Link></strong><span>{r.people} people, {fmtMoney(r.total, org.currency)}</span></div>
                      <Badge tone={r.status === "draft" ? "warn" : "good"}>{r.status}</Badge>
                      <Link className="btn" to={`/app/payroll/${r.id}`}>Open</Link>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            <MySlips slips={mine} />
          </>
        )}
      </Load>
    </>
  );
}
