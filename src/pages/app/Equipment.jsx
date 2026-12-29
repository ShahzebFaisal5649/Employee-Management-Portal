import { useState } from "react";
import { api, useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { ago, downloadCSV, isAdmin } from "../../lib/format.js";
import { ASSET_KINDS } from "../../../shared/rules.js";
import { Badge, Button, Card, ConfirmButton, Empty, Field, Form, Load, Modal, PageHead, useAct } from "../../ui/kit.jsx";
import Icon from "../../ui/Icon.jsx";
import Lockers from "../../three/Lockers.jsx";

const STATUS = { assigned: ["warn", "In use"], available: ["good", "In stock"], repair: ["bad", "Repair"], retired: ["", "Retired"] };

function Add({ onClose }) {
  return (
    <Modal title="Add equipment" onClose={onClose}>
      <Form submit="Add to register" extra={<Button onClick={onClose}>Cancel</Button>} onSubmit={async (v) => { await api("POST", "/assets", v); onClose(); }}>
        <div className="form-grid">
          <Field label="Asset tag"><input name="tag" required maxLength={24} placeholder="EQ-014" autoFocus /></Field>
          <Field label="Type"><select name="kind">{ASSET_KINDS.map((k) => <option key={k}>{k}</option>)}</select></Field>
        </div>
        <Field label="Name"><input name="name" required minLength={2} maxLength={80} placeholder="14 inch laptop" /></Field>
        <Field label="Serial number (optional)"><input name="serial_no" maxLength={60} /></Field>
      </Form>
    </Modal>
  );
}

function Item({ a, open, onOpen, people }) {
  const { user } = useSession();
  const act = useAct();
  const admin = isAdmin(user);
  const mine = a.holder_id === user.id;
  const [reporting, setReporting] = useState(false);
  const status = (s, done) => act(() => api("POST", `/assets/${a.id}/status`, { status: s }), done);
  return (
    <li className={`card ${open ? "on" : ""}`}>
      <button type="button" className="pick" aria-expanded={open} onClick={onOpen}>
        <span className="tag">{a.tag}</span>
        <span><strong>{a.name}</strong><br /><span className="muted">{a.kind}{a.holder ? `, ${mine ? "with you" : a.holder}` : ""}</span></span>
      </button>
      <p className="actions">
        <Badge tone={STATUS[a.status][0]}>{STATUS[a.status][1]}</Badge>
        {a.fault && <Badge tone="bad">Fault reported</Badge>}
        {a.status === "assigned" && !a.received_at && <Badge>Not confirmed</Badge>}
      </p>
      {a.fault && <p className="notice bad"><Icon name="wrench" size={16} />{a.fault}</p>}
      {mine && a.status === "assigned" && !a.received_at && <Button variant="primary" icon="check" onClick={() => act(() => api("POST", `/assets/${a.id}/received`), "Receipt confirmed")}>I have this</Button>}
      {open && (
        <>
          {a.serial_no && <p className="muted">Serial {a.serial_no}</p>}
          {a.history.length > 0 && <ul className="history">{a.history.map((h, i) => <li key={i}>{h.what}, {ago(h.at)}</li>)}</ul>}
          <div className="actions">
            {admin && a.status === "available" && (
              <Form className="form inline" submit="Hand out" onSubmit={async (v) => { await api("POST", `/assets/${a.id}/assign`, v); }}>
                <Field label="To"><select name="user_id" required>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
              </Form>
            )}
            {(mine || admin) && <Button icon="wrench" onClick={() => setReporting(true)}>Report a fault</Button>}
            {admin && a.status !== "available" && <Button icon="locker" onClick={() => status("available", "Back in stock")}>Return to stock</Button>}
            {admin && a.status !== "repair" && a.status !== "retired" && <Button onClick={() => status("repair", "Sent for repair")}>Send to repair</Button>}
            {admin && a.status !== "retired" && <ConfirmButton confirm="Retire for good" onConfirm={() => status("retired", "Item retired")}>Retire</ConfirmButton>}
            {admin && a.status !== "assigned" && <ConfirmButton icon="trash" confirm="Delete" aria-label={`Delete ${a.tag}`} onConfirm={() => act(() => api("DELETE", `/assets/${a.id}`), "Item deleted")} />}
          </div>
        </>
      )}
      {reporting && (
        <Modal title={`Fault with ${a.tag}`} onClose={() => setReporting(false)}>
          <Form submit="Report" extra={<Button onClick={() => setReporting(false)}>Cancel</Button>} onSubmit={async (v) => { await api("POST", `/assets/${a.id}/fault`, v); setReporting(false); }}>
            <Field label="What is wrong"><textarea name="fault" rows={3} required minLength={3} maxLength={300} autoFocus /></Field>
          </Form>
        </Modal>
      )}
    </li>
  );
}

export default function Equipment() {
  const { user } = useSession();
  const admin = isAdmin(user);
  const state = useApi("/assets", { poll: 60000 });
  const people = useApi(admin ? "/people" : null);
  const [selected, setSelected] = useState(null);
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const active = (people.data?.people || []).filter((p) => p.status !== "deactivated");
  return (
    <>
      <PageHead title="Equipment" sub={admin ? "Every laptop, card and key, and who has it." : "What the company has handed to you and your team."}>
        {admin && state.data && <Button icon="download" onClick={() => downloadCSV("equipment.csv", [["Tag", "Type", "Name", "Serial", "Status", "Holder", "Confirmed", "Fault"],
          ...state.data.assets.map((a) => [a.tag, a.kind, a.name, a.serial_no, a.status, a.holder, a.received_at ? "Yes" : "No", a.fault])])}>Export CSV</Button>}
        {admin && <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>Add equipment</Button>}
      </PageHead>
      <Load state={state} rows={8}>
        {({ assets }) => {
          const list = assets.filter((a) => (filter === "all" || (filter === "fault" ? a.fault : a.status === filter)) && `${a.tag} ${a.name} ${a.kind} ${a.holder || ""}`.toLowerCase().includes(q.trim().toLowerCase()));
          const lockers = list.slice(0, 12);
          if (selected && !lockers.some((a) => a.id === selected)) {
            const chosen = list.find((a) => a.id === selected);
            if (chosen) lockers.splice(-1, 1, chosen);
          }
          return (
            <div className="stack">
              <div className="toolbar">
                <label className="search-field"><Icon name="search" size={16} /><input type="search" placeholder="Search tag, name or holder" aria-label="Search equipment" value={q} onChange={(e) => setQ(e.target.value)} /></label>
                <div className="chips" role="group" aria-label="Filter">
                  {[["all", "All"], ["assigned", "In use"], ["available", "In stock"], ["repair", "Repair"], ["fault", "Faults"]].map(([k, label]) => <button type="button" key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>{label}</button>)}
                </div>
              </div>
              {lockers.length > 0 && (
                <Card className="locker-wrap">
                  <Lockers items={lockers} selected={selected} onSelect={setSelected} />
                  <p className="muted">Click a door to open it. Lamps: yellow in use, green in stock, red repair or fault.{list.length > lockers.length && ` Showing ${lockers.length} of ${list.length} lockers; search to see others.`}</p>
                </Card>
              )}
              {!list.length && <Card><Empty icon="locker" title={assets.length ? "Nothing matches" : "No equipment yet"}>{!assets.length && (admin ? "Add your first laptop, access card or key." : "Items handed to you will appear here.")}</Empty></Card>}
              <ul className="kit-grid">{list.map((a) => <Item key={a.id} a={a} open={selected === a.id} onOpen={() => setSelected(selected === a.id ? null : a.id)} people={active} />)}</ul>
            </div>
          );
        }}
      </Load>
      {adding && <Add onClose={() => setAdding(false)} />}
    </>
  );
}
