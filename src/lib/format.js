export const fmtDay = (day, opts = { weekday: "short", day: "numeric", month: "short" }) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", ...opts });
export const fmtDate = (day) => fmtDay(day, { day: "numeric", month: "short", year: "numeric" });
export const fmtRange = (a, b) => (a === b ? fmtDay(a) : `${fmtDay(a)} to ${fmtDay(b)}`);
export const fmtTime = (iso, timeZone) => (iso ? new Date(iso).toLocaleTimeString("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" }) : "");
export const fmtMinutes = (m) => `${Math.floor(m / 60)}h ${String(Math.floor(m % 60)).padStart(2, "0")}m`;
export const fmtMoney = (n, currency) => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(n);
export const fmtMonth = (period) => fmtDay(`${period}-01`, { month: "long", year: "numeric" });
export const initials = (name = "") => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
export const ago = (iso) => {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};
export const STATE = {
  in: { label: "Working", color: "var(--s-in)" },
  break: { label: "On break", color: "var(--s-break)" },
  done: { label: "Finished", color: "var(--s-done)" },
  leave: { label: "On leave", color: "var(--s-leave)" },
  out: { label: "Not in", color: "var(--s-out)" },
};
export const ROLE = { owner: "Owner", admin: "Admin", manager: "Manager", employee: "Employee" };
export const isAdmin = (u) => u.role === "owner" || u.role === "admin";
export const isPlanner = (u) => isAdmin(u) || u.role === "manager";

export const toBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(",")[1]);
  reader.onerror = () => reject(new Error("Could not read that file."));
  reader.readAsDataURL(file);
});

export function downloadBlob(filename, blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function downloadCSV(filename, rows) {
  // Cells that a spreadsheet would run as a formula are prefixed with a quote.
  const cell = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
    return `"${s.replaceAll('"', '""')}"`;
  };
  downloadBlob(filename, new Blob(["\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
}
