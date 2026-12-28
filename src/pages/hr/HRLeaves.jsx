import { useState, useEffect, useCallback } from "react";
import { getAllLeaveRequests, updateLeaveStatus } from "../../services/db";
import { formatDay } from "../../utils/dates";
import LeaveCalendar from "../../components/LeaveCalendar";

const STATUS_TABS = ["All", "Pending", "Approved", "Rejected"];
export const statusTone = { Approved: "ok", Rejected: "bad", Pending: "warn" };

export default function HRLeaves() {
    const [requests, setRequests] = useState([]);
    const [activeTab, setActiveTab] = useState("Pending");
    const [notes, setNotes] = useState({});

    const load = useCallback(() => getAllLeaveRequests().then(setRequests), []);
    useEffect(() => { load(); }, [load]);

    const handleAction = async (id, status) => {
        await updateLeaveStatus(id, status, notes[id]);
        load();
    };

    const filtered = activeTab === "All" ? requests : requests.filter((r) => r.status === activeTab);
    const count = (tab) => (tab === "All" ? requests.length : requests.filter((r) => r.status === tab).length);

    return (
        <div className="stack">
            <div className="page-head"><div><h1>Leave</h1><p className="muted">Approve or decline requests. Weekends are not counted.</p></div></div>
            <section className="card">
                <div className="tabs" role="group" aria-label="Filter by status">
                    {STATUS_TABS.map((tab) => (
                        <button key={tab} id={`leave-tab-${tab.toLowerCase()}`} aria-pressed={activeTab === tab} onClick={() => setActiveTab(tab)}>
                            {tab} <span>{count(tab)}</span>
                        </button>
                    ))}
                </div>
                {filtered.length === 0 ? (
                    <p className="empty">No {activeTab === "All" ? "" : activeTab.toLowerCase()} leave requests.</p>
                ) : (
                    <ul className="rows">
                        {filtered.map((req) => (
                            <li key={req.id}>
                                <div>
                                    <p><strong>{req.employeeName}</strong> <span className={`tag ${statusTone[req.status]}`}>{req.status}</span>
                                        {req.status === "Pending" && req.exceededQuotaLimit && <span className="tag bad">Over quota</span>}</p>
                                    <p>{req.reason}</p>
                                    <p className="muted">{formatDay(req.startDate)} to {formatDay(req.endDate)} · {req.daysRequested || 1} working day{(req.daysRequested || 1) > 1 ? "s" : ""}{req.note ? ` · Note: ${req.note}` : ""}</p>
                                </div>
                                {req.status === "Pending" && (
                                    <div className="decide">
                                        <input aria-label={`Note to ${req.employeeName}`} placeholder="Note (optional)" maxLength={140} value={notes[req.id] || ""} onChange={(e) => setNotes({ ...notes, [req.id]: e.target.value })} />
                                        <button className="btn small" onClick={() => handleAction(req.id, "Approved")}>Approve</button>
                                        <button className="btn ghost small" onClick={() => handleAction(req.id, "Rejected")}>Decline</button>
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </section>
            <LeaveCalendar leaves={requests} />
        </div>
    );
}
