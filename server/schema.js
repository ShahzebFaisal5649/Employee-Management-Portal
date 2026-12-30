// Bump when statements are added. Every statement must be safe to run again.
export const SCHEMA_VERSION = 3;
export const SCHEMA = [
`create table if not exists meta (id int primary key, version int not null)`,
`create table if not exists orgs (
  id serial primary key, name text not null, timezone text not null default 'UTC',
  currency text not null default 'USD', work_days jsonb not null default '[1,2,3,4,5]',
  work_start text not null default '09:00', work_end text not null default '17:30',
  standard_minutes int not null default 480, break_limit int not null default 60,
  overtime_multiplier numeric not null default 1.25, created_at timestamptz not null default now())`,
`create table if not exists departments (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  name text not null, unique (org_id, name))`,
`create table if not exists users (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  email text not null unique, name text not null, password_hash text,
  role text not null default 'employee' check (role in ('owner','admin','manager','employee')),
  title text not null default '', department_id int references departments(id) on delete set null,
  manager_id int references users(id) on delete set null, phone text not null default '',
  location text not null default '', start_date date, salary numeric not null default 0,
  status text not null default 'active' check (status in ('active','invited','deactivated')),
  is_example boolean not null default false, created_at timestamptz not null default now())`,
`create index if not exists users_org on users(org_id)`,
`create table if not exists sessions (
  token_hash text primary key, user_id int not null references users(id) on delete cascade,
  expires_at timestamptz not null)`,
`create table if not exists invites (
  token_hash text primary key, user_id int not null references users(id) on delete cascade,
  expires_at timestamptz not null)`,
`create table if not exists rate_limits (key text primary key, count int not null, reset_at timestamptz not null)`,
`create table if not exists attendance (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  user_id int not null references users(id) on delete cascade, work_date date not null,
  clock_in timestamptz not null, clock_out timestamptz, note text not null default '',
  edited_by int references users(id) on delete set null)`,
`create unique index if not exists attendance_one_open on attendance(user_id) where clock_out is null`,
`create index if not exists attendance_org_date on attendance(org_id, work_date)`,
`create table if not exists breaks (
  id serial primary key, attendance_id int not null references attendance(id) on delete cascade,
  start_at timestamptz not null, end_at timestamptz)`,
`create table if not exists leave_types (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  name text not null, days_per_year numeric not null default 0, paid boolean not null default true,
  unique (org_id, name))`,
`create table if not exists leave_requests (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  user_id int not null references users(id) on delete cascade,
  type_id int not null references leave_types(id), start_date date not null, end_date date not null,
  half_day boolean not null default false, days numeric not null, reason text not null default '',
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  decided_by int references users(id) on delete set null, decided_at timestamptz,
  note text not null default '', created_at timestamptz not null default now())`,
`create table if not exists holidays (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  day date not null, name text not null, unique (org_id, day))`,
`create table if not exists shifts (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  user_id int not null references users(id) on delete cascade, day date not null,
  start_time text not null, end_time text not null, label text not null default '',
  published boolean not null default false)`,
`create index if not exists shifts_org_day on shifts(org_id, day)`,
`create table if not exists payroll_runs (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  period text not null, status text not null default 'draft' check (status in ('draft','final')),
  created_at timestamptz not null default now(), finalised_at timestamptz, unique (org_id, period))`,
`create table if not exists payslips (
  id serial primary key, run_id int not null references payroll_runs(id) on delete cascade,
  org_id int not null references orgs(id) on delete cascade,
  user_id int not null references users(id) on delete cascade,
  base numeric not null, working_days int not null, unpaid_days numeric not null,
  unpaid_deduction numeric not null, overtime_minutes int not null, overtime_pay numeric not null,
  adjustments jsonb not null default '[]', net numeric not null)`,
`create table if not exists documents (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  owner_id int references users(id) on delete cascade, title text not null,
  category text not null default 'Policy', filename text not null, mime text not null,
  size int not null, data text not null, needs_ack boolean not null default false,
  uploaded_by int references users(id) on delete set null,
  created_at timestamptz not null default now())`,
`create table if not exists document_acks (
  document_id int not null references documents(id) on delete cascade,
  user_id int not null references users(id) on delete cascade,
  at timestamptz not null default now(), primary key (document_id, user_id))`,
`create table if not exists announcements (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  author_id int references users(id) on delete set null, title text not null, body text not null,
  pinned boolean not null default false, is_example boolean not null default false,
  created_at timestamptz not null default now())`,
`create table if not exists notifications (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  user_id int not null references users(id) on delete cascade, title text not null,
  body text not null default '', link text not null default '', read_at timestamptz,
  created_at timestamptz not null default now())`,
`create index if not exists notifications_user on notifications(user_id, id desc)`,
`create table if not exists audit (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  actor_id int references users(id) on delete set null, action text not null,
  at timestamptz not null default now())`,
// Version 2: expenses, time corrections, shift cover, checklists and equipment.
`create table if not exists expenses (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  user_id int not null references users(id) on delete cascade, spent_on date not null,
  category text not null, amount numeric not null, description text not null,
  receipt_name text not null default '', receipt_mime text not null default '', receipt_data text not null default '',
  status text not null default 'pending' check (status in ('pending','approved','rejected','paid','cancelled')),
  decided_by int references users(id) on delete set null, note text not null default '',
  run_id int references payroll_runs(id) on delete set null, created_at timestamptz not null default now())`,
`create index if not exists expenses_org on expenses(org_id, status)`,
`create table if not exists time_requests (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  user_id int not null references users(id) on delete cascade, entry_id int references attendance(id) on delete set null,
  work_date date not null, start_time text not null, end_time text not null, break_minutes int not null default 0,
  reason text not null, status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  decided_by int references users(id) on delete set null, note text not null default '',
  created_at timestamptz not null default now())`,
`create table if not exists shift_swaps (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  shift_id int not null references shifts(id) on delete cascade,
  from_user int not null references users(id) on delete cascade,
  to_user int references users(id) on delete cascade, reason text not null default '',
  status text not null default 'open' check (status in ('open','accepted','approved','declined','cancelled')),
  decided_by int references users(id) on delete set null, created_at timestamptz not null default now())`,
`create table if not exists tasks (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  subject_id int not null references users(id) on delete cascade,
  assignee_id int references users(id) on delete set null, list text not null, title text not null,
  due date, done_at timestamptz, done_by int references users(id) on delete set null,
  created_by int references users(id) on delete set null, created_at timestamptz not null default now())`,
`create table if not exists assets (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  tag text not null, kind text not null, name text not null, serial_no text not null default '',
  holder_id int references users(id) on delete set null,
  status text not null default 'available' check (status in ('available','assigned','repair','retired')),
  received_at timestamptz, fault text not null default '', is_example boolean not null default false,
  created_at timestamptz not null default now(), unique (org_id, tag))`,
`create table if not exists asset_events (
  id serial primary key, org_id int not null references orgs(id) on delete cascade,
  asset_id int not null references assets(id) on delete cascade, what text not null,
  at timestamptz not null default now())`,
`alter table users add column if not exists recovery_hash text`,
];
