import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { all } from "@/lib/db";
import { fillSchedule, standingSeats, openCredits, hadAssessment, type Group } from "@/lib/scheduling";
import { policy } from "@/lib/brand";
import { today, addDays, fmtWhen, fmtTime, minToTime, DAYS, nowLocal, money } from "@/lib/time";
import { Flash, type SP } from "@/components/Flash";
import { book } from "../actions";

// "K-2" / "3-5" / "K-5" -> does this grade fit?
const gnum = (g: string) => (g.startsWith("Pre") ? -1 : g.startsWith("K") ? 0 : parseInt(g));
function fits(range: string, grade: string) {
  const [a, b = a] = range.split("-").map((x) => gnum(x.trim()));
  const g = gnum(grade);
  return Number.isNaN(a) || (g >= a && g <= b);
}

export default async function Book({ searchParams }: { searchParams: SP }) {
  const u = await requireRole("parent");
  const sp = await searchParams;
  fillSchedule();
  const kids = all<{ id: number; name: string; grade: string }>("SELECT * FROM students WHERE parent_id=? AND active=1 ORDER BY name", u.id);
  if (kids.length === 0) return <div className="card">First <Link href="/parent/kids">add your child</Link>, then come back to book.</div>;
  const kid = kids.find((k) => String(k.id) === sp.kid) ?? kids[0];
  const groups = all<Group & { tutor: string | null }>("SELECT g.*, t.name tutor FROM groups g LEFT JOIN users t ON t.id=g.tutor_id WHERE g.active=1 ORDER BY weekday, start_min");
  groups.sort((x, y) => Number(fits(y.grades, kid.grade)) - Number(fits(x.grades, kid.grade)));
  const mine = new Set(all<{ group_id: number }>("SELECT group_id FROM enrollments WHERE student_id=? AND (end_date IS NULL OR end_date >= ?)", kid.id, today()).map((r) => r.group_id));
  const sessions = all<{ id: number; starts_at: string; title: string; capacity: number; taken: number; tutor: string | null; mine: number }>(
    `SELECT s.id, s.starts_at, s.title, s.capacity, t.name tutor,
       (SELECT COUNT(*) FROM bookings b WHERE b.session_id=s.id AND b.status='booked') taken,
       (SELECT COUNT(*) FROM bookings b WHERE b.session_id=s.id AND b.status='booked' AND b.student_id=?) mine
     FROM sessions s LEFT JOIN users t ON t.id=s.tutor_id
     WHERE s.status='scheduled' AND s.kind='class' AND s.starts_at > ? AND s.starts_at < ? ORDER BY s.starts_at`, kid.id, nowLocal(), addDays(today(), 14));
  const credits = openCredits(kid.id);
  const assessed = hadAssessment(kid.id);
  const assessSlots = assessed ? [] : all<{ id: number; starts_at: string; tutor: string | null }>(
    `SELECT s.id, s.starts_at, t.name tutor FROM sessions s LEFT JOIN users t ON t.id=s.tutor_id
     WHERE s.kind='assessment' AND s.status='scheduled' AND s.starts_at > ?
       AND (SELECT COUNT(*) FROM bookings b WHERE b.session_id=s.id AND b.status='booked') < s.capacity
     ORDER BY s.starts_at LIMIT 8`, nowLocal());

  return (
    <>
      <Flash sp={sp} />
      <h1>Book a class</h1>
      <div className="row" style={{ marginBottom: "1rem" }}>
        <span className="muted">Booking for:</span>
        {kids.map((k) => <Link key={k.id} href={`/parent/book?kid=${k.id}`} className={`btn small ${k.id === kid.id ? "" : "ghost"}`}>{k.name} ({k.grade})</Link>)}
      </div>

      {!assessed && (
        <div className="card" style={{ borderColor: "var(--gold)" }}>
          <h2>Start with a free 30-minute assessment</h2>
          <p className="muted">One-on-one with a teacher, so we can place {kid.name.split(" ")[0]} in the right group. No charge.</p>
          {assessSlots.length === 0 ? <p className="muted">No open times right now. Call us and we'll find one.</p> : (
            <div className="row">{assessSlots.map((a) => (
              <form key={a.id} action={book}><input type="hidden" name="kind" value="once" /><input type="hidden" name="session_id" value={a.id} /><input type="hidden" name="student_id" value={kid.id} />
                <button className="small gold">{fmtWhen(a.starts_at)}</button></form>))}</div>)}
        </div>)}

      <div className="card">
        <h2>Weekly seat (recommended)</h2>
        <p className="muted">Same day and time every week. Your child is booked automatically and you can skip any week.</p>
        <div className="grid">
          {groups.map((g) => {
            const left = g.capacity - standingSeats(g.id);
            return (
              <div key={g.id} className={`slot ${left <= 0 ? "full" : ""}`}>
                <div className="spread"><b>{g.title}</b><span className={`pill ${fits(g.grades, kid.grade) ? "ok" : ""}`}>{fits(g.grades, kid.grade) ? `Grades ${g.grades} ✓` : `Grades ${g.grades}`}</span></div>
                <div className="muted">{DAYS[g.weekday]}s · {fmtTime(minToTime(g.start_min))} · {g.duration_min} min{g.tutor ? ` · ${g.tutor}` : ""}</div>
                <div className="spread">
                  <span className={`pill ${left <= 0 ? "bad" : left === 1 ? "warn" : "ok"}`}>{left <= 0 ? "Full" : `${left} of ${g.capacity} seats left`}</span>
                  {mine.has(g.id) ? <span className="pill ok">Enrolled</span> : left > 0 && (
                    <form action={book}><input type="hidden" name="kind" value="weekly" /><input type="hidden" name="group_id" value={g.id} /><input type="hidden" name="student_id" value={kid.id} />
                      <button className="small gold">Join weekly</button></form>)}
                </div>
              </div>);
          })}
        </div>
      </div>

      <div className="card">
        <h2>One-time session (next 2 weeks)</h2>
        <p className="muted">For a make-up or extra help before a test. {credits.length > 0
          ? <b>{kid.name.split(" ")[0]} has {credits.length} make-up credit{credits.length > 1 ? "s" : ""} (next expires {credits[0].expires_on}), so the next booking is free.</b>
          : <>Without a make-up credit it's a {money(policy.dropInCents)} drop-in.</>}</p>
        <table><tbody>{sessions.map((s) => {
          const left = s.capacity - s.taken;
          return (
            <tr key={s.id}>
              <td><b>{fmtWhen(s.starts_at)}</b><div className="muted">{s.title}{s.tutor ? ` · ${s.tutor}` : ""}</div></td>
              <td><span className={`pill ${left <= 0 ? "bad" : left === 1 ? "warn" : "ok"}`}>{left <= 0 ? "Full" : `${left} left`}</span></td>
              <td style={{ textAlign: "right" }}>{s.mine ? <span className="pill ok">Booked</span> : left > 0 && (
                <form action={book}><input type="hidden" name="kind" value="once" /><input type="hidden" name="session_id" value={s.id} /><input type="hidden" name="student_id" value={kid.id} />
                  <button className="small">{credits.length ? "Use make-up credit" : `Book (${money(policy.dropInCents)})`}</button></form>)}</td>
            </tr>);
        })}</tbody></table>
      </div>
    </>
  );
}
