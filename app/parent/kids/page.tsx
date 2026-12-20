import { requireRole } from "@/lib/auth";
import { all } from "@/lib/db";
import { Flash, type SP } from "@/components/Flash";
import { addKid, removeKid } from "../actions";

const GRADES = ["Pre-K", "K", "1st", "2nd", "3rd", "4th", "5th"];

export default async function Kids({ searchParams }: { searchParams: SP }) {
  const u = await requireRole("parent");
  const sp = await searchParams;
  const kids = all<{ id: number; name: string; grade: string; school: string | null; notes: string | null }>("SELECT * FROM students WHERE parent_id=? AND active=1 ORDER BY name", u.id);
  return (
    <>
      <Flash sp={sp} />
      {sp.welcome && <div className="flash">Welcome! Add each child who'll come to the center.</div>}
      <h1>My kids</h1>
      <div className="grid">
        <div className="card">
          {kids.length === 0 ? <p className="muted">No kids added yet.</p> : (
            <table><thead><tr><th>Name</th><th>Grade</th><th>School</th><th></th></tr></thead><tbody>
              {kids.map((k) => <tr key={k.id}><td><b>{k.name}</b>{k.notes && <div className="muted">{k.notes}</div>}</td><td>{k.grade}</td><td>{k.school}</td>
                <td><form action={removeKid}><input type="hidden" name="student_id" value={k.id} /><button className="small danger">Remove</button></form></td></tr>)}
            </tbody></table>)}
        </div>
        <div className="card">
          <h2>Add a child</h2>
          <form className="stack" action={addKid}>
            <label>First and last name<input name="name" required /></label>
            <label>Grade<select name="grade">{GRADES.map((g) => <option key={g}>{g}</option>)}</select></label>
            <label>School (optional)<input name="school" /></label>
            <label>Anything the tutor should know? (optional)<textarea name="notes" placeholder="Reading goals, IEP/504, allergies, pickup person…" /></label>
            <button className="gold">Add child</button>
          </form>
        </div>
      </div>
    </>
  );
}
