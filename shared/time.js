// Date helpers shared by the server and the browser. A "day" is always a YYYY-MM-DD
// string in the workspace's time zone, so it never shifts with the viewer's clock.

export const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s;

export function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const weekday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();

// Monday of the week that contains `day`.
export const weekStart = (day) => addDays(day, -((weekday(day) + 6) % 7));

export function daysBetween(from, to) {
  const out = [];
  for (let d = from; d <= to && out.length < 800; d = addDays(d, 1)) out.push(d);
  return out;
}

export const monthRange = (period) => {
  const [y, m] = period.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${period}-01`, `${period}-${String(last).padStart(2, "0")}`];
};

const parts = (date, timeZone) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(date).map((p) => [p.type, p.value]),
  );

export const dayInZone = (date, timeZone) => {
  const p = parts(new Date(date), timeZone);
  return `${p.year}-${p.month}-${p.day}`;
};

export const timeInZone = (date, timeZone) => {
  const p = parts(new Date(date), timeZone);
  return `${p.hour}:${p.minute}`;
};

// The instant at which a wall clock in `timeZone` shows `day` `hhmm`.
export function zonedToUtc(day, hhmm, timeZone) {
  const wall = Date.parse(`${day}T${hhmm}:00Z`);
  let guess = wall;
  for (let i = 0; i < 2; i++) {
    const p = parts(new Date(guess), timeZone);
    const shown = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`);
    guess += wall - shown;
  }
  return new Date(guess);
}

export const isTimeZone = (tz) => {
  if (typeof tz !== "string" || !tz) return false;
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; }
};

export const niceDay = (day) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const niceMonth = (period) =>
  new Date(`${period}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
