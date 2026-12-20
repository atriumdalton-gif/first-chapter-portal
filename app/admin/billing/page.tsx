import { requireRole } from "@/lib/auth";
import { all } from "@/lib/db";
import { stripeEnabled, type Plan } from "@/lib/billing";
import { money } from "@/lib/time";
import { Flash, type SP } from "@/components/Flash";
import { savePlan, recordPayment } from "../actions";

export default async function AdminBilling({ searchParams }: { searchParams: SP }) {
  await requireRole("admin");
  const plans = all<Plan>("SELECT * FROM plans ORDER BY active DESC, interval DESC, price_cents");
  const subs = all<{ parent: string; plan: string; price_cents: number; status: string; current_period_end: string | null }>(
    "SELECT u.name parent, p.name plan, p.price_cents, s.status, s.current_period_end FROM subscriptions s JOIN users u ON u.id=s.parent_id JOIN plans p ON p.id=s.plan_id WHERE s.status != 'pending' ORDER BY s.status, u.name");
  const pays = all<{ parent: string; created_at: string; description: string; amount_cents: number; status: string; method: string | null }>(
    "SELECT u.name parent, p.* FROM payments p JOIN users u ON u.id=p.parent_id ORDER BY p.created_at DESC, p.id DESC LIMIT 50");
  const parents = all<{ id: number; name: string }>("SELECT id, name FROM users WHERE role='parent' ORDER BY name");
  return (
    <>
      <Flash sp={await searchParams} />
      <h1>Billing</h1>
      <div className="demo" style={{ marginBottom: "1rem" }}>{stripeEnabled() ? "Stripe is connected. Card and bank payments, autopay retries and receipts run through Stripe." : "Demo mode: add STRIPE_SECRET_KEY to take real payments."}</div>
      <div className="card">
        <h2>Plans and prices</h2>
        <table><thead><tr><th>Plan</th><th>Description</th><th>Price</th><th>Offered</th><th></th></tr></thead><tbody>
          {plans.map((p) => (
            <tr key={p.id}><td colSpan={5}>
              <form className="inline" action={savePlan} style={{ width: "100%" }}><input type="hidden" name="id" value={p.id} />
                <input name="name" defaultValue={p.name} style={{ width: 200 }} />
                <input name="description" defaultValue={p.description ?? ""} style={{ flex: 1, minWidth: 220 }} />
                <span className="row">$<input name="price" type="number" step="0.01" defaultValue={p.price_cents / 100} style={{ width: 90 }} />{p.interval === "month" ? "/mo" : "once"}</span>
                <label style={{ display: "flex", gap: ".3rem", minWidth: 0, fontWeight: 400 }}><input type="checkbox" name="active" defaultChecked={!!p.active} style={{ width: "auto" }} />offered</label>
                <button className="small ghost">Save</button>
              </form></td></tr>))}
        </tbody></table>
        <h3 className="section">Add a plan</h3>
        <form className="inline" action={savePlan}>
          <input type="hidden" name="id" value="0" />
          <label>Name<input name="name" required /></label>
          <label>Description<input name="description" /></label>
          <label>Price ($)<input name="price" type="number" step="0.01" required /></label>
          <label>Billing<select name="interval"><option value="month">Monthly autopay</option><option value="one_time">One time</option></select></label>
          <label>Sessions/week<input name="spw" type="number" /></label>
          <button className="gold">Add plan</button>
        </form>
      </div>
      <div className="grid section">
        <div className="card">
          <h2>Autopay</h2>
          <table><tbody>{subs.map((s, i) => <tr key={i}><td><b>{s.parent}</b><div className="muted">{s.plan} · {money(s.price_cents)}/mo</div></td><td><span className={`pill ${s.status === "active" ? "ok" : s.status === "past_due" ? "bad" : ""}`}>{s.status === "past_due" ? "payment failed" : s.status}</span></td></tr>)}</tbody></table>
        </div>
        <div className="card">
          <h2>Record a cash, check or Zelle payment</h2>
          <form className="stack" action={recordPayment}>
            <label>Family<select name="parent_id">{parents.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label>Amount ($)<input name="amount" type="number" step="0.01" required /></label>
            <label>For<input name="description" defaultValue="Tutoring" /></label>
            <label>Method<select name="method"><option>cash</option><option>check</option><option>zelle</option></select></label>
            <button>Record</button>
          </form>
        </div>
      </div>
      <div className="card section">
        <h2>Payments</h2>
        <table><thead><tr><th>Date</th><th>Family</th><th>For</th><th>Amount</th><th>Method</th><th>Status</th></tr></thead><tbody>
          {pays.map((p, i) => <tr key={i}><td>{p.created_at.slice(0, 10)}</td><td>{p.parent}</td><td>{p.description}</td><td>{money(p.amount_cents)}</td><td>{p.method}</td><td><span className={`pill ${p.status === "paid" ? "ok" : "bad"}`}>{p.status}</span></td></tr>)}
        </tbody></table>
      </div>
    </>
  );
}
