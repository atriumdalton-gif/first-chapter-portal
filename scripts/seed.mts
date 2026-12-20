// Demo data: `npm run seed` (wipes data/portal.db first). Everyone's password is demo1234.
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";

const dbPath = process.env.DB_PATH || path.join(process.cwd(), "data", "portal.db");
for (const f of [dbPath, dbPath + "-wal", dbPath + "-shm"]) fs.rmSync(f, { force: true });
const { run } = await import("../lib/db.ts");

const TZ = process.env.CENTER_TZ || "America/Chicago";
const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
const today = `${p.year}-${p.month}-${p.day}`;
const addDays = (d: string, n: number) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
const wd = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd)).getUTCDay(); };
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

const hash = bcrypt.hashSync("demo1234", 10);
const user = (email: string, name: string, role: string, phone: string | null = null) =>
  Number(run("INSERT INTO users (email, password_hash, name, phone, role, sms_reminders) VALUES (?,?,?,?,?,?)", email, hash, name, phone, role, phone ? 1 : 0).lastInsertRowid);

const owner = user("admin@demo.test", "Ms. Morgan", "admin", "713-555-0101");
const rivera = user("tutor@demo.test", "Ms. Rivera", "tutor", "713-555-0102");
const patel = user("tutor2@demo.test", "Mr. Patel", "tutor", "713-555-0103");

// Weekly small groups, after school Mon-Thu plus Saturday morning (GUESS at a starting timetable)
const G: [string, string, string, number, number, number, number][] = [
  // title, subject, grades, tutor, weekday, start, capacity
  ["Reading Builders", "Reading", "K-2", owner, 1, 15 * 60 + 30, 4],
  ["Math Foundations", "Math", "3-5", owner, 1, 16 * 60 + 45, 4],
  ["Reading Builders", "Reading", "3-5", rivera, 2, 15 * 60 + 30, 4],
  ["Math Foundations", "Math", "K-2", rivera, 2, 16 * 60 + 45, 4],
  ["STAAR Prep: Reading & Math", "Test prep", "3-5", owner, 3, 16 * 60, 5],
  ["Reading Builders", "Reading", "K-2", patel, 4, 15 * 60 + 30, 4],
  ["Math Foundations", "Math", "3-5", patel, 4, 16 * 60 + 45, 4],
  ["Saturday Reading & Math", "Reading", "K-5", owner, 6, 10 * 60, 5],
];
const groups = G.map(([t, s, gr, tu, w, st, cap]) =>
  Number(run("INSERT INTO groups (title, subject, grades, tutor_id, weekday, start_min, duration_min, capacity) VALUES (?,?,?,?,?,?,60,?)", t, s, gr, tu, w, st, cap).lastInsertRowid));

// Prices match the website: $60 per child per hour, $240/month for one hour a week.
// Drop-ins ($60) are charged per booking and the 30-minute assessment is free, so neither is a plan.
const plan = (name: string, desc: string, interval: string, cents: number, spw: number | null) =>
  Number(run("INSERT INTO plans (name, description, interval, price_cents, sessions_per_week) VALUES (?,?,?,?,?)", name, desc, interval, cents, spw).lastInsertRowid);
const once = plan("Monthly: 1 hour a week", "One 60-minute small-group session every week", "month", 24000, 1);
const twice = plan("Monthly: 2 hours a week", "Two sessions a week, best for kids catching up", "month", 48000, 2);
plan("Monthly: 3 hours a week", "Three sessions a week, for big goals like STAAR", "month", 72000, 3);

// Families
const fam = (email: string, name: string, phone: string, kids: [string, string, string | null][]) => {
  const id = user(email, name, "parent", phone);
  return { id, kids: kids.map(([n, g, notes]) => Number(run("INSERT INTO students (parent_id, name, grade, notes) VALUES (?,?,?,?)", id, n, g, notes).lastInsertRowid)) };
};
const lee = fam("parent@demo.test", "Jordan Lee", "713-555-0110", [["Maya Lee", "2nd", "Working on reading fluency"], ["Eli Lee", "4th", null]]);
const garcia = fam("garcia@demo.test", "Sam Garcia", "713-555-0111", [["Ava Garcia", "K", "Pickup: grandma (Rosa)"]]);
const shah = fam("shah@demo.test", "Priya Shah", "713-555-0112", [["Noah Shah", "5th", "STAAR math is the goal"]]);
const kim = fam("kim@demo.test", "Chris Kim", "713-555-0113", [["Leo Kim", "3rd", null]]);

const start = addDays(today, -21);
const enroll = (g: number, s: number) => run("INSERT INTO enrollments (group_id, student_id, start_date) VALUES (?,?,?)", groups[g], s, start);
enroll(0, lee.kids[0]); enroll(5, lee.kids[0]); // Maya: Reading K-2 Mon + Thu
enroll(1, lee.kids[1]);                          // Eli: Math 3-5 Mon
enroll(0, garcia.kids[0]);                       // Ava: Reading K-2 Mon
enroll(4, shah.kids[0]); enroll(6, shah.kids[0]); // Noah: STAAR Wed + Math Thu
enroll(2, kim.kids[0]);                          // Leo: Reading 3-5 Tue

// Past three weeks of sessions with attendance and notes (future weeks are created by the app)
const notes: Record<string, string[]> = {
  Reading: [
    "Great focus today. We practiced short-vowel words and read a whole decodable book together. Try 10 minutes of reading aloud at home.",
    "Reviewed main idea and details. Asked great questions. Ask about the story about the turtle!",
    "Worked on sight words: 18 of 20 on the first try. Keep the flash cards going at home.",
  ],
  Math: [
    "Worked on two-digit subtraction with regrouping. Got 8 of 10 right by the end! Practice: the worksheet in the folder.",
    "Multiplication facts for 6s and 7s. Much faster than last week.",
    "Fractions on a number line. Getting it; one more week on this before we move on.",
  ],
  "Test prep": [
    "STAAR-style word problems. Good at setting up the problem; slow down on the last step.",
    "Timed reading passage: finished on time and got 4 of 5 questions right.",
  ],
};
let ni = 0;
for (let d = start; d < today; d = addDays(d, 1)) {
  G.forEach(([title, subject, , tutor, w, st, cap], gi) => {
    if (wd(d) !== w) return;
    const sid = Number(run("INSERT INTO sessions (group_id, title, tutor_id, starts_at, duration_min, capacity, status) VALUES (?,?,?,?,60,?,'completed')", groups[gi], title, tutor, `${d}T${hhmm(st)}`, cap).lastInsertRowid);
    for (const e of runAll(`SELECT id, student_id FROM enrollments WHERE group_id = ${groups[gi]}`)) {
      const r = (ni++ % 9);
      const att = r === 4 ? "absent" : r === 7 ? "late" : "present";
      run("INSERT INTO bookings (session_id, student_id, enrollment_id, status, attendance, note_for_parent, reminder_sent_at) VALUES (?,?,?,?,?,?,datetime('now'))",
        sid, e.student_id, e.id, "booked", att, att === "absent" ? null : notes[subject][ni % notes[subject].length]);
    }
  });
}
function runAll(sql: string) { return (globalThis as any).__db.prepare(sql).all() as { id: number; student_id: number }[]; }

// Billing: Lee and Garcia on autopay, Shah not yet (shows up under "Needs attention"), Kim's card failed
// Free 30-minute assessment slots over the next two weeks (Mon and Wed 3:00 PM, Sat 11:00 AM)
for (let d = addDays(today, 1); d <= addDays(today, 14); d = addDays(d, 1)) {
  const w = wd(d);
  if (w === 1 || w === 3 || w === 6) {
    run("INSERT INTO sessions (title, tutor_id, starts_at, duration_min, capacity, kind) VALUES ('Free 30-minute assessment', ?, ?, 30, 1, 'assessment')", owner, `${d}T${w === 6 ? "11:00" : "15:00"}`);
  }
}
// Maya cancelled a session ahead of time last week, so she has a make-up credit
const mayaPast = (globalThis as any).__db.prepare("SELECT b.id FROM bookings b JOIN sessions s ON s.id=b.session_id WHERE b.student_id=? ORDER BY s.starts_at DESC LIMIT 1").get(lee.kids[0]) as { id: number };
run("UPDATE bookings SET status='cancelled', attendance=NULL, note_for_parent=NULL WHERE id=?", mayaPast.id);
run("INSERT INTO makeup_credits (student_id, source_booking_id, reason, expires_on) VALUES (?,?,?,?)", lee.kids[0], mayaPast.id, "Cancelled ahead of time", addDays(today, 53));

const sub = (parent: number, student: number, pl: number, status: string) =>
  run("INSERT INTO subscriptions (parent_id, student_id, plan_id, status, current_period_end) VALUES (?,?,?,?,?)", parent, student, pl, status, addDays(today, 12));
sub(lee.id, lee.kids[0], twice, "active"); sub(lee.id, lee.kids[1], once, "active");
sub(garcia.id, garcia.kids[0], once, "active");
sub(kim.id, kim.kids[0], once, "past_due");
const pay = (parent: number, cents: number, desc: string, status: string, method: string, daysAgo: number) =>
  run("INSERT INTO payments (parent_id, amount_cents, description, status, method, created_at) VALUES (?,?,?,?,?,?)", parent, cents, desc, status, method, `${addDays(today, -daysAgo)} 09:00:00`);
pay(lee.id, 48000, "Monthly: 2 hours a week (Maya)", "paid", "ach", 18);
pay(lee.id, 24000, "Monthly: 1 hour a week (Eli)", "paid", "ach", 18);
pay(garcia.id, 24000, "Monthly: 1 hour a week", "paid", "card", 18);
pay(shah.id, 6000, "Drop-in: Noah Shah, STAAR Prep", "paid", "zelle", 9);
pay(kim.id, 24000, "Autopay attempt", "failed", "card", 3);

console.log(`Seeded ${dbPath}. Logins (password demo1234): admin@demo.test, tutor@demo.test, parent@demo.test`);
