import { useState } from "react";
import { api, useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { fmtDay, isAdmin, isPlanner } from "../../lib/format.js";
import { dayInZone } from "../../../shared/time.js";
import { CHECKLISTS } from "../../../shared/rules.js";
import { Button, Card, Empty, Field, Form, Load, Modal, PageHead, Tabs, useAct } from "../../ui/kit.jsx";
import Icon from "../../ui/Icon.jsx";

function People({ name, label, people, optional }) {
  return (
    <Field label={label}>
      <select name={name} required={!optional}>
        {optional && <option value="">{optional}</option>}
        {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </Field>
  );
}

function Start({ mode, onClose }) {
  const { user, org } = useSession();
  const state = useApi("/people");
  const all = (state.data?.people || []).filter((p) => p.status !== "deactivated");
  const reports = isAdmin(user) ? all : all.filter((p) => p.id === user.id || p.manager_id === user.id);
  return (
    <Modal title={mode === "list" ? "Start a checklist" : "Add a task"} onClose={onClose}>
      {!state.data ? <div className="skeleton"><span /><span /></div> : mode === "list" ? (
        <Form submit="Start" extra={<Button onClick={onClose}>Cancel</Button>} onSubmit={async (v) => { await api("POST", "/tasks/apply", v); onClose(); }}>
          <People name="user_id" label="Who is it about" people={all} />
          <Field label="Checklist"><select name="list">{Object.entries(CHECKLISTS).map(([k, v]) => <option key={k} value={k}>{k} ({v.length} tasks)</option>)}</select></Field>
          <Field label="First or last working day" hint="Due dates are counted from this day."><input type="date" name="date" required defaultValue={dayInZone(new Date(), org.timezone)} /></Field>
        </Form>
      ) : (
        <Form submit="Add task" extra={<Button onClick={onClose}>Cancel</Button>} onSubmit={async (v) => { await api("POST", "/tasks", v); onClose(); }}>
          <Field label="Task"><input name="title" required minLength={3} maxLength={140} autoFocus /></Field>
          <People name="subject_id" label="About" people={reports} />
          <People name="assignee_id" label="Done by" people={reports} optional="The same person" />
          <div className="form-grid">
            <Field label="Due (optional)"><input type="date" name="due" /></Field>
            <Field label="List name (optional)"><input name="list" maxLength={40} placeholder="General" /></Field>
          </div>
        </Form>
      )}
    </Modal>
  );
}

export default function Checklists() {
  const { user, org } = useSession();
  const state = useApi("/tasks", { poll: 60000 });
  const act = useAct();
  const [mode, setMode] = useState("");
  const [tab, setTab] = useState("open");
  const today = dayInZone(new Date(), org.timezone);
  return (
    <>
      <PageHead title="Checklists" sub="Joining, leaving and other jobs with a named owner and a due date.">
        {isPlanner(user) && <Button icon="plus" onClick={() => setMode("task")}>Add task</Button>}
        {isAdmin(user) && <Button variant="primary" icon="tasks" onClick={() => setMode("list")}>Start checklist</Button>}
      </PageHead>
      <Load state={state} rows={8}>
        {({ tasks }) => {
          const groups = new Map();
          for (const t of tasks) {
            const key = `${t.list} for ${t.subject}`;
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(t);
          }
          const shown = [...groups].filter(([, list]) => (tab === "done") === list.every((t) => t.done_at));
          return (
            <>
              <Tabs label="Checklist status" value={tab} onChange={setTab} items={[["open", "In progress", tasks.filter((t) => !t.done_at && t.assignee_id === user.id).length], ["done", "Finished"]]} />
              {!shown.length && <Card><Empty icon="tasks" title={tab === "open" ? "Nothing to tick off" : "No finished checklists"}>{isAdmin(user) ? "Start an onboarding or offboarding checklist for someone." : "Tasks given to you appear here."}</Empty></Card>}
              <div className="tasks-grid">
                {shown.map(([key, list]) => {
                  const done = list.filter((t) => t.done_at).length;
                  return (
                    <Card key={key} title={key} action={<span className="muted num">{done} of {list.length}</span>}>
                      <div className="meter" role="img" aria-label={`${done} of ${list.length} done`}><i style={{ width: `${(done / list.length) * 100}%` }} /></div>
                      <ul>
                        {list.slice().sort((a, b) => a.id - b.id).map((t) => (
                          <li key={t.id} className={`task ${t.done_at ? "done" : t.due && t.due < today ? "late" : ""}`}>
                            <button type="button" className="tick" aria-pressed={!!t.done_at} disabled={!t.can_tick} aria-label={`${t.done_at ? "Reopen" : "Complete"} ${t.title}`} onClick={() => act(() => api("POST", `/tasks/${t.id}/toggle`))}>
                              {t.done_at && <Icon name="check" size={16} />}
                            </button>
                            <div>
                              <strong>{t.title}</strong>
                              <span>{t.assignee_id === user.id ? "You" : t.assignee || "Unassigned"}{t.due && <span className="due">, due {fmtDay(t.due, { day: "numeric", month: "short" })}</span>}{t.done_name && `, ticked by ${t.done_name}`}</span>
                            </div>
                            {t.can_delete && <button type="button" className="icon-btn" aria-label={`Remove ${t.title}`} onClick={() => act(() => api("DELETE", `/tasks/${t.id}`), "Task removed")}><Icon name="x" size={14} /></button>}
                          </li>
                        ))}
                      </ul>
                    </Card>
                  );
                })}
              </div>
            </>
          );
        }}
      </Load>
      {mode && <Start mode={mode} onClose={() => setMode("")} />}
    </>
  );
}
