import Stripe from "stripe";
import { get, run, type User } from "./db";
import { policy } from "./brand";

export const stripeEnabled = () => !!process.env.STRIPE_SECRET_KEY;
let _stripe: Stripe | null = null;
export function stripe(): Stripe {
  if (!_stripe) _stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
  return _stripe;
}
const appUrl = () => process.env.APP_URL || "http://localhost:3000";

export type Plan = { id: number; name: string; description: string | null; interval: "month" | "one_time"; price_cents: number; sessions_per_week: number | null; active: number };

async function customerFor(user: User): Promise<string> {
  if (user.stripe_customer_id) return user.stripe_customer_id;
  const c = await stripe().customers.create({ email: user.email, name: user.name, phone: user.phone ?? undefined, metadata: { portal_user_id: String(user.id) } });
  run("UPDATE users SET stripe_customer_id = ? WHERE id = ?", c.id, user.id);
  return c.id;
}

/**
 * Starts checkout for a plan. With Stripe keys: returns a Stripe Checkout URL that saves a card
 * or bank account (ACH) and sets up autopay. Without keys (demo mode): marks it paid right away.
 */
export async function startCheckout(user: User, plan: Plan, studentId: number | null): Promise<string> {
  if (!stripeEnabled()) {
    if (plan.interval === "month") {
      run(
        `INSERT INTO subscriptions (parent_id, student_id, plan_id, status, current_period_end) VALUES (?,?,?,'active', date('now','+1 month'))`,
        user.id, studentId, plan.id,
      );
    }
    run("INSERT INTO payments (parent_id, amount_cents, description, status, method) VALUES (?,?,?,'paid','demo')", user.id, plan.price_cents, plan.name);
    return "/parent/billing?paid=demo";
  }
  const customer = await customerFor(user);
  const isSub = plan.interval === "month";
  let subRowId: number | null = null;
  if (isSub) {
    subRowId = Number(run("INSERT INTO subscriptions (parent_id, student_id, plan_id, status) VALUES (?,?,?,'pending')", user.id, studentId, plan.id).lastInsertRowid);
  }
  const session = await stripe().checkout.sessions.create({
    mode: isSub ? "subscription" : "payment",
    customer,
    // Card plus US bank account (ACH), if enabled in the Stripe dashboard. ACH is 0.8% capped at $5, much cheaper for monthly autopay.
    allowed_payment_method_types: ["card", "us_bank_account"],
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: plan.price_cents,
        product_data: { name: plan.name },
        ...(isSub ? { recurring: { interval: "month" as const } } : {}),
      },
    }],
    metadata: { portal_user_id: String(user.id), plan_id: String(plan.id), sub_row_id: String(subRowId ?? "") },
    ...(isSub ? { subscription_data: { metadata: { sub_row_id: String(subRowId) } } } : { payment_intent_data: { setup_future_usage: "off_session" as const } }),
    success_url: `${appUrl()}/parent/billing?paid=1`,
    cancel_url: `${appUrl()}/parent/billing?cancelled=1`,
  });
  return session.url!;
}

export async function cancelSubscription(subId: number, parentId: number) {
  const s = get<{ stripe_subscription_id: string | null }>("SELECT * FROM subscriptions WHERE id = ? AND parent_id = ?", subId, parentId);
  if (!s) return;
  if (s.stripe_subscription_id && stripeEnabled()) {
    // Cancel at period end so the family keeps what they already paid for.
    await stripe().subscriptions.update(s.stripe_subscription_id, { cancel_at_period_end: true });
  }
  run("UPDATE subscriptions SET status = 'cancelled' WHERE id = ?", subId);
}

/** Stripe customer portal: parents update their card/bank and download receipts there. */
export async function billingPortalUrl(user: User): Promise<string | null> {
  if (!stripeEnabled() || !user.stripe_customer_id) return null;
  const s = await stripe().billingPortal.sessions.create({ customer: user.stripe_customer_id, return_url: `${appUrl()}/parent/billing` });
  return s.url;
}

/**
 * A $60 drop-in was booked. With Stripe: add it to the family's next autopay invoice.
 * Without Stripe (or no saved payment method yet): it stays "owed" on the owner's dashboard.
 */
export async function chargeDropIn(bookingId: number, user: User, description: string) {
  if (!stripeEnabled() || !user.stripe_customer_id) return;
  const item = await stripe().invoiceItems.create({
    customer: user.stripe_customer_id, currency: "usd", amount: policy.dropInCents, description,
  });
  run("UPDATE bookings SET dropin_status='on_invoice', stripe_item_id=? WHERE id=?", item.id, bookingId);
}

/** Drop-in cancelled 24+ hours ahead: take it back off the next invoice. */
export async function removeDropIn(bookingId: number) {
  const b = get<{ stripe_item_id: string | null }>("SELECT stripe_item_id FROM bookings WHERE id=?", bookingId);
  if (b?.stripe_item_id && stripeEnabled()) {
    try { await stripe().invoiceItems.del(b.stripe_item_id); } catch { /* already invoiced */ }
  }
}
