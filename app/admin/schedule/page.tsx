import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { all } from "@/lib/db";
import { fillSchedule } from "@/lib/scheduling";
import { today, addDays, weekday, fmtDate, fmtTime } from "@/lib/time";
import { Flash, type SP } from "@/components/Flash";
import { addOneOff, cancelSession } from "../actions";

export default async function Schedule({ searchParams }: { searchParams: SP }) {
  await requireRole("admin");
  const sp = await searchParams;
  fillSchedule();
  const d = typeof sp.date === "string" ? sp.date : today();
  const mon = addDays(d, -((weekday(d) + 6) % 7));
  const sessions = all<{ id: number; starts_at: string; title: string; capacity: number; status: string; kind: string; tutor: string | null; kids: string | null; taken: number }>(
    `SELECT s.*, t.name tutor,
       (SELECT GROUP_CONCAT(st.name, ', ') FROM bookings b JOIN students st ON st.id=b.student_id WHERE b.session_id=s.id AND b.status='booked') kids,
       (SELECT COUNT(*) FROM bookings b WHERE b.session_id=s.id AND b.status='booked') taken
     FROM sessions s LEFT JOIN users t ON t.id=s.tutor_id WHERE s.starts_at >= ? AND s.starts_at < ? ORDER BY s.starts_at`, mon, addDays(mon, 7));
  const tutors = all<{ id: number; name: string }>("SELECT id, name FROM users WHERE role IN ('tutor','admin') ORDER BY name");
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  return (
    <>
      <Flash sp={sp} />
      <div className="spread">
        <h1>Week of {fmtDate(mon)}</h1>
        <div className="row">
          <Link className="btn small ghost" href={`/admin/schedule?date=${addDays(mon, -7)}`}>← Prev week</Link>
          <Link className="btn small ghost" href="/admin/schedule">This week</Link>
          <Link className="btn small ghost" href={`/admin/schedule?date=${addDays(mon, 7)}`}>Next week →</Link>
        </div>
      </div>
      {days.map((day) => {
        const list = sessions.filter((s) => s.starts_at.startsWith(day));
        if (!list.length) return null;
        return (
          <div className="card" key={day}>
            <h2>{fmtDate(day)}</h2>
            <table><tbody>{list.map((s) => (
              <tr key={s.id} style={{ opacity: s.status === "cancelled" ? 0.5 : 1 }}>
                <td style={{ width: 90 }}><b>{fmtTime(s.starts_at.slice(11))}</b></td>
                <td>{s.title}{s.kind === "assessment" && <> <span className="pill warn">assessment</span></>}<div className="muted">{s.kids || "No one booked"}</div></td>
                <td>{s.tutor ?? <span className="pill warn">no tutor</span>}</td>
                <td><span className={`pill ${s.taken >= s.capacity ? "bad" : "ok"}`}>{s.taken}/{s.capacity}</span></td>
                <td style={{ textAlign: "right" }}>{s.status === "scheduled" ? (
                  <form action={cancelSession}><input type="hidden" name="session_id" value={s.id} /><button className="small danger">Cancel &amp; notify</button></form>) : <span className="pill">{s.status}</span>}</td>
              </tr>))}</tbody></table>
          </div>);
      })}
      <div className="card section">
        <h2>Add a one-time session</h2>
        <p className="muted">For extra make-up times, a test-prep workshop, or free assessment slots (30 minutes, one child).</p>
        <form className="inline" action={addOneOff}>
          <label>Type<select name="kind"><option value="class">Group session</option><option value="assessment">Free assessment</option></select></label>
          <label>Title<input name="title" defaultValue="Make-up session" required /></label>
          <label>Date<input type="date" name="date" defaultValue={d} required /></label>
          <label>Start<input type="time" name="start" defaultValue="16:00" required /></label>
          <label>Minutes<input type="number" name="duration" defaultValue={60} /></label>
          <label>Seats<input type="number" name="capacity" defaultValue={4} /></label>
          <label>Tutor<select name="tutor_id">{tutors.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          <button className="gold">Add</button>
        </form>
      </div>
    </>
  );
}
