import { requireRole } from "@/lib/auth";
import { all } from "@/lib/db";
import { type Group } from "@/lib/scheduling";
import { DAYS, fmtTime, minToTime, today } from "@/lib/time";
import { Flash, type SP } from "@/components/Flash";
import { addClass, updateClass, retireClass } from "../actions";

export default async function Classes({ searchParams }: { searchParams: SP }) {
  await requireRole("admin");
  const groups = all<Group & { kids: string | null; n: number }>(
    `SELECT g.*, (SELECT GROUP_CONCAT(st.name, ', ') FROM enrollments e JOIN students st ON st.id=e.student_id WHERE e.group_id=g.id AND (e.end_date IS NULL OR e.end_date >= ?)) kids,
       (SELECT COUNT(*) FROM enrollments e WHERE e.group_id=g.id AND (e.end_date IS NULL OR e.end_date >= ?)) n
     FROM groups g WHERE g.active=1 ORDER BY weekday, start_min`, today(), today());
  const tutors = all<{ id: number; name: string }>("SELECT id, name FROM users WHERE role IN ('tutor','admin') ORDER BY name");
  return (
    <>
      <Flash sp={await searchParams} />
      <h1>Weekly classes</h1>
      <p className="muted">Each class repeats every week. Parents take a standing seat; the portal books them into every meeting automatically.</p>
      <div className="card">
        <table><thead><tr><th>When</th><th>Class</th><th>Weekly seats</th><th>Tutor and seats</th><th></th></tr></thead><tbody>
          {groups.map((g) => (
            <tr key={g.id}>
              <td><b>{DAYS[g.weekday].slice(0, 3)} {fmtTime(minToTime(g.start_min))}</b><div className="muted">{g.duration_min} min</div></td>
              <td>{g.title}<div className="muted">{g.subject} · {g.grades}</div></td>
              <td><span className={`pill ${g.n >= g.capacity ? "bad" : "ok"}`}>{g.n}/{g.capacity}</span><div className="muted">{g.kids}</div></td>
              <td><form className="inline" action={updateClass}><input type="hidden" name="id" value={g.id} />
                <select name="tutor_id" defaultValue={g.tutor_id ?? ""} style={{ width: 140 }}><option value="">No tutor</option>{tutors.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                <input type="number" name="capacity" defaultValue={g.capacity} style={{ width: 64 }} /><button className="small ghost">Save</button></form></td>
              <td><form action={retireClass}><input type="hidden" name="id" value={g.id} /><button className="small danger">Stop class</button></form></td>
            </tr>))}
        </tbody></table>
      </div>
      <div className="card">
        <h2>Add a weekly class</h2>
        <form className="inline" action={addClass}>
          <label>Title<input name="title" placeholder="Reading Builders" required /></label>
          <label>Subject<select name="subject"><option>Reading</option><option>Math</option><option>Test prep</option><option>Homework help</option></select></label>
          <label>Grades<input name="grades" placeholder="K-2" required /></label>
          <label>Day<select name="weekday" defaultValue={1}>{DAYS.map((d, i) => <option key={i} value={i}>{d}</option>)}</select></label>
          <label>Start<input type="time" name="start" defaultValue="15:30" required /></label>
          <label>Minutes<input type="number" name="duration" defaultValue={60} /></label>
          <label>Seats<input type="number" name="capacity" defaultValue={4} /></label>
          <label>Tutor<select name="tutor_id">{tutors.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          <button className="gold">Add class</button>
        </form>
      </div>
    </>
  );
}
