import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { all } from "@/lib/db";
import { fillSchedule } from "@/lib/scheduling";
import { today, addDays, fmtDate, fmtTime } from "@/lib/time";
import { Flash, type SP } from "@/components/Flash";
import { Hero, Avatar, Dots, Empty } from "@/components/Ui";
import { Icon } from "@/components/Icon";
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

  const strip = Array.from({ length: 7 }, (_, i) => addDays(date, i - 1));
  const totalKids = sessions.reduce((a, s) => a + roster(s.id).length, 0);

  return (
    <>
      <Flash sp={sp} />
      <Hero art="hero-meadow" eyebrow={date === today() ? "Today" : fmtDate(date)} title={showAll ? "All classes" : `Hi, ${u.name}`}>
        {sessions.length === 0 ? "No classes this day." : `${sessions.length} class${sessions.length > 1 ? "es" : ""} and ${totalKids} kid${totalKids === 1 ? "" : "s"} ${date === today() ? "today" : "this day"}. Take attendance, then send each family a short note.`}
      </Hero>
      <div className="card next" style={{ gridTemplateColumns: "minmax(0,1fr)" }}>
        <div className="days" style={{ marginBottom: 0, paddingBottom: 2 }} aria-label="Pick a day">
          {strip.map((d) => (
            <Link key={d} href={`/tutor?date=${d}`} aria-current={d === date ? "date" : undefined}>
              <span>{fmtDate(d).split(",")[0]}</span><b>{Number(d.slice(8, 10))}</b>{d === today() ? <i /> : <span style={{ height: 5 }} />}
            </Link>))}
        </div>
      </div>
      <div className="row sec" style={{ marginTop: 18, justifyContent: "flex-end" }}>
        <Link className="btn sm line" href={`/tutor?date=${addDays(date, -7)}`}>← Week before</Link>
        {date !== today() && <Link className="btn sm line" href="/tutor">Today</Link>}
        <Link className="btn sm line" href={`/tutor?date=${addDays(date, 7)}`}>Week after →</Link>
      </div>
      {sessions.length === 0 && <div className="card sec"><Empty art="reading" title="No classes this day">Pick another day above.</Empty></div>}
      {sessions.map((s) => {
        const kids = roster(s.id);
        return (
          <section className="card sec" key={s.id} id={`s${s.id}`}>
            <div className="sessh">
              <div className="row"><span className="date" style={{ width: "auto", padding: "8px 12px" }}><b style={{ fontSize: 18 }}>{fmtTime(s.starts_at.slice(11))}</b></span>
                <div><h2 style={{ margin: 0 }}>{s.title}</h2>
                  <div className="muted small row" style={{ gap: 8 }}><Dots taken={Math.min(kids.length, s.capacity)} cap={s.capacity} />{kids.length} of {s.capacity} kids · {s.duration_min} min{showAll && s.tutor ? ` · ${s.tutor}` : ""}</div></div></div>
              <span className={`pill ${s.status === "completed" ? "ok" : ""}`}>{s.status === "completed" ? "Done" : "Scheduled"}</span>
            </div>
            {kids.length === 0 ? <p className="muted" style={{ marginTop: 12 }}>No one is booked yet.</p> : (
              <form action={saveRoster} style={{ marginTop: 8 }}>
                <input type="hidden" name="session_id" value={s.id} />
                {kids.map((k) => (
                  <div className="kidrow" key={k.id}>
                    <div>
                      <input type="hidden" name="booking_id" value={k.id} />
                      <div className="row"><Avatar name={k.student} /><div><b>{k.student}</b><div className="muted tiny">{k.grade} · {k.parent}{k.phone ? ` · ${k.phone}` : ""}</div></div></div>
                      {k.kid_notes && <div className="flag">⚑ {k.kid_notes}</div>}
                      <div className="att" role="radiogroup" aria-label={`Attendance for ${k.student}`} style={{ marginTop: 10, width: "fit-content" }}>
                        {[["present", "Here"], ["late", "Late"], ["absent", "Absent"]].map(([v, l]) => (
                          <label key={v}><input type="radio" name={`att_${k.id}`} value={v} defaultChecked={k.attendance === v} />{l}</label>))}
                      </div>
                    </div>
                    <div className="stack" style={{ display: "grid", gap: 8 }}>
                      <label>Note for the family<textarea name={`note_${k.id}`} defaultValue={k.note_for_parent ?? ""} placeholder="What we worked on, a win, and one thing to practice at home" /></label>
                      <details open={!!k.note_private}><summary className="muted small" style={{ cursor: "pointer", fontWeight: 700 }}>Staff-only note</summary>
                        <textarea name={`priv_${k.id}`} defaultValue={k.note_private ?? ""} placeholder="Only staff see this" style={{ marginTop: 6, minHeight: 60 }} /></details>
                    </div>
                  </div>))}
                <div className="spread" style={{ borderTop: "1px solid var(--line)", paddingTop: 14 }}>
                  <label className="check"><input type="checkbox" name="complete" value="1" defaultChecked={s.status === "completed"} />Mark this class done</label>
                  <button className="gold"><Icon n="check" />Save and send notes</button>
                </div>
              </form>)}
          </section>);
      })}
    </>
  );
}
