import { useState } from "react";
import { api, useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { ago, downloadBlob, isAdmin } from "../../lib/format.js";
import { Badge, Button, Card, ConfirmButton, Empty, Field, Form, Load, Modal, PageHead, useAct } from "../../ui/kit.jsx";
import Icon from "../../ui/Icon.jsx";

const CATEGORIES = ["Policy", "Contract", "Certificate", "Form", "Other"];
const size = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);

const toBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(",")[1]);
  reader.onerror = () => reject(new Error("Could not read that file."));
  reader.readAsDataURL(file);
});

async function download(doc) {
  const res = await fetch(`/api/documents/${doc.id}/file`);
  if (!res.ok) throw new Error("The file could not be downloaded.");
  downloadBlob(doc.filename, await res.blob());
}

function Upload({ ownerId, onClose }) {
  const { user } = useSession();
  const people = useApi(isAdmin(user) && !ownerId ? "/people" : null);
  return (
    <Modal title="Upload a document" onClose={onClose}>
      <Form submit="Upload" extra={<Button onClick={onClose}>Cancel</Button>} onSubmit={async (v, form) => {
        const file = form.file.files[0];
        if (!file) throw new Error("Choose a file.");
        if (file.size > 2 * 1024 * 1024) throw new Error("Files can be up to 2 MB.");
        const mime = file.type || (file.name.endsWith(".csv") ? "text/csv" : "");
        await api("POST", "/documents", {
          title: v.title || file.name, category: v.category, filename: file.name, mime,
          owner_id: ownerId || v.owner_id || (isAdmin(user) ? "" : user.id), needs_ack: !!v.needs_ack, data: await toBase64(file),
        });
        onClose();
      }}>
        <Field label="File" hint="PDF, Word, Excel, CSV, text, PNG or JPEG. Up to 2 MB."><input type="file" name="file" required accept=".pdf,.png,.jpg,.jpeg,.txt,.csv,.docx,.xlsx" /></Field>
        <Field label="Title"><input name="title" maxLength={120} placeholder="Defaults to the file name" /></Field>
        <Field label="Category"><select name="category">{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        {people.data && (
          <Field label="Who can see it">
            <select name="owner_id"><option value="">Everyone in the company</option>{people.data.people.map((p) => <option key={p.id} value={p.id}>Only {p.name} and admins</option>)}</select>
          </Field>
        )}
        {isAdmin(user) && !ownerId && <label className="check"><input type="checkbox" name="needs_ack" />Ask everyone to acknowledge a company document</label>}
      </Form>
    </Modal>
  );
}

export function DocumentList({ ownerId, category = "" }) {
  const { user } = useSession();
  const act = useAct();
  const state = useApi(`/documents${ownerId ? `?user=${ownerId}` : ""}`);
  const [upload, setUpload] = useState(false);
  return (
    <Load state={state}>
      {({ documents }) => {
        const list = documents.filter((d) => !category || d.category === category);
        return (
          <Card title={ownerId ? "Personal documents" : "Library"} action={(!ownerId || isAdmin(user) || ownerId === user.id) && <Button variant="primary" icon="upload" onClick={() => setUpload(true)}>Upload</Button>}>
            {!list.length && <Empty icon="doc" title="No documents yet">Policies, contracts and certificates live here.</Empty>}
            <ul className="rows docs">
              {list.map((d) => (
                <li key={d.id}>
                  <span className="file-type">{d.filename.split(".").pop().slice(0, 4).toUpperCase()}</span>
                  <div>
                    <strong>{d.title}</strong>
                    <span>{d.category}, {size(d.size)}, {ago(d.created_at)}{d.owner ? `, for ${d.owner}` : ", company wide"}{d.needs_ack && isAdmin(user) && `, ${d.acks} acknowledged`}</span>
                  </div>
                  {d.needs_ack && (d.acked_at ? <Badge tone="good">Acknowledged</Badge> : <Button icon="check" onClick={() => act(() => api("POST", `/documents/${d.id}/ack`), "Acknowledged")}>Acknowledge</Button>)}
                  <button type="button" className="icon-btn" aria-label={`Download ${d.title}`} onClick={() => act(() => download(d))}><Icon name="download" /></button>
                  {(isAdmin(user) || d.owner_id === user.id) && <ConfirmButton icon="trash" confirm="Delete" aria-label={`Delete ${d.title}`} onConfirm={() => act(() => api("DELETE", `/documents/${d.id}`), "Document deleted")} />}
                </li>
              ))}
            </ul>
            {upload && <Upload ownerId={ownerId} onClose={() => setUpload(false)} />}
          </Card>
        );
      }}
    </Load>
  );
}

export default function Documents() {
  const [category, setCategory] = useState("");
  return (
    <>
      <PageHead title="Documents" sub="Company policies for everyone, personal files only for their owner and admins." />
      <div className="chips" role="group" aria-label="Category">
        {["", ...CATEGORIES].map((c) => <button type="button" key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>{c || "All"}</button>)}
      </div>
      <DocumentList category={category} />
    </>
  );
}
