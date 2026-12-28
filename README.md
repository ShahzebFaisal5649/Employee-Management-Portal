# Employee Management Portal

Attendance and leave management with separate HR and employee workspaces. React 19 and Vite, with IndexedDB as storage, so it runs as a static site with no backend.

<video src="https://github.com/ShahzebFaisal5649/Employee-Management-Portal/raw/main/Employee%20Management%20Portal%20Demo.mp4" controls width="100%"></video>

## Features
- HR: a 3D office floor showing who is working, on break, on leave or not in; staff management with departments and leave quotas; leave decisions with a note; month leave calendar; attendance reports with CSV export.
- Employees: clock in, breaks and clock out; recent shift history; leave requests (working days only, overlap checks, cancel while pending); profile and password change.

## Demo mode
The first run creates invented sample data in your browser. Use the buttons on the sign-in page, or:

| Role | Email | Password |
| --- | --- | --- |
| HR | HR@example.com | hrdemo123 |
| Employee | amara.okafor@example.com | staffdemo123 |

Passwords are stored as hashes, but all checks run in the browser. A production system needs a server to authenticate users.

## Run
```bash
npm install
npm run dev
npm run build
```
