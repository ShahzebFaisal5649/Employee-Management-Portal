import { hashPassword } from "../utils/hashPassword";
import { localISO, parseISO, addDays, workingDays, clockText, breakMinutes, BREAK_LIMIT, SHIFT_MINUTES } from "../utils/dates";

const DB_NAME = "EmployeePortalDB";
const DB_VERSION = 1;
const STORES = ["users", "attendance", "leaves"];
export const HR_EMAIL = "HR@example.com";
export const HR_PASSWORD = "hrdemo123";
export const DEMO_EMPLOYEE_EMAIL = "amara.okafor@example.com";
export const DEMO_EMPLOYEE_PASSWORD = "staffdemo123";

let dbPromise;
export function openDB() {
    dbPromise ??= new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => { dbPromise = undefined; reject(new Error("Could not open the browser database.")); };
        request.onupgradeneeded = () => {
            for (const name of STORES) {
                if (!request.result.objectStoreNames.contains(name)) {
                    request.result.createObjectStore(name, { keyPath: "id", autoIncrement: true });
                }
            }
        };
    });
    return dbPromise;
}

// One request in its own transaction; resolves once the write is committed.
async function run(storeName, mode, action) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const request = action(tx.objectStore(storeName));
        tx.oncomplete = () => resolve(request?.result);
        tx.onerror = tx.onabort = () => reject(tx.error || new Error("Database write failed."));
    });
}

const getAll = (store) => run(store, "readonly", (s) => s.getAll());
const getOne = (store, id) => run(store, "readonly", (s) => s.get(Number(id)));
const put = (store, value) => run(store, "readwrite", (s) => s.put(value));
const add = (store, value) => run(store, "readwrite", (s) => s.add(value));
const remove = (store, id) => run(store, "readwrite", (s) => s.delete(id));

export function publicUser(user) {
    if (!user) return null;
    const rest = { ...user };
    delete rest.password;
    return rest;
}

export const getUser = async (id) => publicUser(await getOne("users", id));

async function findByEmail(email) {
    const wanted = email.trim().toLowerCase();
    return (await getAll("users")).find((u) => u.email.toLowerCase() === wanted);
}

export async function loginUser(email, password) {
    const user = await findByEmail(email);
    if (user && user.password === (await hashPassword(password))) return { success: true, user: publicUser(user) };
    return { success: false, message: "Invalid email or password." };
}

/* ---------- Setup and sample data ---------- */

const PEOPLE = [
    ["Amara Okafor", "Engineering"], ["Daniel Reyes", "Engineering"], ["Hana Sato", "Design"],
    ["Imran Qureshi", "Engineering"], ["Leila Haddad", "Finance"], ["Marek Novak", "Support"],
    ["Nadia Petrova", "Design"], ["Owen Brooks", "Support"], ["Priya Nair", "Finance"],
    ["Samuel Mensah", "Engineering"], ["Tara Lindqvist", "Sales"], ["Yusuf Demir", "Sales"],
];

async function seedSampleData() {
    const password = await hashPassword(DEMO_EMPLOYEE_PASSWORD);
    const ids = [];
    for (const [i, [name, department]] of PEOPLE.entries()) {
        const email = `${name.toLowerCase().replace(" ", ".")}@example.com`;
        ids.push({ name, id: await add("users", { name, email, password, role: "Employee", department, leaveQuota: 15 - (i % 4) * 2, sample: true }) });
    }
    const today = new Date();
    const at = (day, h, m) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime();
    const shift = (who, day, inH, inM, minutes, breakLen, open = false) => {
        const clockInRaw = at(day, inH, inM);
        const bStart = at(day, 12, 30);
        const record = {
            userId: who.id, employeeName: who.name, date: day.toDateString(), clockInRaw,
            clockIn: clockText(clockInRaw), clockOut: null, clockOutTime: null, status: "Present",
            breakViolation: breakLen > BREAK_LIMIT, underHoursViolation: false, sample: true,
            breaks: breakLen && bStart < (open ? Date.now() : Infinity)
                ? [{ startRaw: bStart, start: clockText(bStart), endRaw: bStart + breakLen * 60000, end: clockText(bStart + breakLen * 60000), durationMinutes: breakLen }]
                : [],
        };
        if (!open) {
            const out = clockInRaw + (minutes + breakLen) * 60000;
            record.clockOut = record.clockOutTime = clockText(out);
            record.minutesWorked = minutes;
            record.underHoursViolation = minutes < SHIFT_MINUTES;
        }
        return record;
    };
    for (let back = 14; back >= 1; back--) {
        const day = addDays(today, -back);
        if (day.getDay() === 0 || day.getDay() === 6) continue;
        for (const [i, who] of ids.entries()) {
            const n = i * 7 + back * 3;
            if (n % 11 === 0) continue;
            await add("attendance", shift(who, day, 8 + (n % 2), (n * 13) % 50, 470 + (n % 6) * 10, n % 13 === 0 ? 41 : 22 + (n % 8)));
        }
    }
    // Today: eight at their desks (two on a break), the rest not in.
    const nowH = today.getHours();
    for (const [i, who] of ids.slice(0, 9).entries()) {
        const inAt = Math.min(at(today, 8, 5 + i * 6), Date.now() - (i + 1) * 60000);
        const start = new Date(Math.max(inAt, at(today, 0, 1)));
        const record = shift(who, start, start.getHours(), start.getMinutes(), 0, nowH >= 14 && i % 3 === 0 ? 26 : 0, true);
        if (i === 2 || i === 6) {
            const s = Math.max(record.clockInRaw, Date.now() - (i === 2 ? 12 : 6) * 60000);
            record.breaks.push({ startRaw: s, start: clockText(s), end: null });
        }
        await add("attendance", record);
    }
    const leave = (i, from, to, reason, status) => {
        const startDate = localISO(addDays(today, from));
        const endDate = localISO(addDays(today, to));
        return add("leaves", { userId: ids[i].id, employeeName: ids[i].name, startDate, endDate, reason, status, daysRequested: workingDays(startDate, endDate), exceededQuotaLimit: false, sample: true });
    };
    await leave(10, -1, 2, "Family visit", "Approved");
    await leave(11, 0, 0, "Medical appointment", "Approved");
    await leave(1, 6, 10, "Annual leave", "Pending");
    await leave(4, 12, 13, "Moving house", "Pending");
    await leave(0, 20, 24, "Holiday", "Pending");
    await leave(0, -30, -29, "Personal errand", "Approved");
    await leave(7, 3, 4, "Conference", "Rejected");
}

export async function seedDefaultHR() {
    const users = await getAll("users");
    // Upgrade accounts saved by earlier versions with plain-text passwords.
    for (const u of users) {
        if (u.password && !u.password.startsWith("sha256:")) await put("users", { ...u, password: await hashPassword(u.password) });
    }
    if (!(await findByEmail(HR_EMAIL))) {
        await add("users", { name: "HR Manager", email: HR_EMAIL, password: await hashPassword(HR_PASSWORD), role: "HR", leaveQuota: null });
        if (!users.some((u) => u.role === "Employee")) await seedSampleData();
    }
}

export async function resetDemoData() {
    for (const store of STORES) await run(store, "readwrite", (s) => s.clear());
    await seedDefaultHR();
}

// Both the app start and React StrictMode may ask for setup; run it once.
let ready;
export const initDB = () => (ready ??= seedDefaultHR());

/* ---------- Attendance ---------- */

export async function getAttendance() {
    return (await getAll("attendance")).sort((a, b) => b.clockInRaw - a.clockInRaw);
}

export const getEmployeeAttendance = async (userId) => (await getAttendance()).filter((r) => r.userId === userId);

// An open shift wins even if it started yesterday (night shifts); otherwise today's latest.
export async function getTodayAttendance(userId) {
    const mine = await getEmployeeAttendance(userId);
    const today = new Date().toDateString();
    return mine.find((r) => !r.clockOutTime) || mine.find((r) => r.date === today) || null;
}

export async function saveAttendanceRecord(record) {
    const id = await add("attendance", record);
    return { ...record, id };
}

export const updateAttendanceRecord = (record) => put("attendance", record);

export async function getCompanyAttendanceToday() {
    const today = new Date().toDateString();
    return (await getAttendance()).filter((r) => r.date === today || !r.clockOutTime);
}

export async function getAttendanceByDateRange(startDate, endDate) {
    return (await getAttendance()).filter((r) => {
        const day = localISO(new Date(r.date));
        return day >= startDate && day <= endDate;
    });
}

export const workedSoFar = (r) =>
    r.minutesWorked ?? Math.max(0, Math.floor((Date.now() - r.clockInRaw) / 60000) - breakMinutes(r));

/* ---------- Employees ---------- */

export async function getAllEmployees() {
    return (await getAll("users")).filter((u) => u.role === "Employee").map(publicUser).sort((a, b) => a.name.localeCompare(b.name));
}

export async function addNewEmployee(data) {
    if (await findByEmail(data.email)) throw new Error("An account with this email already exists.");
    await add("users", { ...data, password: await hashPassword(data.password) });
}

// `changes.password` is optional; the stored hash is kept when it is absent.
export async function updateEmployee(changes) {
    const existing = await getOne("users", changes.id);
    if (!existing) throw new Error("This account no longer exists.");
    const clash = await findByEmail(changes.email);
    if (clash && clash.id !== existing.id) throw new Error("Another account already uses this email.");
    const next = { ...existing, ...changes };
    if (changes.password) next.password = await hashPassword(changes.password);
    await put("users", next);
    return publicUser(next);
}

export async function changePassword(userId, current, next) {
    const user = await getOne("users", userId);
    if (!user || user.password !== (await hashPassword(current))) throw new Error("Current password is not correct.");
    await put("users", { ...user, password: await hashPassword(next) });
}

export async function deleteEmployee(userId) {
    await remove("users", userId);
    for (const store of ["attendance", "leaves"]) {
        for (const row of await getAll(store)) if (row.userId === userId) await remove(store, row.id);
    }
}

/* ---------- Leave ---------- */

export const getAllLeaveRequests = async () => (await getAll("leaves")).sort((a, b) => b.id - a.id);
export const getEmployeeLeaves = async (userId) => (await getAllLeaveRequests()).filter((l) => l.userId === userId);

export async function applyForLeave(request) {
    if (request.startDate < localISO()) throw new Error("Leave cannot start in the past.");
    if (request.endDate < request.startDate) throw new Error("The end date is before the start date.");
    const days = workingDays(request.startDate, request.endDate);
    if (days === 0) throw new Error("Those dates fall on a weekend, so no leave is needed.");
    const overlap = (await getEmployeeLeaves(request.userId)).find(
        (l) => l.status !== "Rejected" && l.startDate <= request.endDate && l.endDate >= request.startDate,
    );
    if (overlap) throw new Error(`These dates overlap a ${overlap.status.toLowerCase()} request (${overlap.startDate} to ${overlap.endDate}).`);
    await add("leaves", { ...request, daysRequested: days, status: "Pending" });
}

export async function cancelLeave(leaveId, userId) {
    const leave = await getOne("leaves", leaveId);
    if (leave?.userId === userId && leave.status === "Pending") await remove("leaves", leaveId);
}

export async function updateLeaveStatus(leaveId, newStatus, note = "") {
    const leave = await getOne("leaves", leaveId);
    if (!leave || leave.status !== "Pending") return false;
    await put("leaves", { ...leave, status: newStatus, note: note.trim() });
    if (newStatus === "Approved") {
        const user = await getOne("users", leave.userId);
        if (user) {
            const days = leave.daysRequested ?? workingDays(leave.startDate, leave.endDate);
            await put("users", { ...user, leaveQuota: Math.max(0, (user.leaveQuota ?? 15) - days) });
        }
    }
    return true;
}

export const isOnLeave = (leaves, userId, iso = localISO()) =>
    leaves.some((l) => l.userId === userId && l.status === "Approved" && l.startDate <= iso && l.endDate >= iso);

export { parseISO };
