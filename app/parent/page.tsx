import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { all } from "@/lib/db";
import { fillSchedule } from "@/lib/scheduling";
import { today, addDays, fmtWhen, fmtTime, minToTime, DAYS, hoursUntil } from "@/lib/time";
import { policy } from "@/lib/brand";
import { Flash, type SP } from "@/components/Flash";
import { cancel, stopWeekly } from "./actions";

export default async function ParentHome({ searchParams }: { searchParams: SP }) {
  const u = await requireRole("parent");
  fillSchedule();
  const kids = all<{ id: number; name: string; grade: string }>("SELECT * FROM students WHERE parent_id = ? AND active = 1 ORDER BY name", u.id);
  const upcoming = all<{ id: number; starts_at: string; title: string; tutor: string | null; student: string; paid_with: string }>(
    `SELECT b.id, b.paid_with, s.starts_at, s.title, t.name tutor, st.name student FROM bookings b
     JOIN sessions s ON s.id=b.session_id JOIN students st ON st.id=b.student_id LEFT JOIN users t ON t.id=s.tutor_id
     WHERE st.parent_id=? AND b.status='booked' AND s.status='scheduled' AND s.starts_at >= ? AND s.starts_at < ?
     ORDER BY s.starts_at`, u.id, today(), addDays(today(), 21));
  const weekly = all<{ id: number; student: string; title: string; weekday: number; start_min: number; tutor: string | null }>(
    `SELECT e.id, st.name student, g.title, g.weekday, g.start_min, t.name tutor FROM enrollments e
     JOIN groups g ON g.id=e.group_id JOIN students st ON st.id=e.student_id LEFT JOIN users t ON t.id=g.tutor_id
     WHERE st.parent_id=? AND (e.end_date IS NULL OR e.end_date >= ?) ORDER BY g.weekday, g.start_min`, u.id, today());
  const notes = all<{ starts_at: string; title: string; student: string; tutor: string | null; attendance: string | null; note_for_parent: string | null }>(
    `SELECT s.starts_at, s.title, st.name student, t.name tutor, b.attendance, b.note_for_parent FROM bookings b
     JOIN sessions s ON s.id=b.session_id JOIN students st ON st.id=b.student_id LEFT JOIN users t ON t.id=s.tutor_id
     WHERE st.parent_id=? AND (b.attendance IS NOT NULL OR b.note_for_parent IS NOT NULL) ORDER BY s.starts_at DESC LIMIT 10`, u.id);
  const credits = all<{ student: string; n: number; next: string }>(
    `SELECT st.name student, COUNT(*) n, MIN(c.expires_on) next FROM makeup_credits c JOIN students st ON st.id=c.student_id
     WHERE st.parent_id=? AND c.used_booking_id IS NULL AND c.expires_on >= ? GROUP BY st.id`, u.id, today());
  const sub = all<{ name: string; status: string }>("SELECT p.name, s.status FROM subscriptions s JOIN plans p ON p.id=s.plan_id WHERE s.parent_id=? AND s.status IN ('active','past_due')", u.id);

  return (
    <>
      <Flash sp={await searchParams} />
      <div className="spread"><h1>Hi, {u.name.split(" ")[0]}</h1><Link className="btn gold" href="/parent/book">Book a class</Link></div>
      {kids.length === 0 && <div className="card">Start by <Link href="/parent/kids">adding your child</Link>.</div>}
      {sub.some((s) => s.status === "past_due") && <div className="flash err">Your last autopay payment didn't go through. <Link href="/parent/billing">Update your payment method</Link>.</div>}
      {kids.length > 0 && sub.length === 0 && <div className="flash err" style={{ background: "#fff7e6", color: "#8a5a00" }}>No plan yet. <Link href="/parent/billing">Choose a monthly plan</Link> to turn on autopay.</div>}

      {credits.length > 0 && <div className="flash">Make-up credits: {credits.map((c) => `${c.student} ${c.n}`).join(", ")}. <Link href="/parent/book">Book a make-up</Link> before {credits[0].next}.</div>}
      <div className="grid">
        <div className="card">
          <h2>Coming up</h2>
          <p className="muted">Cancel at least {policy.cancelHours} hours ahead and you get a make-up credit for any open session.</p>
          {upcoming.length === 0 ? <p className="muted">Nothing booked in the next 3 weeks.</p> : (
            <table><tbody>{upcoming.map((b) => (
              <tr key={b.id}>
                <td><b>{fmtWhen(b.starts_at)}</b><div className="muted">{b.student} · {b.title}{b.tutor ? ` · ${b.tutor}` : ""}
                  {b.paid_with === "credit" && <> <span className="pill ok">make-up</span></>}{b.paid_with === "dropin" && <> <span className="pill">drop-in</span></>}{b.paid_with === "free" && <> <span className="pill warn">free assessment</span></>}</div></td>
                <td style={{ textAlign: "right" }}>
                  <form action={cancel}><input type="hidden" name="booking_id" value={b.id} />
                    <button className="small danger">{hoursUntil(b.starts_at) < policy.cancelHours ? "Cancel (no make-up)" : "Can't make it"}</button></form>
                </td>
              </tr>))}</tbody></table>)}
        </div>
        <div className="card">
          <h2>Weekly classes</h2>
          {weekly.length === 0 ? <p className="muted">No weekly seats yet. <Link href="/parent/book">Pick a class</Link>.</p> : (
            <table><tbody>{weekly.map((w) => (
              <tr key={w.id}>
                <td><b>{w.student}</b><div className="muted">{w.title} · {DAYS[w.weekday]}s {fmtTime(minToTime(w.start_min))}{w.tutor ? ` · ${w.tutor}` : ""}</div></td>
                <td style={{ textAlign: "right" }}><form action={stopWeekly}><input type="hidden" name="enrollment_id" value={w.id} /><button className="small ghost">Stop weekly</button></form></td>
              </tr>))}</tbody></table>)}
        </div>
      </div>

      <div className="card section">
        <h2>Notes from tutors</h2>
        {notes.length === 0 ? <p className="muted">After each session, your child's tutor posts attendance and a short note here.</p> :
          notes.map((n, i) => (
            <div key={i} style={{ marginBottom: ".9rem" }}>
              <div className="row"><b>{n.student}</b><span className="muted">{n.title} · {fmtWhen(n.starts_at)}{n.tutor ? ` · ${n.tutor}` : ""}</span>
                {n.attendance && <span className={`pill ${n.attendance === "present" ? "ok" : n.attendance === "late" ? "warn" : "bad"}`}>{n.attendance}</span>}</div>
              {n.note_for_parent && <div className="note" style={{ marginTop: ".35rem" }}>{n.note_for_parent}</div>}
            </div>))}
      </div>
    </>
  );
}
