// All day keys are local-time YYYY-MM-DD strings, so they never shift with the timezone.
export function localISO(date = new Date()) {
    const d = new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function parseISO(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
}

export function addDays(date, n) {
    const d = new Date(date);
    d.setDate(d.getDate() + n);
    return d;
}

// Weekends are not counted against a leave balance.
export function workingDays(startISO, endISO) {
    let count = 0;
    for (let d = parseISO(startISO); d <= parseISO(endISO); d = addDays(d, 1)) {
        if (d.getDay() !== 0 && d.getDay() !== 6) count++;
    }
    return count;
}

export function formatDay(value) {
    const d = /^\d{4}-/.test(value) ? parseISO(value) : new Date(value);
    return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

export function formatMinutes(minutes) {
    if (minutes == null) return "-";
    return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

export const clockText = (d) => new Date(d).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export const BREAK_LIMIT = 30;
export const SHIFT_MINUTES = 8 * 60;

export function breakMinutes(record, now = Date.now()) {
    return Math.floor((record?.breaks || []).reduce((sum, b) => sum + ((b.endRaw ?? now) - b.startRaw), 0) / 60000);
}

export function downloadCSV(filename, rows) {
    // Cells starting with = + - @ are prefixed so spreadsheets do not run them as formulas.
    const cell = (v) => {
        let s = String(v ?? "");
        if (/^[=+\-@]/.test(s)) s = `'${s}`;
        return `"${s.replaceAll('"', '""')}"`;
    };
    const blob = new Blob(["\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
