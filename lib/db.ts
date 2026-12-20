import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

// SQLite file for the prototype. For production, move to hosted Postgres (Supabase/Neon); the SQL is plain.
const DB_PATH = process.env.DB_PATH || path.join(process.cwd(), "data", "portal.db");

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL CHECK (role IN ('parent','tutor','admin')),
  email_reminders INTEGER NOT NULL DEFAULT 1,
  sms_reminders INTEGER NOT NULL DEFAULT 0,
  stripe_customer_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

-- Kids. They never log in; their parent does.
CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY,
  parent_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  grade TEXT NOT NULL,
  school TEXT,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1
);

-- A weekly small-group class slot, e.g. "Reading K-2, Mondays 3:30, 4 seats, Ms. Rivera".
CREATE TABLE IF NOT EXISTS groups (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  grades TEXT NOT NULL,
  tutor_id INTEGER REFERENCES users(id),
  weekday INTEGER NOT NULL,       -- 0=Sun
  start_min INTEGER NOT NULL,     -- minutes after midnight, center time
  duration_min INTEGER NOT NULL DEFAULT 60,
  capacity INTEGER NOT NULL DEFAULT 4,
  active INTEGER NOT NULL DEFAULT 1
);

-- One dated meeting of a group (or a one-off session with group_id NULL).
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY,
  group_id INTEGER REFERENCES groups(id),
  title TEXT NOT NULL,
  tutor_id INTEGER REFERENCES users(id),
  starts_at TEXT NOT NULL,        -- "YYYY-MM-DDTHH:MM" center time
  duration_min INTEGER NOT NULL,
  capacity INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'class' CHECK (kind IN ('class','assessment')),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','completed','cancelled')),
  UNIQUE (group_id, starts_at)
);

-- A standing weekly seat: the student is booked into every future meeting of this group.
CREATE TABLE IF NOT EXISTS enrollments (
  id INTEGER PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES groups(id),
  student_id INTEGER NOT NULL REFERENCES students(id),
  start_date TEXT NOT NULL,
  end_date TEXT,                  -- NULL = ongoing
  UNIQUE (group_id, student_id, start_date)
);

-- A student's seat in one session. Attendance and notes live here.
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES students(id),
  enrollment_id INTEGER REFERENCES enrollments(id),
  status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked','cancelled')),
  cancelled_late INTEGER NOT NULL DEFAULT 0,
  -- how this seat is paid: covered by the monthly plan, a make-up credit, a $60 drop-in, or free (assessment)
  paid_with TEXT NOT NULL DEFAULT 'plan' CHECK (paid_with IN ('plan','credit','dropin','free')),
  dropin_status TEXT CHECK (dropin_status IN ('owed','on_invoice','paid','waived')),
  stripe_item_id TEXT,
  attendance TEXT CHECK (attendance IN ('present','late','absent')),
  note_for_parent TEXT,           -- parents see this
  note_private TEXT,              -- staff only
  reminder_sent_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (session_id, student_id)
);

-- Cancel 24+ hours ahead (or the center cancels) and the child gets a make-up credit for any open seat.
CREATE TABLE IF NOT EXISTS makeup_credits (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id),
  source_booking_id INTEGER UNIQUE REFERENCES bookings(id),
  reason TEXT NOT NULL,
  expires_on TEXT NOT NULL,
  used_booking_id INTEGER REFERENCES bookings(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- What families pay for.
CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  interval TEXT NOT NULL CHECK (interval IN ('month','one_time')),
  price_cents INTEGER NOT NULL,
  sessions_per_week INTEGER,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY,
  parent_id INTEGER NOT NULL REFERENCES users(id),
  student_id INTEGER REFERENCES students(id),
  plan_id INTEGER NOT NULL REFERENCES plans(id),
  status TEXT NOT NULL CHECK (status IN ('pending','active','past_due','cancelled')),
  stripe_subscription_id TEXT UNIQUE,
  current_period_end TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  parent_id INTEGER NOT NULL REFERENCES users(id),
  amount_cents INTEGER NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('paid','failed','refunded')),
  method TEXT,
  stripe_id TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Every email/text the system sends, so staff can see what parents were told.
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  channel TEXT NOT NULL CHECK (channel IN ('email','sms')),
  to_addr TEXT NOT NULL,
  subject TEXT,
  body TEXT NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed','demo')),
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_start ON sessions(starts_at);
CREATE INDEX IF NOT EXISTS idx_bookings_student ON bookings(student_id);
CREATE INDEX IF NOT EXISTS idx_students_parent ON students(parent_id);
`;

declare global {
  // eslint-disable-next-line no-var
  var __db: DatabaseSync | undefined;
}

export function db(): DatabaseSync {
  if (!globalThis.__db) {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    const d = new DatabaseSync(DB_PATH);
    d.exec(SCHEMA);
    globalThis.__db = d;
  }
  return globalThis.__db;
}

type Param = string | number | null;
export const all = <T = any>(sql: string, ...p: Param[]) => db().prepare(sql).all(...p) as T[];
export const get = <T = any>(sql: string, ...p: Param[]) => db().prepare(sql).get(...p) as T | undefined;
export const run = (sql: string, ...p: Param[]) => db().prepare(sql).run(...p);

export function tx<T>(fn: () => T): T {
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try { const r = fn(); d.exec("COMMIT"); return r; }
  catch (e) { d.exec("ROLLBACK"); throw e; }
}

export type User = { id: number; email: string; name: string; phone: string | null; role: "parent" | "tutor" | "admin"; email_reminders: number; sms_reminders: number; stripe_customer_id: string | null };
