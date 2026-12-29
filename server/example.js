// Fills an empty workspace with fictional colleagues so every screen has something to show.
// Everything it creates is flagged and can be removed again.
import { fail, audit } from "./lib.js";
import { addDays, dayInZone, weekStart, weekday, zonedToUtc } from "../shared/time.js";
import { CHECKLISTS } from "../shared/rules.js";

const PEOPLE = [
  ["Amara Okafor", "Engineering", "Engineering lead", 98000, "manager"], ["Daniel Reyes", "Engineering", "Backend engineer", 86000],
  ["Imran Qureshi", "Engineering", "Frontend engineer", 82000], ["Samuel Mensah", "Engineering", "Platform engineer", 90000],
  ["Mei Tanaka", "Engineering", "QA engineer", 70000], ["Hana Sato", "Design", "Design lead", 88000, "manager"],
  ["Nadia Petrova", "Design", "Product designer", 76000], ["Luca Bianchi", "Design", "Brand designer", 68000],
  ["Leila Haddad", "Finance", "Finance manager", 92000, "manager"], ["Priya Nair", "Finance", "Payroll analyst", 64000],
  ["Marek Novak", "Support", "Support lead", 66000, "manager"], ["Owen Brooks", "Support", "Support specialist", 48000],
  ["Sofia Alvarez", "Support", "Support specialist", 47000], ["Tara Lindqvist", "Sales", "Sales manager", 84000, "manager"],
  ["Yusuf Demir", "Sales", "Account executive", 62000], ["Grace Kim", "Sales", "Account executive", 61000],
];

export async function addExample(q, org, me) {
  if ((await q("select 1 from users where org_id=$1 and is_example limit 1", [org.id])).length) fail(409, "Example data is already in this workspace.");
  const today = dayInZone(new Date(), org.timezone);
  const depts = {};
  for (const name of ["Engineering", "Design", "Finance", "Support", "Sales"]) {
    const [row] = await q("insert into departments (org_id, name) values ($1,$2) on conflict (org_id, name) do update set name=excluded.name returning id", [org.id, name]);
    depts[name] = row.id;
  }
  const people = [];
  const leads = {};
  for (const [i, [name, dept, title, salary, role = "employee"]] of PEOPLE.entries()) {
    const email = `${name.toLowerCase().replace(" ", ".")}.${org.id}@example.com`;
    const [u] = await q(
      `insert into users (org_id, email, name, role, title, department_id, manager_id, salary, start_date, location, is_example)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true) returning id`,
      [org.id, email, name, role, title, depts[dept], role === "manager" ? me.id : leads[dept], salary,
        addDays(today, -200 - ((i * 97) % 900)), i % 4 === 3 ? "Remote" : "Head office"]);
    if (role === "manager") leads[dept] = u.id;
    people.push({ id: u.id, i });
  }

  const types = await q("select * from leave_types where org_id=$1 order by id", [org.id]);
  const paid = types.filter((t) => t.paid);
  const workDay = (d) => org.work_days.includes(weekday(d));
  const nextWork = (d) => { while (!workDay(d)) d = addDays(d, 1); return d; };
  const leave = async (p, offset, length, reason, status, type = paid[0] || types[0]) => {
    const start = nextWork(addDays(today, offset));
    let end = start;
    for (let n = 1; n < length; n++) end = nextWork(addDays(end, 1));
    await q(`insert into leave_requests (org_id, user_id, type_id, start_date, end_date, days, reason, status, decided_by, decided_at)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [org.id, people[p].id, type.id, start, end, length, reason, status, status === "pending" ? null : me.id, status === "pending" ? null : new Date().toISOString()]);
  };
  const sick = paid[1] || paid[0] || types[0];
  await leave(14, 0, 3, "Family visit", "approved");
  await leave(12, 0, 1, "Flu", "approved", sick);
  await leave(1, 8, 4, "Holiday", "pending");
  await leave(9, 14, 2, "Moving house", "pending");
  await leave(6, 21, 5, "Trip", "pending");
  await leave(2, 6, 2, "Wedding", "approved");
  await leave(0, -24, 3, "Personal time", "approved");
  await leave(7, 10, 1, "Appointment", "rejected");

  // Six weeks of history, then today: most people in, two on a break, a few not in.
  const now = Date.now();
  const insert = async (p, day, startMin, minutes, pause, open = false, onBreak = false) => {
    const at = (m) => zonedToUtc(day, `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`, org.timezone).getTime();
    let start = at(startMin);
    if (open) {
      start = Math.min(start, now - (25 + p.i * 6) * 60000);
      // Looked at late in the day, people appear part way through a later shift, not after 13 hours.
      if (now - start > 8 * 3600000) start = now - (180 + p.i * 11) * 60000;
    }
    const [row] = await q("insert into attendance (org_id, user_id, work_date, clock_in, clock_out) values ($1,$2,$3,$4,$5) returning id",
      [org.id, p.id, day, new Date(start).toISOString(), open ? null : new Date(start + (minutes + pause) * 60000).toISOString()]);
    if (onBreak) {
      await q("insert into breaks (attendance_id, start_at) values ($1,$2)", [row.id, new Date(now - (6 + p.i) * 60000).toISOString()]);
    } else if (pause && (!open || start + 210 * 60000 + pause * 60000 < now)) {
      await q("insert into breaks (attendance_id, start_at, end_at) values ($1,$2,$3)",
        [row.id, new Date(start + 210 * 60000).toISOString(), new Date(start + (210 + pause) * 60000).toISOString()]);
    }
  };
  const offToday = new Set((await q("select user_id from leave_requests where org_id=$1 and status='approved' and start_date<=$2 and end_date>=$2", [org.id, today])).map((r) => r.user_id));
  for (let back = 42; back >= 1; back--) {
    const day = addDays(today, -back);
    if (!workDay(day)) continue;
    for (const p of people) {
      const n = p.i * 7 + back * 3;
      if (n % 13 === 0) continue;
      await insert(p, day, 510 + ((n * 13) % 75), 440 + (n % 9) * 12, 30 + (n % 20));
    }
  }
  for (const p of people) {
    if (offToday.has(p.id) || p.i === 4 || p.i === 15) continue;
    await insert(p, today, 505 + p.i * 4, 0, 30, true, p.i === 2 || p.i === 11);
  }

  const monday = weekStart(today);
  for (const week of [0, 7]) {
    for (let d = 0; d < 7; d++) {
      const day = addDays(monday, week + d);
      if (!workDay(day)) continue;
      for (const p of people) {
        const early = p.i % 3 === 0;
        await q(`insert into shifts (org_id, user_id, day, start_time, end_time, label, published)
                 select $1,$2,$3,$4,$5,$6,$7 where not exists (select 1 from leave_requests where user_id=$2 and status='approved' and $3::date between start_date and end_date)`,
          [org.id, p.id, day, early ? "08:00" : "09:00", early ? "16:30" : "17:30", p.i >= 10 && p.i <= 12 ? "Support desk" : "", week === 0]);
      }
    }
  }
  const year = today.slice(0, 4);
  for (const [day, name] of [[`${year}-01-01`, "New Year's Day"], [`${year}-05-01`, "Labour Day"], [`${Number(year) + 1}-01-01`, "New Year's Day"]]) {
    await q("insert into holidays (org_id, day, name) values ($1,$2,$3) on conflict (org_id, day) do nothing", [org.id, day, name]);
  }
  for (const [title, body, pinned] of [
    ["Quarterly planning on Thursday", "We will meet in the main meeting room at 10:00. Bring the two things your team most wants to finish next quarter.", true],
    ["New break area is open", "The lounge by the kitchen is ready. Please keep calls to the meeting room so it stays a quiet place to rest.", false],
    ["Submit timesheet corrections by Friday", "If a clock in or out is missing this month, ask your manager to correct it before payroll is calculated.", false],
  ]) {
    await q("insert into announcements (org_id, author_id, title, body, pinned, is_example) values ($1,$2,$3,$4,$5,true)", [org.id, me.id, title, body, pinned]);
  }
  // Expense claims, a correction, shift cover, checklists and equipment.
  const person = (i) => people[i].id;
  for (const [i, back, category, amount, description, status] of [
    [1, 3, "Travel", 42.8, "Train to the client workshop and back", "pending"],
    [6, 5, "Equipment", 129, "Drawing tablet nibs and a stylus stand", "pending"],
    [14, 9, "Meals", 68.4, "Lunch with the account team after the review", "approved"],
    [2, 12, "Training", 240, "Accessibility course fee", "approved"],
    [11, 30, "Travel", 18.5, "Parking for the off-site support day", "paid"],
  ]) {
    await q("insert into expenses (org_id, user_id, spent_on, category, amount, description, status, decided_by) values ($1,$2,$3,$4,$5,$6,$7,$8)",
      [org.id, person(i), addDays(today, -back), category, amount, description, status, status === "pending" ? null : me.id]);
  }
  let fix = addDays(today, -2);
  while (!workDay(fix)) fix = addDays(fix, -1);
  await q("insert into time_requests (org_id, user_id, work_date, start_time, end_time, break_minutes, reason) values ($1,$2,$3,'08:45','17:40',35,'I forgot to clock out before the fire drill')", [org.id, person(3), fix]);

  const ahead = await q("select s.id, s.user_id from shifts s join users u on u.id=s.user_id where s.org_id=$1 and u.is_example and s.published and s.day > $2 order by s.day, s.id limit 40", [org.id, today]);
  // A Saturday shift, when nobody else is rostered, so that signing off the swap always works.
  const [saturday] = await q("insert into shifts (org_id, user_id, day, start_time, end_time, label, published) values ($1,$2,$3,'10:00','14:00','Support desk',true) returning id",
    [org.id, person(11), addDays(monday, 12)]);
  await q("insert into shift_swaps (org_id, shift_id, from_user, to_user, reason, status) values ($1,$2,$3,$4,'Dentist in the morning','accepted')",
    [org.id, saturday.id, person(11), person(12)]);
  if (ahead[7]) await q("insert into shift_swaps (org_id, shift_id, from_user, reason) values ($1,$2,$3,'School event, can anyone take this one?')", [org.id, ahead[7].id, ahead[7].user_id]);

  for (const [list, i, done] of [["Onboarding", 4, 3], ["Onboarding", 15, 1]]) {
    for (const [n, [title, by, offset]] of CHECKLISTS[list].entries()) {
      const assignee = by === "self" ? person(i) : me.id;
      await q("insert into tasks (org_id, subject_id, assignee_id, list, title, due, done_at, done_by, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [org.id, person(i), assignee, list, title, addDays(today, offset + 2), n < done ? new Date().toISOString() : null, n < done ? assignee : null, me.id]);
    }
  }

  let number = 100;
  for (const [kind, name, holder, status, fault = ""] of [
    ["Laptop", "14 inch developer laptop", 1, "assigned"], ["Laptop", "14 inch developer laptop", 2, "assigned"], ["Laptop", "Design laptop 16 inch", 6, "assigned"],
    ["Monitor", "27 inch monitor", 3, "assigned"], ["Phone", "Support desk phone", 11, "assigned", "Handset crackles on long calls"], ["Headset", "Wireless headset", 12, "assigned"],
    ["Access card", "Building access card", 15, "assigned"], ["Key", "Server room key", 0, "assigned"],
    ["Laptop", "Spare laptop", null, "available"], ["Monitor", "24 inch monitor", null, "available"], ["Headset", "Wired headset", null, "available"], ["Phone", "Test handset", null, "repair", "Battery swelling"],
  ]) {
    number += 1;
    const [row] = await q("insert into assets (org_id, tag, kind, name, serial_no, holder_id, status, received_at, fault, is_example) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,true) on conflict (org_id, tag) do nothing returning id",
      [org.id, `EQ-${number}`, kind, name, `SN${org.id}${number}X`, holder === null ? null : person(holder), status, holder === null || holder === 15 ? null : new Date().toISOString(), fault]);
    if (row) await q("insert into asset_events (org_id, asset_id, what) values ($1,$2,'Added to the register')", [org.id, row.id]);
  }

  await audit(q, me, `${me.name} added example data`);
  return { people: people.length };
}

export async function removeExample(q, me) {
  await q("delete from assets where org_id=$1 and is_example", [me.org_id]);
  await q("update assets set holder_id=null, received_at=null, status='available' where org_id=$1 and status='assigned' and holder_id in (select id from users where org_id=$1 and is_example)", [me.org_id]);
  const rows = await q("delete from users where org_id=$1 and is_example returning id", [me.org_id]);
  await q("delete from announcements where org_id=$1 and is_example", [me.org_id]);
  await q("delete from payroll_runs r where org_id=$1 and not exists (select 1 from payslips p where p.run_id=r.id)", [me.org_id]);
  await q("delete from departments d where org_id=$1 and not exists (select 1 from users u where u.department_id=d.id) and name in ('Engineering','Design','Finance','Support','Sales')", [me.org_id]);
  await audit(q, me, `${me.name} removed example data`);
  return { removed: rows.length };
}
