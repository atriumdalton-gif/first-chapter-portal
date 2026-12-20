import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { all } from "@/lib/db";
import { fillSchedule } from "@/lib/scheduling";
import { today, addDays, fmtDate, fmtTime } from "@/lib/time";
import { Flash, type SP } from "@/components/Flash";
import { saveRoster } from "./actions";

export default async function TutorHome({ searchParams }: { searchParams: SP }) {
  const u = await requireRole("tutor");
  const sp = await searchParams;
  fillSchedule();
  const date = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today();
  const showAll = u.role === "admin";
  const sessions = all<{ id: number; starts_at: string; title: string; duration_min: number; capacity: number; status: string; tutor: string | null }>(
    `SELECT s.*, t.name tutor FROM sessions s LEFT JOIN users t ON t.id=s.tutor_id
     WHERE substr(s.starts_at,1,10)=? AND s.status!='cancelled' ${showAll ? "" : "AND s.tutor_id=?"} ORDER BY s.starts_at`,
    ...(showAll ? [date] : [date, u.id]));
  const roster = (sid: number) => all<{ id: number; student: string; grade: string; kid_notes: string | null; attendance: string | null; note_for_parent: string | null; note_private: string | null; parent: string; phone: string | null }>(
    `SELECT b.id, st.name student, st.grade, st.notes kid_notes, b.attendance, b.note_for_parent, b.note_private, p.name parent, p.phone
     FROM bookings b JOIN students st ON st.id=b.student_id JOIN users p ON p.id=st.parent_id
     WHERE b.session_id=? AND b.status='booked' ORDER BY st.name`, sid);

  return (
    <>
      <Flash sp={sp} />
      <div className="spread">
        <h1>{showAll ? "All sessions" : "My sessions"} · {fmtDate(date)}</h1>
        <div className="row">
          <Link className="btn small ghost" href={`/tutor?date=${addDays(date, -1)}`}>← Prev day</Link>
          <Link className="btn small ghost" href="/tutor">Today</Link>
          <Link className="btn small ghost" href={`/tutor?date=${addDays(date, 1)}`}>Next day →</Link>
        </div>
      </div>
      {sessions.length === 0 && <div className="card muted">No sessions this day.</div>}
      {sessions.map((s) => {
        const kids = roster(s.id);
        return (
          <div className="card" key={s.id} id={`s${s.id}`}>
            <div className="spread">
              <div><h2 style={{ marginBottom: 0 }}>{fmtTime(s.starts_at.slice(11))} · {s.title}</h2>
                <span className="muted">{s.duration_min} min · {kids.length}/{s.capacity} kids{showAll && s.tutor ? ` · ${s.tutor}` : ""}</span></div>
              <span className={`pill ${s.status === "completed" ? "ok" : ""}`}>{s.status}</span>
            </div>
            {kids.length === 0 ? <p className="muted">No one booked.</p> : (
              <form action={saveRoster}>
                <input type="hidden" name="session_id" value={s.id} />
                <table><thead><tr><th>Student</th><th>Attendance</th><th>Note for parent</th><th>Staff-only note</th></tr></thead><tbody>
                  {kids.map((k) => (
                    <tr key={k.id}>
                      <td><input type="hidden" name="booking_id" value={k.id} /><b>{k.student}</b> <span className="muted">({k.grade})</span>
                        <div className="muted">{k.parent}{k.phone ? ` · ${k.phone}` : ""}</div>{k.kid_notes && <div className="muted">⚑ {k.kid_notes}</div>}</td>
                      <td style={{ minWidth: 120 }}><select name={`att_${k.id}`} defaultValue={k.attendance ?? ""}>
                        <option value="">-</option><option value="present">Present</option><option value="late">Late</option><option value="absent">Absent</option></select></td>
                      <td style={{ minWidth: 240 }}><textarea name={`note_${k.id}`} defaultValue={k.note_for_parent ?? ""} placeholder="What we worked on, wins, what to practice at home" /></td>
                      <td style={{ minWidth: 180 }}><textarea name={`priv_${k.id}`} defaultValue={k.note_private ?? ""} placeholder="Only staff see this" /></td>
                    </tr>))}
                </tbody></table>
                <div className="row" style={{ marginTop: ".75rem" }}>
                  <button className="gold">Save attendance and notes</button>
                  <label style={{ display: "flex", gap: ".4rem", fontWeight: 400 }}><input type="checkbox" name="complete" value="1" defaultChecked={s.status === "completed"} style={{ width: "auto" }} /> Mark session done</label>
                </div>
              </form>)}
          </div>);
      })}
    </>
  );
}
