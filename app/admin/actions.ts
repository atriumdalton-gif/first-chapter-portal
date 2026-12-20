"use server";
import { redirect } from "next/navigation";
import { requireRole, hashPassword } from "@/lib/auth";
import { all, get, run } from "@/lib/db";
import { fillSchedule, centerCancel } from "@/lib/scheduling";
import { sendDueReminders, send } from "@/lib/notify";
import { timeToMin, fmtWhen, today } from "@/lib/time";
import { brand, policy } from "@/lib/brand";

const back = (p: string, msg: string, err = false): never => redirect(`${p}${p.includes("?") ? "&" : "?"}${err ? "err" : "ok"}=${encodeURIComponent(msg)}`);
const admin = () => requireRole("admin");

export async function runReminders() {
  await admin();
  const n = await sendDueReminders();
  back("/admin", `Reminders checked: ${n} sent.`);
}

export async function addClass(fd: FormData) {
  await admin();
  run("INSERT INTO groups (title, subject, grades, tutor_id, weekday, start_min, duration_min, capacity) VALUES (?,?,?,?,?,?,?,?)",
    String(fd.get("title")), String(fd.get("subject")), String(fd.get("grades")), Number(fd.get("tutor_id")) || null,
    Number(fd.get("weekday")), timeToMin(String(fd.get("start"))), Number(fd.get("duration")), Number(fd.get("capacity")));
  fillSchedule();
  back("/admin/classes", "Class added and scheduled for the coming weeks.");
}

export async function updateClass(fd: FormData) {
  await admin();
  const id = Number(fd.get("id"));
  const tutor = Number(fd.get("tutor_id")) || null, cap = Number(fd.get("capacity"));
  run("UPDATE groups SET tutor_id=?, capacity=? WHERE id=?", tutor, cap, id);
  run("UPDATE sessions SET tutor_id=?, capacity=? WHERE group_id=? AND status='scheduled' AND starts_at >= ?", tutor, cap, id, today());
  back("/admin/classes", "Class updated (future sessions too).");
}

export async function retireClass(fd: FormData) {
  await admin();
  const id = Number(fd.get("id"));
  run("UPDATE groups SET active=0 WHERE id=?", id);
  run("UPDATE enrollments SET end_date=date('now','-1 day') WHERE group_id=? AND end_date IS NULL", id);
  back("/admin/classes", "Class stopped. Families keep past history; no new sessions will be created. Let them know so they can pick another time.");
}

export async function addOneOff(fd: FormData) {
  await admin();
  const assess = fd.get("kind") === "assessment";
  run("INSERT INTO sessions (title, tutor_id, starts_at, duration_min, capacity, kind) VALUES (?,?,?,?,?,?)",
    assess ? "Free 30-minute assessment" : String(fd.get("title")), Number(fd.get("tutor_id")) || null, `${fd.get("date")}T${fd.get("start")}`,
    assess ? 30 : Number(fd.get("duration")), assess ? 1 : Number(fd.get("capacity")), assess ? "assessment" : "class");
  back(`/admin/schedule?date=${fd.get("date")}`, "Session added. Parents can book it from the portal.");
}

/** Cancels a whole session (weather, illness) and emails every booked family. */
export async function cancelSession(fd: FormData) {
  await admin();
  const id = Number(fd.get("session_id"));
  const s = get<{ title: string; starts_at: string }>("SELECT * FROM sessions WHERE id=?", id)!;
  const fams = all<{ id: number; email: string; student: string }>(
    "SELECT u.id, u.email, st.name student FROM bookings b JOIN students st ON st.id=b.student_id JOIN users u ON u.id=st.parent_id WHERE b.session_id=? AND b.status='booked'", id);
  centerCancel(id);
  for (const f of fams) {
    await send({ userId: f.id, channel: "email", to: f.email, kind: "cancellation",
      subject: `Cancelled: ${s.title} on ${fmtWhen(s.starts_at)}`,
      body: `We're sorry, ${s.title} on ${fmtWhen(s.starts_at)} is cancelled. ${f.student} has a make-up credit: book any open session in the parent portal, or call us at ${brand.phone}.` });
  }
  back(`/admin/schedule?date=${s.starts_at.slice(0, 10)}`, `Cancelled. ${fams.length} families emailed.`);
}

export async function addTutor(fd: FormData) {
  await admin();
  const email = String(fd.get("email")).trim();
  if (get("SELECT 1 FROM users WHERE email=?", email)) back("/admin/staff", "That email already has an account.", true);
  const role = fd.get("role") === "admin" ? "admin" : "tutor";
  run("INSERT INTO users (email, password_hash, name, phone, role) VALUES (?,?,?,?,?)", email, await hashPassword(String(fd.get("password"))), String(fd.get("name")), String(fd.get("phone") || "") || null, role);
  back("/admin/staff", `${fd.get("name")} can now log in.`);
}

export async function savePlan(fd: FormData) {
  await admin();
  const id = Number(fd.get("id"));
  const cents = Math.round(Number(fd.get("price")) * 100);
  if (id) run("UPDATE plans SET name=?, description=?, price_cents=?, active=? WHERE id=?", String(fd.get("name")), String(fd.get("description")), cents, fd.get("active") ? 1 : 0, id);
  else run("INSERT INTO plans (name, description, interval, price_cents, sessions_per_week) VALUES (?,?,?,?,?)", String(fd.get("name")), String(fd.get("description")), String(fd.get("interval")), cents, Number(fd.get("spw")) || null);
  back("/admin/billing", "Plan saved. Existing autopay amounts don't change; new sign-ups get the new price.");
}

export async function recordPayment(fd: FormData) {
  await admin();
  run("INSERT INTO payments (parent_id, amount_cents, description, status, method) VALUES (?,?,?,'paid',?)",
    Number(fd.get("parent_id")), Math.round(Number(fd.get("amount")) * 100), String(fd.get("description")), String(fd.get("method")));
  back("/admin/billing", "Payment recorded.");
}

/** Owner collected a drop-in at the desk (or waives it). */
export async function settleDropIn(fd: FormData) {
  await admin();
  const id = Number(fd.get("booking_id"));
  const b = get<{ parent_id: number; student: string; title: string; starts_at: string }>(
    "SELECT st.parent_id, st.name student, s.title, s.starts_at FROM bookings b JOIN students st ON st.id=b.student_id JOIN sessions s ON s.id=b.session_id WHERE b.id=?", id);
  if (!b) back("/admin", "Not found.", true);
  if (fd.get("waive")) {
    run("UPDATE bookings SET dropin_status='waived' WHERE id=?", id);
    back("/admin", "Drop-in waived.");
  }
  run("UPDATE bookings SET dropin_status='paid' WHERE id=?", id);
  run("INSERT INTO payments (parent_id, amount_cents, description, status, method) VALUES (?,?,?,'paid',?)",
    b!.parent_id, policy.dropInCents, `Drop-in: ${b!.student}, ${b!.title} ${b!.starts_at.slice(0, 10)}`, String(fd.get("method") || "card"));
  back("/admin", "Drop-in marked paid.");
}
