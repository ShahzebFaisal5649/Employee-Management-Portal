import { useState, useEffect, useCallback } from "react";
import useUserContext from "../../hooks/useUserContext";
import { applyForLeave, getEmployeeLeaves, cancelLeave } from "../../services/db";
import { localISO, workingDays, formatDay } from "../../utils/dates";

const STATUS_TABS = ["All", "Pending", "Approved", "Rejected"];
const TONE = { Approved: "ok", Rejected: "bad", Pending: "warn" };

export default function EmployeeLeaves() {
    const { currentUser, refreshCurrentUser } = useUserContext();
    const [history, setHistory] = useState([]);
    const [startDate, setStartDate] = useState("");
    const [endDate, setEndDate] = useState("");
    const [reason, setReason] = useState("");
    const [msg, setMsg] = useState({ text: "", isError: false });
    const [activeTab, setActiveTab] = useState("All");

    const load = useCallback(() => getEmployeeLeaves(currentUser.id).then(setHistory), [currentUser.id]);
    useEffect(() => { load(); refreshCurrentUser(); }, [load, refreshCurrentUser]);

    const quota = Math.max(0, currentUser.leaveQuota ?? 15);
    const days = startDate && endDate ? workingDays(startDate, endDate) : 0;

    const submit = async (e) => {
        e.preventDefault();
        if (!reason.trim()) return setMsg({ text: "Enter a reason.", isError: true });
        try {
            await applyForLeave({ userId: currentUser.id, employeeName: currentUser.name, startDate, endDate, reason: reason.trim(), exceededQuotaLimit: days > quota });
            setMsg({ text: "Leave request submitted.", isError: false });
            setStartDate(""); setEndDate(""); setReason("");
            load();
        } catch (err) {
            setMsg({ text: err.message, isError: true });
        }
    };

    const filtered = activeTab === "All" ? history : history.filter((i) => i.status === activeTab);

    return (
        <div className="stack">
            <div className="page-head"><div><h1>Leave</h1><p className="muted">{quota} days remaining. Weekends are not counted.</p></div></div>
            <div className="split">
                <section className="card">
                    <h2>Request leave</h2>
                    {msg.text && <p className={`note ${msg.isError ? "bad" : "success"}`} role="status">{msg.text}</p>}
                    <form onSubmit={submit} className="stack-sm">
                        <label>Start date<input type="date" required min={localISO()} value={startDate} onChange={(e) => { setStartDate(e.target.value); setEndDate(""); setMsg({ text: "" }); }} /></label>
                        <label>End date<input type="date" required disabled={!startDate} min={startDate} value={endDate} onChange={(e) => setEndDate(e.target.value)} /></label>
                        <label>Reason<textarea required rows="3" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: family holiday" /></label>
                        {days > 0 && <p className={days > quota ? "note warning" : "muted"}>{days} working day{days > 1 ? "s" : ""}{days > quota ? `, more than your ${quota} remaining. HR will see it is over quota.` : ""}</p>}
                        <button type="submit" id="submit-leave-btn" className="btn">Submit request</button>
                    </form>
                </section>
                <section className="card">
                    <h2>History</h2>
                    <div className="tabs" role="group" aria-label="Filter by status">
                        {STATUS_TABS.map((tab) => (
                            <button key={tab} id={`emp-leave-tab-${tab.toLowerCase()}`} aria-pressed={activeTab === tab} onClick={() => setActiveTab(tab)}>
                                {tab} <span>{tab === "All" ? history.length : history.filter((i) => i.status === tab).length}</span>
                            </button>
                        ))}
                    </div>
                    {filtered.length === 0 ? <p className="empty">No {activeTab === "All" ? "" : activeTab.toLowerCase()} leave requests.</p> : (
                        <ul className="rows">
                            {filtered.map((item) => (
                                <li key={item.id}>
                                    <div>
                                        <p><strong>{item.reason}</strong> <span className={`tag ${TONE[item.status]}`}>{item.status}</span></p>
                                        <p className="muted">{formatDay(item.startDate)} to {formatDay(item.endDate)} · {item.daysRequested || 1} day{(item.daysRequested || 1) > 1 ? "s" : ""}</p>
                                        {item.note && <p className="muted">HR note: {item.note}</p>}
                                        {item.exceededQuotaLimit && <p className="over">Over quota, flagged for HR review</p>}
                                    </div>
                                    {item.status === "Pending" && <button className="btn ghost small" onClick={() => cancelLeave(item.id, currentUser.id).then(load)}>Cancel request</button>}
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>
        </div>
    );
}
