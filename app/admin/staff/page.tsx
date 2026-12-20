import { requireRole } from "@/lib/auth";
import { all } from "@/lib/db";
import { today, addDays } from "@/lib/time";
import { Flash, type SP } from "@/components/Flash";
import { addTutor } from "../actions";

export default async function Staff({ searchParams }: { searchParams: SP }) {
  await requireRole("admin");
  const from = addDays(today(), -14);
  const staff = all<{ id: number; name: string; email: string; phone: string | null; role: string; hours: number; sessions: number }>(
    `SELECT u.id, u.name, u.email, u.phone, u.role,
       COALESCE((SELECT SUM(duration_min) FROM sessions s WHERE s.tutor_id=u.id AND s.status='completed' AND s.starts_at >= ?),0)/60.0 hours,
       (SELECT COUNT(*) FROM sessions s WHERE s.tutor_id=u.id AND s.status='scheduled' AND s.starts_at >= ?) sessions
     FROM users u WHERE u.role IN ('tutor','admin') ORDER BY u.role, u.name`, from, today());
  return (
    <>
      <Flash sp={await searchParams} />
      <h1>Tutors and staff</h1>
      <div className="card">
        <table><thead><tr><th>Name</th><th>Role</th><th>Hours taught, last 14 days</th><th>Upcoming sessions</th></tr></thead><tbody>
          {staff.map((s) => <tr key={s.id}><td><b>{s.name}</b><div className="muted">{s.email}{s.phone ? ` · ${s.phone}` : ""}</div></td><td>{s.role}</td><td>{s.hours.toFixed(1)}</td><td>{s.sessions}</td></tr>)}
        </tbody></table>
        <p className="muted">Hours count sessions marked done. Use them for payroll.</p>
      </div>
      <div className="card">
        <h2>Add a tutor</h2>
        <form className="inline" action={addTutor}>
          <label>Name<input name="name" required /></label>
          <label>Email<input name="email" type="email" required /></label>
          <label>Phone<input name="phone" /></label>
          <label>Temporary password<input name="password" required minLength={8} /></label>
          <label>Role<select name="role"><option value="tutor">Tutor</option><option value="admin">Owner/admin</option></select></label>
          <button className="gold">Add</button>
        </form>
      </div>
    </>
  );
}
