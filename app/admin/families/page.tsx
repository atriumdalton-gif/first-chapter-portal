import { requireRole } from "@/lib/auth";
import { all } from "@/lib/db";
import { today } from "@/lib/time";

export default async function Families() {
  await requireRole("admin");
  const fams = all<{ id: number; name: string; email: string; phone: string | null; kids: string | null; plan: string | null; plan_status: string | null; created_at: string }>(
    `SELECT u.id, u.name, u.email, u.phone, u.created_at,
       (SELECT GROUP_CONCAT(name || ' (' || grade || ')', ', ') FROM students WHERE parent_id=u.id AND active=1) kids,
       (SELECT p.name FROM subscriptions s JOIN plans p ON p.id=s.plan_id WHERE s.parent_id=u.id AND s.status IN ('active','past_due') ORDER BY s.id DESC LIMIT 1) plan,
       (SELECT s.status FROM subscriptions s WHERE s.parent_id=u.id AND s.status IN ('active','past_due') ORDER BY s.id DESC LIMIT 1) plan_status
     FROM users u WHERE u.role='parent' ORDER BY u.name`);
  const seats = all<{ parent_id: number; n: number }>(
    "SELECT st.parent_id, COUNT(*) n FROM enrollments e JOIN students st ON st.id=e.student_id WHERE e.end_date IS NULL OR e.end_date >= ? GROUP BY st.parent_id", today());
  const seatMap = new Map(seats.map((s) => [s.parent_id, s.n]));
  return (
    <>
      <h1>Families</h1>
      <div className="card">
        <table><thead><tr><th>Parent</th><th>Kids</th><th>Weekly seats</th><th>Plan</th><th>Joined</th></tr></thead><tbody>
          {fams.map((f) => (
            <tr key={f.id}>
              <td><b>{f.name}</b><div className="muted">{f.email}{f.phone ? ` · ${f.phone}` : ""}</div></td>
              <td>{f.kids ?? <span className="muted">none yet</span>}</td>
              <td>{seatMap.get(f.id) ?? 0}</td>
              <td>{f.plan ? <><span>{f.plan}</span> <span className={`pill ${f.plan_status === "active" ? "ok" : "bad"}`}>{f.plan_status}</span></> : <span className="pill warn">no plan</span>}</td>
              <td>{f.created_at.slice(0, 10)}</td>
            </tr>))}
        </tbody></table>
      </div>
    </>
  );
}
