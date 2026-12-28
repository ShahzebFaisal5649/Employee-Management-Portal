import { useState, useEffect } from "react";
import { getAttendanceByDateRange, workedSoFar } from "../../services/db";
import { localISO, addDays, formatDay, formatMinutes, breakMinutes, downloadCSV } from "../../utils/dates";

const notesFor = (log) => {
    const notes = [];
    if (!log.clockOut) notes.push("In progress");
    if (log.breakViolation) notes.push("Break exceeded");
    if (log.underHoursViolation) notes.push("Short shift");
    return notes.join(", ") || "Normal";
};

export default function HRAttendanceReports() {
    const [startDate, setStartDate] = useState(() => localISO(addDays(new Date(), -6)));
    const [endDate, setEndDate] = useState(() => localISO());
    const [records, setRecords] = useState(null);

    useEffect(() => {
        let current = true;
        if (startDate && endDate) getAttendanceByDateRange(startDate, endDate).then((r) => current && setRecords(r));
        return () => { current = false; };
    }, [startDate, endDate]);

    const list = records || [];
    const byPerson = Object.values(list.reduce((acc, r) => {
        const p = (acc[r.userId] ??= { id: r.userId, name: r.employeeName, minutes: 0 });
        p.minutes += workedSoFar(r);
        return acc;
    }, {})).sort((a, b) => b.minutes - a.minutes);
    const max = byPerson[0]?.minutes || 1;

    const exportCSV = () => downloadCSV(`attendance_${startDate}_${endDate}.csv`, [
        ["Employee", "Date", "Clock in", "Clock out", "Minutes worked", "Break minutes", "Notes"],
        ...list.map((r) => [r.employeeName, localISO(new Date(r.date)), r.clockIn, r.clockOut || "", r.minutesWorked ?? "", breakMinutes(r), notesFor(r)]),
    ]);

    return (
        <div className="stack">
            <div className="page-head">
                <div><h1>Reports</h1><p className="muted">Hours and attendance flags for any date range.</p></div>
                <button className="btn" onClick={exportCSV} disabled={!list.length}>Export CSV</button>
            </div>
            <section className="card filters">
                <label>From<input type="date" value={startDate} max={endDate} onChange={(e) => setStartDate(e.target.value)} /></label>
                <label>To<input type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} /></label>
                <dl className="figures">
                    <div><dt>Shifts</dt><dd>{list.length}</dd></div>
                    <div><dt>People</dt><dd>{byPerson.length}</dd></div>
                    <div><dt>Flagged</dt><dd>{list.filter((r) => r.breakViolation || r.underHoursViolation).length}</dd></div>
                </dl>
            </section>
            {!records ? <p className="muted" role="status">Loading records</p> : list.length === 0 ? (
                <div className="card empty">No attendance records in this range.</div>
            ) : (
                <>
                    <section className="card">
                        <h2>Hours by person</h2>
                        <ul className="bars">
                            {byPerson.map((p) => (
                                <li key={p.id}><span>{p.name}</span><i><b style={{ width: `${(p.minutes / max) * 100}%` }} /></i><span>{formatMinutes(p.minutes)}</span></li>
                            ))}
                        </ul>
                    </section>
                    <section className="card">
                        <h2>All shifts</h2>
                        <div className="table-wrap tall">
                            <table>
                                <thead><tr><th>Employee</th><th>Date</th><th>In</th><th>Out</th><th>Hours</th><th>Notes</th></tr></thead>
                                <tbody>
                                    {list.map((log) => (
                                        <tr key={log.id}>
                                            <td><strong>{log.employeeName}</strong></td><td>{formatDay(log.date)}</td><td>{log.clockIn}</td>
                                            <td>{log.clockOut || "-"}</td><td>{formatMinutes(log.minutesWorked)}</td><td>{notesFor(log)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                </>
            )}
        </div>
    );
}
