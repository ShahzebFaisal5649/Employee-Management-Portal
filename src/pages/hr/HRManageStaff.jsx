import { useState, useEffect, useCallback } from "react";
import { getAllEmployees, addNewEmployee, deleteEmployee, updateEmployee } from "../../services/db";
import { downloadCSV } from "../../utils/dates";
import Modal from "../../components/Modal";

const DEPARTMENTS = ["Engineering", "Design", "Finance", "Support", "Sales", "Operations"];
const EMPTY = { name: "", email: "", password: "", department: DEPARTMENTS[0], leaveQuota: 15 };

// Returns an error message, or "" when the form is valid.
function problem(form, needsPassword) {
    if (!form.name.trim()) return "Enter a name.";
    if (!form.email.trim().toLowerCase().endsWith("@example.com")) return "Email must use the @example.com domain (demo addresses only).";
    if ((needsPassword || form.password) && form.password.trim().length < 6) return "Password must be at least 6 characters.";
    const quota = Number(form.leaveQuota);
    if (!Number.isInteger(quota) || quota < 0 || quota > 60) return "Leave quota must be a whole number from 0 to 60.";
    return "";
}

const clean = (form) => ({
    name: form.name.trim(),
    email: form.email.trim().toLowerCase(),
    department: form.department,
    leaveQuota: Number(form.leaveQuota),
    password: form.password.trim(),
});

function Fields({ form, setForm, passwordLabel }) {
    const bind = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });
    return (
        <>
            <label>Full name<input required maxLength={60} {...bind("name")} /></label>
            <label>Email<input type="email" required placeholder="name@example.com" {...bind("email")} /></label>
            <label>{passwordLabel}<input type="password" autoComplete="new-password" placeholder="At least 6 characters" {...bind("password")} /></label>
            <label>Department<select {...bind("department")}>{DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}</select></label>
            <label>Leave quota (days)<input type="number" min={0} max={60} required {...bind("leaveQuota")} /></label>
        </>
    );
}

function EditEmployeeModal({ employee, onSaved, onClose }) {
    const [form, setForm] = useState({ ...EMPTY, ...employee, password: "" });
    const [error, setError] = useState("");

    const submit = async (e) => {
        e.preventDefault();
        const issue = problem(form, false);
        if (issue) return setError(issue);
        try {
            const changes = { id: employee.id, ...clean(form) };
            if (!changes.password) delete changes.password;
            await updateEmployee(changes);
            onSaved(changes.name);
        } catch (err) {
            setError(err.message);
        }
    };

    return (
        <Modal title="Edit employee" onClose={onClose}>
            {error && <p className="note bad" role="alert">{error}</p>}
            <form onSubmit={submit} className="stack-sm">
                <Fields form={form} setForm={setForm} passwordLabel="New password (blank keeps current)" />
                <div className="actions">
                    <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
                    <button type="submit" id="save-edit-emp-btn" className="btn">Save changes</button>
                </div>
            </form>
        </Modal>
    );
}

export default function HRManageStaff() {
    const [staff, setStaff] = useState(null);
    const [form, setForm] = useState(EMPTY);
    const [message, setMessage] = useState({ text: "", isError: false });
    const [search, setSearch] = useState("");
    const [quotaFilter, setQuotaFilter] = useState("all");
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [editTarget, setEditTarget] = useState(null);

    const load = useCallback(() => getAllEmployees().then(setStaff), []);
    useEffect(() => { load(); }, [load]);

    const list = staff || [];
    const q = search.trim().toLowerCase();
    const filtered = list.filter((emp) => {
        const quota = emp.leaveQuota ?? 0;
        const inQuota = quotaFilter === "all" ? true : quotaFilter === "high" ? quota >= 10 : quotaFilter === "low" ? quota < 10 && quota > 0 : quota === 0;
        return inQuota && `${emp.name} ${emp.email} ${emp.department || ""}`.toLowerCase().includes(q);
    });

    const create = async (e) => {
        e.preventDefault();
        const issue = problem(form, true);
        if (issue) return setMessage({ text: issue, isError: true });
        try {
            await addNewEmployee({ ...clean(form), role: "Employee" });
            setMessage({ text: `${form.name.trim()} has been added.`, isError: false });
            setForm(EMPTY);
            load();
        } catch (err) {
            setMessage({ text: err.message, isError: true });
        }
    };

    const confirmDelete = async () => {
        await deleteEmployee(deleteTarget.id);
        setMessage({ text: `${deleteTarget.name} has been removed.`, isError: false });
        setDeleteTarget(null);
        load();
    };

    return (
        <div className="stack">
            <div className="page-head">
                <div><h1>Staff</h1><p className="muted">{filtered.length} of {list.length} shown</p></div>
                <button className="btn ghost" disabled={!filtered.length} onClick={() => downloadCSV("staff.csv", [["Name", "Email", "Department", "Leave days"], ...filtered.map((s) => [s.name, s.email, s.department || "", s.leaveQuota])])}>Export CSV</button>
            </div>
            {message.text && <p className={`note ${message.isError ? "bad" : "success"}`} role="status">{message.text}</p>}
            <div className="split">
                <section className="card">
                    <h2>Add employee</h2>
                    <form onSubmit={create} noValidate className="stack-sm">
                        <Fields form={form} setForm={setForm} passwordLabel="Password" />
                        <button type="submit" id="add-employee-btn" className="btn">Add employee</button>
                    </form>
                </section>
                <section className="card">
                    <div className="filters">
                        <input id="employee-search" aria-label="Search staff" placeholder="Search name, email or department" value={search} onChange={(e) => setSearch(e.target.value)} />
                        <select id="quota-filter" aria-label="Filter by leave quota" value={quotaFilter} onChange={(e) => setQuotaFilter(e.target.value)}>
                            <option value="all">All quotas</option>
                            <option value="high">10+ days</option>
                            <option value="low">1 to 9 days</option>
                            <option value="zero">0 days</option>
                        </select>
                    </div>
                    {!staff ? <p className="empty">Loading staff</p> : filtered.length === 0 ? (
                        <p className="empty">{list.length ? "No employees match your search." : "No employees registered yet."}</p>
                    ) : (
                        <ul className="rows">
                            {filtered.map((emp) => (
                                <li key={emp.id}>
                                    <div>
                                        <p><strong>{emp.name}</strong></p>
                                        <p className="muted">{emp.email}</p>
                                        <p className="muted">{emp.department || "Unassigned"} · {Math.max(0, emp.leaveQuota ?? 0)} leave days</p>
                                    </div>
                                    <div className="actions tight">
                                        <button className="btn ghost small" onClick={() => setEditTarget(emp)}>Edit</button>
                                        <button className="btn ghost small danger-text" onClick={() => setDeleteTarget(emp)}>Remove</button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>

            {deleteTarget && (
                <Modal title="Remove employee?" onClose={() => setDeleteTarget(null)}>
                    <p className="muted">This permanently deletes <strong>{deleteTarget.name}</strong> with their attendance and leave records.</p>
                    <div className="actions">
                        <button className="btn ghost" onClick={() => setDeleteTarget(null)}>Cancel</button>
                        <button id="confirm-delete-emp-btn" className="btn danger" onClick={confirmDelete}>Remove</button>
                    </div>
                </Modal>
            )}
            {editTarget && (
                <EditEmployeeModal employee={editTarget} onClose={() => setEditTarget(null)}
                    onSaved={(name) => { setEditTarget(null); setMessage({ text: `${name} has been updated.`, isError: false }); load(); }} />
            )}
        </div>
    );
}
