import { useSearchParams } from "react-router-dom";
import { api, useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { downloadBlob, downloadCSV, fmtDay, fmtMoney, fmtMonth, isAdmin, isPlanner, toBase64 } from "../../lib/format.js";
import { dayInZone, addDays } from "../../../shared/time.js";
import { EXPENSE_CATEGORIES } from "../../../shared/rules.js";
import { Badge, Button, Card, ConfirmButton, CountUp, Empty, Field, Form, Load, Modal, PageHead, Tabs, useAct } from "../../ui/kit.jsx";
import Icon from "../../ui/Icon.jsx";

const TONE = { pending: "warn", approved: "good", paid: "good", rejected: "bad", cancelled: "" };

async function receipt(claim) {
  const res = await fetch(`/api/expenses/${claim.id}/receipt`);
  if (!res.ok) throw new Error("The receipt could not be downloaded.");
  downloadBlob(claim.receipt_name, await res.blob());
}

function NewClaim({ onClose }) {
  const { org } = useSession();
  const today = dayInZone(new Date(), org.timezone);
  return (
    <Modal title="New expense claim" onClose={onClose}>
      <Form submit="Send claim" extra={<Button onClick={onClose}>Cancel</Button>} onSubmit={async (v, form) => {
        const file = form.receipt.files[0];
        if (file && file.size > 1024 * 1024) throw new Error("Receipts can be up to 1 MB.");
        await api("POST", "/expenses", { ...v, receipt: file ? { name: file.name, mime: file.type, data: await toBase64(file) } : null });
        onClose();
      }}>
        <div className="form-grid">
          <Field label={`Amount, ${org.currency}`}><input name="amount" type="number" min="0.01" max="1000000" step="0.01" required autoFocus /></Field>
          <Field label="Date spent"><input name="spent_on" type="date" required max={today} min={addDays(today, -180)} defaultValue={today} /></Field>
        </div>
        <Field label="Category"><select name="category">{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="What was it for"><input name="description" required minLength={3} maxLength={300} /></Field>
        <Field label="Receipt (optional)" hint="PDF, PNG or JPEG, up to 1 MB."><input name="receipt" type="file" accept=".pdf,.png,.jpg,.jpeg" /></Field>
      </Form>
    </Modal>
  );
}

function Claim({ c, team }) {
  const { user, org } = useSession();
  const act = useAct();
  const own = c.user_id === user.id;
  const decide = (status) => act(() => api("POST", `/expenses/${c.id}/decide`, { status }), `Claim ${status}`);
  return (
    <li className="ticket">
      <span className="stamp"><b>{Number(c.spent_on.slice(8))}</b><small>{fmtDay(c.spent_on, { month: "short" })}</small></span>
      <div>
        <strong>{team ? `${c.name}, ` : ""}{c.description}</strong>
        <span>{c.category}{c.status === "paid" && c.period ? `, paid with ${fmtMonth(c.period)} payroll` : c.run_id && c.status === "approved" ? `, in the ${fmtMonth(c.period)} payroll draft` : ""}{c.decided_name && c.status !== "pending" ? `, ${c.status === "rejected" ? "declined" : "approved"} by ${c.decided_name}` : ""}{c.note ? `. ${c.note}` : ""}</span>
      </div>
      <div className="actions">
        <b className="money">{fmtMoney(c.amount, org.currency)}</b>
        <Badge tone={TONE[c.status]}>{c.status}</Badge>
        {c.receipt_name && <button type="button" className="icon-btn" aria-label={`Download receipt for ${c.description}`} title="Receipt" onClick={() => act(() => receipt(c))}><Icon name="download" /></button>}
        {team && c.status === "pending" && (!own || user.role === "owner") && (
          <>
            <Button icon="x" onClick={() => decide("rejected")}>Decline</Button>
            <Button variant="primary" icon="check" onClick={() => decide("approved")}>Approve</Button>
          </>
        )}
        {team && isAdmin(user) && c.status === "approved" && !c.run_id && <ConfirmButton icon="pay" confirm="Confirm paid" onConfirm={() => act(() => api("POST", `/expenses/${c.id}/paid`), "Marked as paid")}>Paid outside payroll</ConfirmButton>}
        {!team && c.status === "pending" && <ConfirmButton confirm="Confirm withdraw" onConfirm={() => act(() => api("POST", `/expenses/${c.id}/cancel`), "Claim withdrawn")}>Withdraw</ConfirmButton>}
      </div>
    </li>
  );
}

export default function Expenses() {
  const { user, org } = useSession();
  const state = useApi("/expenses", { poll: 60000 });
  const [params, setParams] = useSearchParams();
  const planner = isPlanner(user);
  const tab = params.get("tab") || (planner ? "team" : "mine");
  const sum = (list, status) => list.filter((c) => c.status === status).reduce((t, c) => t + c.amount, 0);

  return (
    <>
      <PageHead title="Expenses" sub="Claim what you spent. Approved claims are added to the next payroll run.">
        {state.data && <Button icon="download" onClick={() => downloadCSV("expenses.csv", [["Person", "Date", "Category", "Description", "Amount", "Currency", "Status", "Decided by"],
          ...(tab === "team" ? state.data.team : state.data.mine).map((c) => [c.name, c.spent_on, c.category, c.description, c.amount, org.currency, c.status, c.decided_name])])}>Export CSV</Button>}
        <Button variant="primary" icon="plus" onClick={() => setParams({ new: "1", tab: "mine" })}>New claim</Button>
      </PageHead>
      {planner && <Tabs label="Expense sections" value={tab} onChange={(t) => setParams({ tab: t })} items={[["team", "To review", state.data?.team.filter((c) => c.status === "pending").length || 0], ["mine", "My claims"]]} />}
      <Load state={state} rows={6}>
        {({ mine, team }) => {
          const list = tab === "team" && planner ? team : mine;
          return (
            <>
              <Card className="counts">
                {[["Waiting for a decision", "pending"], ["Approved, not yet paid", "approved"], ["Paid", "paid"]].map(([label, status]) => (
                  <div key={status}><span>{label}</span><b><CountUp value={sum(list, status)} format={(n) => fmtMoney(n, org.currency)} /></b></div>
                ))}
              </Card>
              <Card title={tab === "team" && planner ? "Claims from your people" : "Your claims"}>
                {!list.length && <Empty icon="receipt" title="No claims yet">{tab === "team" && planner ? "Claims appear here when your team sends them." : "Travel, meals or equipment you paid for yourself go here."}</Empty>}
                <ul>{list.map((c) => <Claim key={c.id} c={c} team={tab === "team" && planner} />)}</ul>
              </Card>
            </>
          );
        }}
      </Load>
      {params.has("new") && <NewClaim onClose={() => setParams({ tab: "mine" })} />}
    </>
  );
}
