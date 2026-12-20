import { requireRole } from "@/lib/auth";
import { all } from "@/lib/db";
import { Flash, type SP } from "@/components/Flash";
import { PageHead, Avatar, Empty } from "@/components/Ui";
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
      <PageHead title="My kids" sub="Each child gets their own classes, notes and make-up credits." />
      <div className="grid2">
        <div className="stack">
          {kids.length === 0 ? <div className="card"><Empty art="bookdoor" title="No kids added yet">Add each child who'll come to the center.</Empty></div> :
            kids.map((k) => (
              <div className="card" key={k.id}>
                <div className="spread">
                  <div className="row"><Avatar name={k.name} size="l" /><div><h3>{k.name}</h3><div className="muted small">{k.grade === "K" ? "Kindergarten" : k.grade === "Pre-K" ? "Pre-K" : `${k.grade} grade`}{k.school ? ` · ${k.school}` : ""}</div></div></div>
                  <form action={removeKid}><input type="hidden" name="student_id" value={k.id} /><button className="small danger">Remove</button></form>
                </div>
                {k.notes && <div className="quote" style={{ marginTop: 12 }}>{k.notes}</div>}
              </div>))}
        </div>
        <div className="card">
          <h2>Add a child</h2>
          <form className="stack" action={addKid}>
            <label>First and last name<input name="name" required /></label>
            <label>Grade<select name="grade">{GRADES.map((g) => <option key={g}>{g}</option>)}</select></label>
            <label>School (optional)<input name="school" /></label>
            <label>Anything the tutor should know? (optional)<textarea name="notes" placeholder="Reading goals, IEP/504, allergies, pickup person…" /></label>
            <button>Add child</button>
          </form>
        </div>
      </div>
    </>
  );
}
