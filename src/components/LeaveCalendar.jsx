import { useState } from "react";
import { localISO, addDays } from "../utils/dates";

// Month grid of approved and pending leave.
export default function LeaveCalendar({ leaves }) {
    const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
    const first = addDays(month, -((month.getDay() + 6) % 7));
    const cells = Array.from({ length: 42 }, (_, i) => addDays(first, i));
    const shift = (n) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

    return (
        <section className="card">
            <div className="page-head">
                <h2>{month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</h2>
                <div className="actions tight">
                    <button className="btn ghost small" onClick={() => shift(-1)} aria-label="Previous month">Prev</button>
                    <button className="btn ghost small" onClick={() => shift(1)} aria-label="Next month">Next</button>
                </div>
            </div>
            <div className="calendar">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <b key={d}>{d}</b>)}
                {cells.map((day) => {
                    const iso = localISO(day);
                    const weekend = day.getDay() === 0 || day.getDay() === 6;
                    const away = weekend ? [] : leaves.filter((l) => l.status !== "Rejected" && l.startDate <= iso && l.endDate >= iso);
                    return (
                        <div key={iso} className={`day${day.getMonth() !== month.getMonth() ? " other" : ""}${weekend ? " weekend" : ""}${iso === localISO() ? " today" : ""}`}>
                            <span>{day.getDate()}</span>
                            {away.map((l) => (
                                <em key={l.id} className={l.status === "Approved" ? "ok" : "warn"} title={`${l.employeeName} (${l.status})`}>{l.employeeName.split(" ")[0]}</em>
                            ))}
                        </div>
                    );
                })}
            </div>
            <p className="muted">Green is approved, amber is waiting for a decision.</p>
        </section>
    );
}
