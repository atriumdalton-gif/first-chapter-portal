import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { all, get } from "@/lib/db";
import { fillSchedule } from "@/lib/scheduling";
import { today, addDays, fmtTime, money } from "@/lib/time";
import { Flash, type SP } from "@/components/Flash";
import { runReminders, settleDropIn } from "./actions";
import { policy } from "@/lib/brand";

const n = (sql: string, ...p: (string | number)[]) => get<{ n: number }>(sql, ...p)?.n ?? 0;

export default async function AdminHome({ searchParams }: { searchParams: SP }) {
  await requireRole("admin");
  fillSchedule();
  const t = today(), wk = addDays(t, 7), ago30 = addDays(t, -30);
  const students = n("SELECT COUNT(DISTINCT e.student_id) n FROM enrollments e WHERE e.end_date IS NULL OR e.end_date >= ?", t);
  const families = n("SELECT COUNT(*) n FROM users WHERE role='parent'");
  const mrr = n("SELECT COALESCE(SUM(p.price_cents),0) n FROM subscriptions s JOIN plans p ON p.id=s.plan_id WHERE s.status='active'");
  const rev30 = n("SELECT COALESCE(SUM(amount_cents),0) n FROM payments WHERE status='paid' AND created_at >= ?", ago30);
  const cap = n("SELECT COALESCE(SUM(capacity),0) n FROM sessions WHERE status='scheduled' AND starts_at >= ? AND starts_at < ?", t, wk);
  const booked = n("SELECT COUNT(*) n FROM bookings b JOIN sessions s ON s.id=b.session_id WHERE b.status='booked' AND s.status='scheduled' AND s.starts_at >= ? AND s.starts_at < ?", t, wk);
  const marked = n("SELECT COUNT(*) n FROM bookings b JOIN sessions s ON s.id=b.session_id WHERE b.attendance IS NOT NULL AND s.starts_at >= ?", ago30);
  const showed = n("SELECT COUNT(*) n FROM bookings b JOIN sessions s ON s.id=b.session_id WHERE b.attendance IN ('present','late') AND s.starts_at >= ?", ago30);
  const lateCx = n("SELECT COUNT(*) n FROM bookings b JOIN sessions s ON s.id=b.session_id WHERE b.cancelled_late=1 AND s.starts_at >= ?", ago30);
  const pastDue = n("SELECT COUNT(*) n FROM subscriptions WHERE status='past_due'");
  const unpaid = all<{ name: string; email: string }>(
    `SELECT DISTINCT u.name, u.email FROM users u JOIN students st ON st.parent_id=u.id JOIN enrollments e ON e.student_id=st.id
     WHERE (e.end_date IS NULL OR e.end_date >= ?) AND u.id NOT IN (SELECT parent_id FROM subscriptions WHERE status='active')`, t);
  const dropins = all<{ id: number; parent: string; student: string; title: string; starts_at: string }>(
    `SELECT b.id, u.name parent, st.name student, s.title, s.starts_at FROM bookings b JOIN students st ON st.id=b.student_id
     JOIN users u ON u.id=st.parent_id JOIN sessions s ON s.id=b.session_id
     WHERE b.paid_with='dropin' AND b.dropin_status='owed' AND (b.status='booked' OR b.cancelled_late=1) ORDER BY s.starts_at`);
  const assessments = all<{ starts_at: string; student: string; grade: string; parent: string; phone: string | null }>(
    `SELECT s.starts_at, st.name student, st.grade, u.name parent, u.phone FROM bookings b JOIN sessions s ON s.id=b.session_id
     JOIN students st ON st.id=b.student_id JOIN users u ON u.id=st.parent_id
     WHERE s.kind='assessment' AND b.status='booked' AND s.starts_at >= ? ORDER BY s.starts_at`, t);
  const todays = all<{ id: number; starts_at: string; title: string; capacity: number; tutor: string | null; taken: number }>(
    `SELECT s.id, s.starts_at, s.title, s.capacity, t.name tutor, (SELECT COUNT(*) FROM bookings b WHERE b.session_id=s.id AND b.status='booked') taken
     FROM sessions s LEFT JOIN users t ON t.id=s.tutor_id WHERE substr(s.starts_at,1,10)=? AND s.status!='cancelled' ORDER BY s.starts_at`, t);

  return (
    <>
      <Flash sp={await searchParams} />
      <div className="spread"><h1>Dashboard</h1><form action={runReminders}><button className="ghost small">Send due reminders now</button></form></div>
      <div className="grid kpi">
        <div className="card"><div className="muted">Active students (weekly seat)</div><div className="stat">{students}</div><div className="muted">{families} family accounts</div></div>
        <div className="card"><div className="muted">Monthly recurring revenue</div><div className="stat">{money(mrr)}</div><div className="muted">{money(rev30)} collected last 30 days</div></div>
        <div className="card"><div className="muted">Seats filled, next 7 days</div><div className="stat">{cap ? Math.round((booked / cap) * 100) : 0}%</div><div className="muted">{booked} of {cap} seats</div></div>
        <div className="card"><div className="muted">Show-up rate, last 30 days</div><div className="stat">{marked ? Math.round((showed / marked) * 100) + "%" : "–"}</div><div className="muted">{lateCx} late cancels</div></div>
      </div>
      {(pastDue > 0 || unpaid.length > 0) && (
        <div className="card section" style={{ borderColor: "#f0c6bb" }}>
          <h2>Needs attention</h2>
          {pastDue > 0 && <p>{pastDue} autopay payment(s) failed. <Link href="/admin/billing">See billing</Link></p>}
          {unpaid.length > 0 && <p>Enrolled but no active plan: {unpaid.map((u) => u.name).join(", ")}</p>}
        </div>)}
      {assessments.length > 0 && (
        <div className="card section">
          <h2>Upcoming free assessments</h2>
          <p className="muted">New families. Each one is a chance to sign up a monthly plan.</p>
          <table><tbody>{assessments.map((a, i) => <tr key={i}><td><b>{a.starts_at.replace("T", " ")}</b></td><td>{a.student} ({a.grade})</td><td>{a.parent}{a.phone ? ` · ${a.phone}` : ""}</td></tr>)}</tbody></table>
        </div>)}
      {dropins.length > 0 && (
        <div className="card section">
          <h2>Drop-ins to collect ({money(policy.dropInCents)} each)</h2>
          <p className="muted">Booked without a make-up credit. With Stripe connected these go on the family's next autopay invoice automatically.</p>
          <table><tbody>{dropins.map((d) => (
            <tr key={d.id}><td><b>{d.student}</b><div className="muted">{d.parent}</div></td><td>{d.title}<div className="muted">{d.starts_at.replace("T", " ")}</div></td>
              <td style={{ textAlign: "right" }}><form className="inline" action={settleDropIn}><input type="hidden" name="booking_id" value={d.id} />
                <select name="method" style={{ width: 100 }}><option>card</option><option>cash</option><option>zelle</option></select>
                <button className="small">Mark paid</button><button className="small ghost" name="waive" value="1">Waive</button></form></td></tr>))}</tbody></table>
        </div>)}
      <div className="card section">
        <div className="spread"><h2>Today</h2><Link href="/tutor" className="btn small ghost">Take attendance</Link></div>
        {todays.length === 0 ? <p className="muted">No sessions today.</p> : (
          <table><tbody>{todays.map((s) => <tr key={s.id}><td><b>{fmtTime(s.starts_at.slice(11))}</b></td><td>{s.title}</td><td>{s.tutor ?? <span className="pill warn">no tutor</span>}</td><td>{s.taken}/{s.capacity}</td></tr>)}</tbody></table>)}
      </div>
    </>
  );
}
