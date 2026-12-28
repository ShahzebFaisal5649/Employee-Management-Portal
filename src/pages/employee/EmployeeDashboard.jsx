import { useState, useEffect, useCallback } from "react";
import useUserContext from "../../hooks/useUserContext";
import { getTodayAttendance, getEmployeeAttendance, saveAttendanceRecord, updateAttendanceRecord, workedSoFar } from "../../services/db";
import { clockText, formatDay, formatMinutes, breakMinutes, BREAK_LIMIT, SHIFT_MINUTES, addDays, localISO } from "../../utils/dates";

const closeBreak = (breaks) => breaks.map((b) => (b.end === null
    ? { ...b, end: clockText(Date.now()), endRaw: Date.now(), durationMinutes: Math.floor((Date.now() - b.startRaw) / 60000) }
    : b));

export default function EmployeeDashboard() {
    const { currentUser } = useUserContext();
    const [record, setRecord] = useState(null);
    const [history, setHistory] = useState([]);
    const [loading, setLoading] = useState(true);
    const [fresh, setFresh] = useState(false);
    const [busy, setBusy] = useState(false);
    const [, tick] = useState(0);

    const load = useCallback(async () => {
        setRecord(await getTodayAttendance(currentUser.id));
        setHistory(await getEmployeeAttendance(currentUser.id));
        setLoading(false);
    }, [currentUser.id]);

    useEffect(() => { load(); }, [load]);
    useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 15000); return () => clearInterval(t); }, []);

    // Each action saves a new copy, then reloads; the flag stops double clicks.
    const act = async (fn) => {
        if (busy) return;
        setBusy(true);
        try { await fn(); await load(); } finally { setBusy(false); }
    };

    const clockIn = () => act(async () => {
        setFresh(false);
        const now = Date.now();
        await saveAttendanceRecord({
            userId: currentUser.id, employeeName: currentUser.name, date: new Date(now).toDateString(),
            clockInRaw: now, clockIn: clockText(now), clockOut: null, clockOutTime: null,
            status: "Present", breakViolation: false, underHoursViolation: false, breaks: [],
        });
    });
    const startBreak = () => act(() => updateAttendanceRecord({ ...record, breaks: [...record.breaks, { startRaw: Date.now(), start: clockText(Date.now()), end: null }] }));
    // The 30 minute limit applies to all breaks in a shift added together.
    const endBreak = () => act(() => {
        const next = { ...record, breaks: closeBreak(record.breaks) };
        next.breakViolation = breakMinutes(next) > BREAK_LIMIT;
        return updateAttendanceRecord(next);
    });
    const clockOut = () => act(() => {
        const next = { ...record, breaks: closeBreak(record.breaks) };
        next.clockOut = next.clockOutTime = clockText(Date.now());
        next.minutesWorked = Math.max(0, Math.floor((Date.now() - next.clockInRaw) / 60000) - breakMinutes(next));
        next.breakViolation = breakMinutes(next) > BREAK_LIMIT;
        next.underHoursViolation = next.minutesWorked < SHIFT_MINUTES;
        return updateAttendanceRecord(next);
    });

    if (loading) return <p className="muted" role="status">Loading your shift</p>;

    const shown = fresh ? null : record;
    const onBreak = shown?.breaks.some((b) => b.end === null);
    const worked = shown ? workedSoFar(shown) : 0;
    const rested = shown ? breakMinutes(shown) : 0;
    const weekStart = localISO(addDays(new Date(), -6));
    const week = history.filter((r) => localISO(new Date(r.date)) >= weekStart);

    return (
        <div className="stack">
            <div className="page-head">
                <div><h1>Attendance</h1><p className="muted">A full shift is 8 hours of work, with up to {BREAK_LIMIT} minutes of break.</p></div>
            </div>

            <section className="card clock">
                {!shown ? (
                    <>
                        <p>You have not clocked in yet.</p>
                        <button className="btn" onClick={clockIn} disabled={busy}>Clock in</button>
                    </>
                ) : (
                    <>
                        <p className="big" aria-live="polite">{formatMinutes(worked)}</p>
                        <p className="muted">worked {shown.clockOut ? "in this shift" : onBreak ? "so far, on a break now" : "so far"}</p>
                        <div className="meter" role="progressbar" aria-label="Progress towards 8 hours" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round((worked / SHIFT_MINUTES) * 100))}>
                            <b style={{ width: `${Math.min(100, (worked / SHIFT_MINUTES) * 100)}%` }} />
                        </div>
                        <dl className="figures">
                            <div><dt>Started</dt><dd>{shown.clockIn}</dd></div>
                            <div><dt>Ended</dt><dd>{shown.clockOut || "Active"}</dd></div>
                            <div><dt>Break used</dt><dd className={rested > BREAK_LIMIT ? "over" : ""}>{rested}m</dd></div>
                        </dl>
                        {rested > BREAK_LIMIT && <p className="note bad">You are {rested - BREAK_LIMIT} minutes over the break limit. HR can see this.</p>}
                        {shown.underHoursViolation && <p className="note warning">This shift was under 8 hours.</p>}
                        <div className="actions">
                            {!shown.clockOut ? (
                                <>
                                    {onBreak
                                        ? <button className="btn" onClick={endBreak} disabled={busy}>Return from break</button>
                                        : <button className="btn ghost" onClick={startBreak} disabled={busy}>Take a break</button>}
                                    <button className="btn danger" onClick={clockOut} disabled={busy}>Clock out</button>
                                </>
                            ) : (
                                <button className="btn ghost" onClick={() => setFresh(true)}>Start another shift</button>
                            )}
                        </div>
                        {shown.breaks.length > 0 && (
                            <ul className="rows">
                                {shown.breaks.map((b, i) => <li key={i}><span>Break {i + 1}</span><span>{b.start} to {b.end || "now"}</span></li>)}
                            </ul>
                        )}
                    </>
                )}
            </section>

            <section className="card">
                <h2>Your recent shifts</h2>
                <p className="muted">{formatMinutes(week.reduce((s, r) => s + workedSoFar(r), 0))} in the last 7 days</p>
                {history.length === 0 ? <p className="empty">No shifts yet.</p> : (
                    <div className="table-wrap tall">
                        <table>
                            <thead><tr><th>Date</th><th>In</th><th>Out</th><th>Worked</th></tr></thead>
                            <tbody>{history.slice(0, 15).map((r) => <tr key={r.id}><td>{formatDay(r.date)}</td><td>{r.clockIn}</td><td>{r.clockOut || "-"}</td><td>{formatMinutes(workedSoFar(r))}</td></tr>)}</tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}
