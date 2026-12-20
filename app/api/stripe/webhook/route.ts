import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { stripe } from "@/lib/billing";
import { get, run } from "@/lib/db";
import { send } from "@/lib/notify";
import { brand } from "@/lib/brand";

// Point a Stripe webhook at /api/stripe/webhook with these events:
// checkout.session.completed, invoice.paid, invoice.payment_failed, customer.subscription.updated, customer.subscription.deleted
export async function POST(req: Request) {
  const sig = req.headers.get("stripe-signature");
  const raw = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(raw, sig!, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch (e) {
    return NextResponse.json({ error: `Bad signature: ${e}` }, { status: 400 });
  }
  const parentFor = (customer: string | Stripe.Customer | Stripe.DeletedCustomer | null) =>
    get<{ id: number; email: string }>("SELECT id, email FROM users WHERE stripe_customer_id = ?", typeof customer === "string" ? customer : customer?.id ?? "");

  switch (event.type) {
    case "checkout.session.completed": {
      const s = event.data.object;
      const subRow = s.metadata?.sub_row_id;
      if (s.mode === "subscription" && subRow) {
        run("UPDATE subscriptions SET status='active', stripe_subscription_id=? WHERE id=?", String(s.subscription), Number(subRow));
      } else if (s.mode === "payment") {
        const p = parentFor(s.customer);
        if (p) run("INSERT OR IGNORE INTO payments (parent_id, amount_cents, description, status, method, stripe_id) VALUES (?,?,?,'paid','stripe',?)",
          p.id, s.amount_total ?? 0, "One-time payment", String(s.payment_intent));
      }
      break;
    }
    case "invoice.paid": {
      const inv = event.data.object;
      const p = parentFor(inv.customer);
      if (p) run("INSERT OR IGNORE INTO payments (parent_id, amount_cents, description, status, method, stripe_id) VALUES (?,?,?,'paid','stripe',?)",
        p.id, inv.amount_paid, inv.lines.data[0]?.description ?? "Monthly plan", inv.id!);
      const subId = (inv as any).parent?.subscription_details?.subscription ?? (inv as any).subscription;
      if (subId) run("UPDATE subscriptions SET status='active', current_period_end=? WHERE stripe_subscription_id=?",
        new Date((inv.lines.data[0]?.period?.end ?? 0) * 1000).toISOString(), String(subId));
      break;
    }
    case "invoice.payment_failed": {
      const inv = event.data.object;
      const p = parentFor(inv.customer);
      const subId = (inv as any).parent?.subscription_details?.subscription ?? (inv as any).subscription;
      if (subId) run("UPDATE subscriptions SET status='past_due' WHERE stripe_subscription_id=?", String(subId));
      if (p) {
        run("INSERT OR IGNORE INTO payments (parent_id, amount_cents, description, status, method, stripe_id) VALUES (?,?,?,'failed','stripe',?)", p.id, inv.amount_due, "Autopay attempt", `${inv.id}-failed-${inv.attempt_count}`);
        await send({ userId: p.id, channel: "email", to: p.email, kind: "payment_failed", subject: `${brand.name}: your payment didn't go through`,
          body: `Your monthly tutoring payment didn't go through. Please update your card or bank account in the parent portal: ${process.env.APP_URL}/parent/billing` });
      }
      break;
    }
    case "customer.subscription.deleted":
      run("UPDATE subscriptions SET status='cancelled' WHERE stripe_subscription_id=?", event.data.object.id);
      break;
  }
  return NextResponse.json({ received: true });
}
