import { useState } from "react";
import useUserContext from "../../hooks/useUserContext";
import { updateEmployee, changePassword } from "../../services/db";

export default function EmployeeProfile() {
    const { currentUser, handleLoginSuccess } = useUserContext();
    const [isEditing, setIsEditing] = useState(false);
    const [name, setName] = useState(currentUser.name);
    const [pw, setPw] = useState({ current: "", next: "" });
    const [message, setMessage] = useState({ text: "", isError: false });

    const quota = Math.max(0, currentUser.leaveQuota ?? 15);

    const save = async (e) => {
        e.preventDefault();
        if (!name.trim()) return setMessage({ text: "Name cannot be empty.", isError: true });
        const updated = await updateEmployee({ id: currentUser.id, email: currentUser.email, name: name.trim() });
        handleLoginSuccess(updated);
        setMessage({ text: "Profile updated.", isError: false });
        setIsEditing(false);
    };

    const savePassword = async (e) => {
        e.preventDefault();
        if (pw.next.trim().length < 6) return setMessage({ text: "New password must be at least 6 characters.", isError: true });
        try {
            await changePassword(currentUser.id, pw.current, pw.next.trim());
            setPw({ current: "", next: "" });
            setMessage({ text: "Password changed.", isError: false });
        } catch (err) {
            setMessage({ text: err.message, isError: true });
        }
    };

    return (
        <div className="stack narrow">
            <div className="page-head"><div><h1>Profile</h1><p className="muted">Your account details.</p></div></div>
            {message.text && <p className={`note ${message.isError ? "bad" : "success"}`} role="status">{message.text}</p>}
            <section className="card">
                {!isEditing ? (
                    <>
                        <dl className="details">
                            <dt>Name</dt><dd>{currentUser.name}</dd>
                            <dt>Email</dt><dd>{currentUser.email}</dd>
                            <dt>Department</dt><dd>{currentUser.department || "Unassigned"}</dd>
                            <dt>Leave balance</dt><dd>{quota} day{quota !== 1 ? "s" : ""}</dd>
                        </dl>
                        <button id="edit-profile-btn" className="btn" onClick={() => setIsEditing(true)}>Edit name</button>
                    </>
                ) : (
                    <form onSubmit={save} className="stack-sm">
                        <label>Full name<input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>
                        <p className="muted">Email can only be changed by HR.</p>
                        <div className="actions">
                            <button type="button" className="btn ghost" onClick={() => { setName(currentUser.name); setIsEditing(false); }}>Cancel</button>
                            <button type="submit" id="save-profile-btn" className="btn">Save</button>
                        </div>
                    </form>
                )}
            </section>
            <section className="card">
                <h2>Change password</h2>
                <form onSubmit={savePassword} className="stack-sm">
                    <label>Current password<input type="password" autoComplete="current-password" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></label>
                    <label>New password<input type="password" autoComplete="new-password" required value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></label>
                    <button type="submit" className="btn ghost">Change password</button>
                </form>
            </section>
        </div>
    );
}
