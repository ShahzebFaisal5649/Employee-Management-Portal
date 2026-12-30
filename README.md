# Floorline

Attendance, leave, scheduling, expenses, equipment and payroll for a small or mid-sized company, drawn on a 3D floor plan of the office.

![The landing page](docs/screenshots/landing.jpg)

## What it does
- **Workspaces and accounts.** Company sign-up, invite links that set a password once, four roles (owner, admin, manager, employee), password reset with a one-time recovery code, deactivation and an activity log.
- **Office floor.** A three.js office with desks by department, painted walkways, meeting room, lounge, reception with a punch terminal and a wall clock showing the current time. It shows who is working, on a break, on leave or not in, with camera views, search and desk selection.
- **Time.** Clock in, breaks and clock out with a split-flap timer, recovery of a forgotten clock out, a weekly timesheet, manual corrections and CSV export.
- **Time correction requests.** Staff ask for a missed or wrong clock time to be fixed; their manager approves and the timesheet updates.
- **Leave.** Editable leave types, balances in working days that skip holidays, half days, overlap checks, approvals and a team calendar.
- **Schedule.** Draft and publish shifts (including night shifts), copy the previous week, approved leave respected.
- **Shift cover.** Offer a published shift to one colleague or to anyone; once someone accepts, a manager signs it off and the rota changes hands.
- **Expenses.** Claims with a receipt, approval by the manager, and automatic reimbursement in the next payroll run (or marked as paid outside payroll).
- **Equipment.** A register of laptops, cards, keys and other kit, shown as 3D lockers. Hand out, confirm receipt, report faults, send to repair, retire.
- **Checklists.** Onboarding and offboarding templates that give each task an owner and a due date, plus one-off tasks.
- **Payroll.** Monthly drafts with pro-rata pay, unpaid leave, overtime and approved expense claims, adjustments, finalise and lock, PDF payslips and CSV. Income tax is not calculated; add it as an adjustment.
- **Also.** Dashboard with a "Needs you" list, people directory and profiles, documents with acknowledgements, announcements, notifications, reports with a 3D hours chart, command palette (Ctrl+K), dark and light themes.

![Equipment lockers](docs/screenshots/equipment.jpg)

## Stack
React 19, React Router, three.js 0.180, Vite, Barlow fonts. The API is a single Node function (`api/index.js`) over Postgres.

## Run locally
```bash
npm install
npm run dev      # http://localhost:5173, uses an in-memory PGlite database
npm test         # business rules, API, workflow and permission tests
npm run build && npm start   # production build and API on http://localhost:5000
```

## Configuration
| Variable | Purpose |
|---|---|
| `DATABASE_URL` (or `POSTGRES_URL`) | Postgres connection. Required in production. |
| `PGLITE_DIR` | Local only: keep the embedded database between restarts. |
| `PORT` | Port for `npm start`, default 5000. |

## Deploy
On Vercel, connect a Postgres database so that `DATABASE_URL` is set, then deploy. All tables are created in the `hr` schema on the first request. Schema changes so far only add tables and one nullable column (`users.recovery_hash`), and the step is safe to repeat. Without a database the site still loads and says that accounts are not available.

## Security
Passwords are hashed with scrypt. Recovery codes are random, stored hashed and replaced after each use. Sessions are random tokens in HttpOnly cookies, stored hashed. State-changing requests require a custom header, sign-in is rate limited, every query is scoped to the caller's workspace and role, salaries are visible only to admins and their owner, and receipts only to their owner, that person's manager and admins.

## Limits
- No email is sent: invite links are copied and sent by hand. A forgotten password is reset with the recovery code shown when the account was set up (or made later under Your account); without it, an admin creates a new sign-in link.
- Income tax and statutory contributions are not calculated, and no money is moved.
- Files are stored in the database: documents up to 2 MB each (100 MB per workspace), receipts up to 1 MB each (100 MB per workspace).
- Screens refresh by polling, not instantly.

Full documentation: [docs/Floorline-Documentation.pdf](docs/Floorline-Documentation.pdf).
