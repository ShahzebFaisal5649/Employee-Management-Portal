# Floorline

Attendance, leave, scheduling and payroll for a small or mid-sized company, drawn on a 3D floor plan of the office.

## What it does
- **Workspaces and accounts.** Company sign-up, invite links that set a password once, four roles (owner, admin, manager, employee), deactivation and an activity log.
- **Office floor.** A three.js office with desks by department, meeting room and lounge. It shows who is working, on a break, on leave or not in, with camera views, search and desk selection.
- **Time.** Clock in, breaks and clock out with a live timer, recovery of a forgotten clock out, a weekly timesheet, corrections and CSV export.
- **Leave.** Editable leave types, balances in working days that skip holidays, half days, overlap checks, approvals and a team calendar.
- **Schedule.** Draft and publish shifts, copy the previous week, approved leave respected.
- **Payroll.** Monthly drafts with pro-rata pay, unpaid leave and overtime, adjustments, finalise and lock, PDF payslips and CSV. Income tax is not calculated; add it as an adjustment.
- **Also.** Dashboard, people directory and profiles, documents with acknowledgements, announcements, notifications, reports with a 3D hours chart, command palette (Ctrl+K), light and dark themes.

## Stack
React 19, React Router, three.js 0.180, Vite. The API is a single Node function (`api/index.js`) over Postgres.

## Run locally
```bash
npm install
npm run dev      # http://localhost:5173, uses an in-memory PGlite database
npm test         # business rules and API tests
npm run build && npm start   # production build and API on http://localhost:5000
```
Set `DATABASE_URL` to use a real Postgres database. Set `PGLITE_DIR` to keep the local database between restarts.

## Deploy
On Vercel, connect a Postgres database so that `DATABASE_URL` is set, then deploy. All tables are created in the `hr` schema on the first request, and the step is safe to repeat.

## Security
Passwords are hashed with scrypt. Sessions are random tokens in HttpOnly cookies, stored hashed. State-changing requests require a custom header, sign-in is rate limited, every query is scoped to the caller's workspace and role, and salaries are visible only to admins and their owner.
