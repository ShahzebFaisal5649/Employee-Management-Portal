import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { getAllEmployees, getCompanyAttendanceToday, getAllLeaveRequests, isOnLeave, workedSoFar } from "../../services/db";
import { formatMinutes, breakMinutes, BREAK_LIMIT } from "../../utils/dates";
import OfficeFloor from "../../components/OfficeFloor";

export default function HRDashboard() {
    const [data, setData] = useState(null);
    const [selected, setSelected] = useState(null);

    useEffect(() => {
        Promise.all([getAllEmployees(), getCompanyAttendanceToday(), getAllLeaveRequests()])
            .then(([staff, logs, leaves]) => setData({ staff, logs, leaves }));
    }, []);

    if (!data) return <p className="muted" role="status">Loading today&apos;s floor</p>;
    const { staff, logs, leaves } = data;

    const people = staff.map((s) => {
        const log = logs.find((l) => l.userId === s.id);
        const onBreak = log?.breaks?.some((b) => b.end === null);
        const status = log && !log.clockOut ? (onBreak ? "break" : "in") : log ? "done" : isOnLeave(leaves, s.id) ? "leave" : "out";
        const detail = log
            ? `In at ${log.clockIn}${log.clockOut ? `, out at ${log.clockOut}` : ""} · ${formatMinutes(workedSoFar(log))} worked · ${breakMinutes(log)}m break`
            : status === "leave" ? "Approved leave today" : "No clock-in today";
        return { id: s.id, name: s.name, department: s.department || "Unassigned", status, detail };
    });
    const present = people.filter((p) => ["in", "break", "done"].includes(p.status)).length;
    const pending = leaves.filter((l) => l.status === "Pending").length;

    return (
        <div className="stack">
            <div className="page-head">
                <div>
                    <h1>Floor today</h1>
                    <p className="muted">{present} of {staff.length} have clocked in.</p>
                </div>
                {pending > 0 && <Link className="btn" to="/hr/leaves">Review {pending} leave request{pending > 1 ? "s" : ""}</Link>}
            </div>

            {staff.length === 0
                ? <div className="card empty">No employees yet. <Link to="/hr/manage-staff">Add the first one</Link>.</div>
                : <OfficeFloor people={people} selected={selected} onSelect={setSelected} />}

            <section className="card">
                <h2>Attendance monitor</h2>
                {logs.length === 0 ? (
                    <p className="empty">No attendance entries recorded for today.</p>
                ) : (
                    <div className="table-wrap">
                        <table>
                            <thead><tr><th>Employee</th><th>Clock in</th><th>Clock out</th><th>Breaks</th><th>Status</th></tr></thead>
                            <tbody>
                                {logs.map((log) => (
                                    <tr key={log.id}>
                                        <td><strong>{log.employeeName}</strong></td>
                                        <td>{log.clockIn}</td>
                                        <td>{log.clockOut || <span className="tag ok">On duty</span>}</td>
                                        <td>{log.breaks?.length ? log.breaks.map((b, i) => <div key={i}>{b.start} to {b.end || "now"}</div>) : <span className="muted">None</span>}</td>
                                        <td>
                                            {(log.breakViolation || breakMinutes(log) > BREAK_LIMIT) && <span className="tag bad">Break over {BREAK_LIMIT}m</span>}
                                            {log.underHoursViolation && <span className="tag warn">Short shift {formatMinutes(log.minutesWorked)}</span>}
                                            {!log.breakViolation && !log.underHoursViolation && breakMinutes(log) <= BREAK_LIMIT && <span className="tag ok">Normal</span>}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}
