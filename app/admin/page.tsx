import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { all, get } from "@/lib/db";
import { fillSchedule } from "@/lib/scheduling";
import { today, addDays, fmtTime, fmtDate, fmtWhen, money } from "@/lib/time";
import { Flash, type SP } from "@/components/Flash";
import { Hero, Avatar, Dots, Empty } from "@/components/Ui";
import { Icon } from "@/components/Icon";
import { runReminders, settleDropIn } from "./actions";
import { policy } from "@/lib/brand";

const n = (sql: string, ...p: (string | number)[]) => get<{ n: number }>(sql, ...p)?.n ?? 0;

export default async function AdminHome({ searchParams }: { searchParams: SP }) {
  const me = await requireRole("admin");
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

  const fill = cap ? Math.round((booked / cap) * 100) : 0;
  const todo = pastDue + unpaid.length + dropins.length;
  const Kpi = ({ label, v, sub, pct }: { label: string; v: string; sub: string; pct?: number }) => (
    <div className="card kpi"><div className="muted small" style={{ fontWeight: 800 }}>{label}</div><div className="v">{v}</div><div className="muted small">{sub}</div>
      {pct !== undefined && <div style={{ height: 8, background: "var(--card2)", borderRadius: 9, marginTop: 10, overflow: "hidden" }}><div style={{ width: `${Math.min(pct, 100)}%`, height: "100%", background: "var(--cobalt)", borderRadius: 9 }} /></div>}</div>);

  return (
    <>
      <Flash sp={await searchParams} />
      <Hero art="group" eyebrow={fmtDate(t)} title={`Hi, ${me.name}`}>
        {todays.length} class{todays.length === 1 ? "" : "es"} today{todo > 0 ? ` and ${todo} thing${todo > 1 ? "s" : ""} to take care of.` : ". Nothing needs you right now."}
      </Hero>
      <div className="kpis sec">
        <Kpi label="Kids with a weekly seat" v={String(students)} sub={`${families} family accounts`} />
        <Kpi label="Monthly recurring revenue" v={money(mrr)} sub={`${money(rev30)} collected in the last 30 days`} />
        <Kpi label="Seats filled, next 7 days" v={`${fill}%`} sub={`${booked} of ${cap} seats`} pct={fill} />
        <Kpi label="Show-up rate, last 30 days" v={marked ? Math.round((showed / marked) * 100) + "%" : "–"} sub={`${lateCx} late cancel${lateCx === 1 ? "" : "s"}`} pct={marked ? (showed / marked) * 100 : undefined} />
      </div>

      <div className="grid2 sec">
        <section className="card">
          <div className="sec-h"><h2>To do</h2>{todo > 0 && <span className="pill warn">{todo}</span>}</div>
          {todo === 0 ? <Empty art="paper" title="All caught up">Failed payments and unpaid drop-ins show up here.</Empty> : (
            <div className="list">
              {pastDue > 0 && <div className="act"><span className="ic bad"><Icon n="alert" /></span><div><b>{pastDue} autopay payment{pastDue > 1 ? "s" : ""} failed</b><div className="muted small">The family needs to update their card.</div></div><Link className="btn sm ghost" href="/admin/billing">Open</Link></div>}
              {unpaid.map((x) => <div className="act" key={x.email}><span className="ic warn"><Icon n="card" /></span><div><b>{x.name}</b><div className="muted small">Enrolled, but no active plan yet</div></div><Link className="btn sm ghost" href="/admin/families">View</Link></div>)}
              {dropins.map((d) => (
                <div className="act" key={d.id}><span className="ic" style={{ background: "var(--card2)" }}><Icon n="clock" /></span>
                  <div><b>{d.student}: {money(policy.dropInCents)} drop-in</b><div className="muted small">{d.parent} · {d.title}, {fmtWhen(d.starts_at)}</div></div>
                  <form className="inline" action={settleDropIn}><input type="hidden" name="booking_id" value={d.id} />
                    <select name="method" aria-label="Paid by"><option>card</option><option>cash</option><option>zelle</option></select>
                    <button className="small">Mark paid</button><button className="small ghost" name="waive" value="1">Waive</button></form>
                </div>))}
            </div>)}
        </section>
        <section className="card">
          <div className="sec-h"><h2>Today</h2><Link href="/tutor" className="btn sm ghost"><Icon n="check" />Take attendance</Link></div>
          {todays.length === 0 ? <Empty art="reading" title="No classes today" /> : (
            <div className="list">{todays.map((s) => (
              <div className="li" key={s.id}><span className="time small">{fmtTime(s.starts_at.slice(11))}</span>
                <div><b>{s.title}</b><div className="muted small">{s.tutor ?? <span className="pill warn">no teacher</span>}</div></div>
                <span className="row small" style={{ gap: 6 }}><Dots taken={Math.min(s.taken, s.capacity)} cap={s.capacity} />{s.taken}/{s.capacity}</span></div>))}</div>)}
        </section>
      </div>

      <section className="card sec">
        <div className="sec-h"><div><h2>New families</h2><p className="muted small">Free assessments coming up. Each one is a chance to sign up a monthly plan.</p></div>
          <form action={runReminders}><button className="ghost small"><Icon n="bell" />Send due reminders now</button></form></div>
        {assessments.length === 0 ? <p className="muted">No assessments booked yet.</p> : (
          <div className="list">{assessments.map((a, i) => (
            <div className="li" key={i}><Avatar name={a.student} size="s" /><div><b>{a.student}</b> <span className="muted small">{a.grade}</span><div className="muted small">{a.parent}{a.phone ? ` · ${a.phone}` : ""}</div></div>
              <span className="pill warn">{fmtWhen(a.starts_at)}</span></div>))}</div>)}
      </section>
    </>
  );
}
