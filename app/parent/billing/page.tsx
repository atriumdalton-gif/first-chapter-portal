import { requireRole } from "@/lib/auth";
import { all } from "@/lib/db";
import { stripeEnabled, type Plan } from "@/lib/billing";
import { money } from "@/lib/time";
import { Flash, type SP } from "@/components/Flash";
import { PageHead, Empty } from "@/components/Ui";
import { checkout, cancelSub, manageCard } from "../actions";

export default async function Billing({ searchParams }: { searchParams: SP }) {
  const u = await requireRole("parent");
  const sp = await searchParams;
  const plans = all<Plan>("SELECT * FROM plans WHERE active=1 ORDER BY interval DESC, price_cents");
  const kids = all<{ id: number; name: string }>("SELECT id, name FROM students WHERE parent_id=? AND active=1", u.id);
  const subs = all<{ id: number; name: string; price_cents: number; status: string; current_period_end: string | null; student: string | null }>(
    `SELECT s.id, p.name, p.price_cents, s.status, s.current_period_end, st.name student FROM subscriptions s JOIN plans p ON p.id=s.plan_id
     LEFT JOIN students st ON st.id=s.student_id WHERE s.parent_id=? AND s.status IN ('active','past_due') ORDER BY s.id DESC`, u.id);
  const pays = all<{ created_at: string; description: string; amount_cents: number; status: string; method: string | null }>("SELECT * FROM payments WHERE parent_id=? ORDER BY created_at DESC, id DESC LIMIT 20", u.id);
  return (
    <>
      <Flash sp={sp} />
      {sp.paid && <div className="flash">Payment received. Thank you!{sp.paid === "demo" ? " (Demo mode: no real card was charged.)" : ""}</div>}
      <PageHead title="Billing" sub="Autopay by card or bank account. Cancel any time." />
      {!stripeEnabled() && <div className="flash info">Demo mode: Stripe isn't connected yet, so checkout marks plans paid without charging anything.</div>}
      <div className="grid">
        <div className="card">
          <h2>Your autopay</h2>
          {subs.length === 0 ? <Empty art="paper" title="No active plan">Choose a plan and autopay takes care of the rest.</Empty> : (
            <table><tbody>{subs.map((s) => (
              <tr key={s.id}><td><b>{s.name}</b>{s.student && <span className="muted"> · {s.student}</span>}
                <div className="muted">{money(s.price_cents)}/month{s.current_period_end ? ` · renews ${s.current_period_end.slice(0, 10)}` : ""}</div></td>
                <td><span className={`pill ${s.status === "active" ? "ok" : "bad"}`}>{s.status === "past_due" ? "payment failed" : s.status}</span></td>
                <td><form action={cancelSub}><input type="hidden" name="sub_id" value={s.id} /><button className="small ghost">Cancel</button></form></td></tr>))}</tbody></table>)}
          {stripeEnabled() && <form action={manageCard} style={{ marginTop: ".75rem" }}><button className="small ghost">Update card or bank account</button></form>}
        </div>
        <div className="card">
          <h2>Choose a plan</h2>
          <form className="stack" action={checkout}>
            {plans.map((p, i) => (
              <label key={p.id} className="planopt">
                <input type="radio" name="plan_id" value={p.id} defaultChecked={i === 0} />
                <span style={{ flex: 1 }}><b>{p.name}</b><br /><span className="muted small" style={{ fontWeight: 600 }}>{p.description}</span></span>
                <span className="price">{money(p.price_cents)}<span className="muted tiny">{p.interval === "month" ? "/mo" : " once"}</span></span>
              </label>))}
            {kids.length > 1 && <label>For<select name="student_id">{kids.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label>}
            {kids.length === 1 && <input type="hidden" name="student_id" value={kids[0].id} />}
            <button>Continue to payment</button>
            <p className="muted">Pay by card or bank account (ACH). Monthly plans renew automatically; cancel any time.</p>
          </form>
        </div>
      </div>
      <div className="card section">
        <h2>Payment history</h2>
        {pays.length === 0 ? <p className="muted">No payments yet.</p> : (
          <table><thead><tr><th>Date</th><th>For</th><th>Amount</th><th>Status</th></tr></thead><tbody>
            {pays.map((p, i) => <tr key={i}><td>{p.created_at.slice(0, 10)}</td><td>{p.description}</td><td>{money(p.amount_cents)}</td><td><span className={`pill ${p.status === "paid" ? "ok" : "bad"}`}>{p.status}</span></td></tr>)}
          </tbody></table>)}
      </div>
    </>
  );
}
