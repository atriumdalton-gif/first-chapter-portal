import { all, run, get } from "./db";
import { brand, policy } from "./brand";
import { addMinutesLocal, nowLocal, fmtWhen } from "./time";

type Msg = { userId: number; channel: "email" | "sms"; to: string; subject?: string; body: string; kind: string };

/** Sends through Resend (email) / Twilio (text) when configured; otherwise records it in the outbox as "demo". */
export async function send(m: Msg) {
  const id = Number(run(
    "INSERT INTO outbox (user_id, channel, to_addr, subject, body, kind) VALUES (?,?,?,?,?,?)",
    m.userId, m.channel, m.to, m.subject ?? null, m.body, m.kind,
  ).lastInsertRowid);
  try {
    if (m.channel === "email" && process.env.RESEND_API_KEY) {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: process.env.EMAIL_FROM, to: m.to, subject: m.subject, text: m.body }),
      });
      if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
      run("UPDATE outbox SET status='sent' WHERE id=?", id);
    } else if (m.channel === "sms" && process.env.TWILIO_ACCOUNT_SID) {
      const sid = process.env.TWILIO_ACCOUNT_SID;
      const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: "POST",
        headers: { Authorization: "Basic " + Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64") },
        body: new URLSearchParams({ To: m.to, From: process.env.TWILIO_FROM!, Body: m.body }),
      });
      if (!r.ok) throw new Error(`Twilio ${r.status}: ${await r.text()}`);
      run("UPDATE outbox SET status='sent' WHERE id=?", id);
    } else {
      run("UPDATE outbox SET status='demo' WHERE id=?", id);
    }
  } catch (e) {
    run("UPDATE outbox SET status='failed', error=? WHERE id=?", String(e), id);
  }
}

/** Sends a reminder for every booked seat starting within the reminder window. Run every 15 to 60 minutes. */
export async function sendDueReminders(): Promise<number> {
  const now = nowLocal();
  const until = addMinutesLocal(now, policy.reminderHours * 60);
  const due = all<{ booking_id: number; starts_at: string; title: string; student: string; parent_id: number; email: string; phone: string | null; email_reminders: number; sms_reminders: number; tutor: string | null }>(
    `SELECT b.id booking_id, s.starts_at, s.title, st.name student, u.id parent_id, u.email, u.phone, u.email_reminders, u.sms_reminders, t.name tutor
     FROM bookings b JOIN sessions s ON s.id = b.session_id JOIN students st ON st.id = b.student_id
     JOIN users u ON u.id = st.parent_id LEFT JOIN users t ON t.id = s.tutor_id
     WHERE b.status='booked' AND s.status='scheduled' AND b.reminder_sent_at IS NULL AND s.starts_at > ? AND s.starts_at <= ?`,
    now, until,
  );
  for (const r of due) {
    const when = fmtWhen(r.starts_at);
    if (r.email_reminders) {
      await send({
        userId: r.parent_id, channel: "email", to: r.email, kind: "reminder",
        subject: `Reminder: ${r.student} has ${r.title} ${when}`,
        body: `Hi! Just a reminder that ${r.student} has ${r.title}${r.tutor ? ` with ${r.tutor}` : ""} on ${when} at ${brand.name}.\n\nNeed to skip? Cancel in the parent portal at least ${policy.cancelHours} hours ahead: ${process.env.APP_URL || "http://localhost:3000"}/parent\n\n${brand.name} · ${brand.phone}`,
      });
    }
    if (r.sms_reminders && r.phone) {
      await send({ userId: r.parent_id, channel: "sms", to: r.phone, kind: "reminder", body: `${brand.name}: ${r.student} has ${r.title} ${when}. Reply or call ${brand.phone} with questions.` });
    }
    run("UPDATE bookings SET reminder_sent_at = datetime('now') WHERE id = ?", r.booking_id);
  }
  return due.length;
}

/** Lets the parent know a tutor posted a session note. */
export async function notifyNote(bookingId: number) {
  const r = get<{ email: string; parent_id: number; student: string; title: string; starts_at: string; email_reminders: number }>(
    `SELECT u.email, u.id parent_id, st.name student, s.title, s.starts_at, u.email_reminders FROM bookings b
     JOIN sessions s ON s.id=b.session_id JOIN students st ON st.id=b.student_id JOIN users u ON u.id=st.parent_id WHERE b.id=?`, bookingId);
  if (!r || !r.email_reminders) return;
  await send({
    userId: r.parent_id, channel: "email", to: r.email, kind: "note",
    subject: `New session note for ${r.student}`,
    body: `${r.student}'s tutor left a note from ${r.title} on ${fmtWhen(r.starts_at)}. Read it in the parent portal: ${process.env.APP_URL || "http://localhost:3000"}/parent`,
  });
}
