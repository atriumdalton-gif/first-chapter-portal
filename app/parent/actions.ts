"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { get, run, type User } from "@/lib/db";
import { bookOnce, enrollWeekly, cancelBooking, endEnrollment, BookingError } from "@/lib/scheduling";
import { startCheckout, cancelSubscription, billingPortalUrl, chargeDropIn, removeDropIn, type Plan } from "@/lib/billing";
import { money } from "@/lib/time";
import { policy } from "@/lib/brand";

const back = (path: string, kind: "ok" | "err", msg: string): never => redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);

async function ownStudent(studentId: number) {
  const u = await requireRole("parent");
  const s = get<{ id: number; name: string; parent_id: number }>("SELECT * FROM students WHERE id = ?", studentId);
  if (!s || (s.parent_id !== u.id && u.role !== "admin")) throw new Error("Not your student");
  return { u, s };
}

export async function addKid(fd: FormData) {
  const u = await requireRole("parent");
  const name = String(fd.get("name")).trim(), grade = String(fd.get("grade"));
  if (!name) back("/parent/kids", "err", "Add your child's name.");
  run("INSERT INTO students (parent_id, name, grade, school, notes) VALUES (?,?,?,?,?)", u.id, name, grade, String(fd.get("school") || "") || null, String(fd.get("notes") || "") || null);
  back("/parent/book", "ok", `${name} is added. Now pick a class.`);
}

export async function removeKid(fd: FormData) {
  const { s } = await ownStudent(Number(fd.get("student_id")));
  run("UPDATE students SET active = 0 WHERE id = ?", s.id);
  run("UPDATE enrollments SET end_date = date('now','-1 day') WHERE student_id = ? AND end_date IS NULL", s.id);
  back("/parent/kids", "ok", `${s.name} was removed.`);
}

export async function book(fd: FormData) {
  const { s } = await ownStudent(Number(fd.get("student_id")));
  const kind = String(fd.get("kind"));
  const ret = `/parent/book?kid=${s.id}`;
  let msg = "";
  try {
    if (kind === "weekly") {
      enrollWeekly(Number(fd.get("group_id")), s.id);
      msg = `${s.name} has a weekly seat. Sessions are on your calendar below.`;
    } else {
      const { bookingId, paidWith } = bookOnce(Number(fd.get("session_id")), s.id);
      if (paidWith === "dropin") {
        const sess = get<{ title: string; starts_at: string }>("SELECT s.title, s.starts_at FROM bookings b JOIN sessions s ON s.id=b.session_id WHERE b.id=?", bookingId)!;
        const parent = get<User>("SELECT * FROM users WHERE id=?", s.parent_id)!;
        await chargeDropIn(bookingId, parent, `Drop-in: ${s.name}, ${sess.title} ${sess.starts_at.replace("T", " ")}`);
      }
      msg = paidWith === "free" ? `Free assessment booked for ${s.name}. See you soon!`
        : paidWith === "credit" ? `Booked ${s.name} using a make-up credit.`
        : `Booked ${s.name} as a ${money(policy.dropInCents)} drop-in.`;
    }
  } catch (e) {
    if (e instanceof BookingError) back(ret, "err", e.message);
    throw e;
  }
  revalidatePath("/parent");
  back("/parent", "ok", msg);
}

export async function cancel(fd: FormData) {
  const u = await requireRole("parent");
  const id = Number(fd.get("booking_id"));
  const b = get<{ parent_id: number }>("SELECT st.parent_id FROM bookings b JOIN students st ON st.id=b.student_id WHERE b.id=?", id);
  if (!b || (b.parent_id !== u.id && u.role !== "admin")) throw new Error("Not yours");
  try {
    const { late, credit, paidWith } = cancelBooking(id);
    if (!late && paidWith === "dropin") await removeDropIn(id);
    back("/parent", "ok",
      credit ? "Cancelled. You earned a make-up credit: book any open session from the Book page."
      : late ? `Cancelled. It was less than ${policy.cancelHours} hours ahead, so there's no make-up${paidWith === "dropin" ? " and the drop-in is still charged" : ""}.`
      : "Cancelled.");
  } catch (e) { if (e instanceof BookingError) back("/parent", "err", e.message); throw e; }
}

export async function stopWeekly(fd: FormData) {
  const u = await requireRole("parent");
  const id = Number(fd.get("enrollment_id"));
  const e = get<{ parent_id: number }>("SELECT st.parent_id FROM enrollments e JOIN students st ON st.id=e.student_id WHERE e.id=?", id);
  if (!e || (e.parent_id !== u.id && u.role !== "admin")) throw new Error("Not yours");
  endEnrollment(id);
  back("/parent", "ok", "Weekly seat ended. Future sessions were removed.");
}

export async function checkout(fd: FormData) {
  const u = await requireRole("parent");
  const plan = get<Plan>("SELECT * FROM plans WHERE id = ? AND active = 1", Number(fd.get("plan_id")));
  if (!plan) back("/parent/billing", "err", "Pick a plan.");
  const sid = fd.get("student_id") ? Number(fd.get("student_id")) : null;
  if (sid) await ownStudent(sid);
  redirect(await startCheckout(u, plan!, sid));
}

export async function cancelSub(fd: FormData) {
  const u = await requireRole("parent");
  await cancelSubscription(Number(fd.get("sub_id")), u.id);
  back("/parent/billing", "ok", "Autopay cancelled. It stops at the end of the paid month.");
}

export async function manageCard() {
  const u = await requireRole("parent");
  const url = await billingPortalUrl(u);
  if (!url) back("/parent/billing", "err", "Card management turns on once Stripe is connected.");
  redirect(url!);
}

export async function saveSettings(fd: FormData) {
  const u = await requireRole("parent");
  run("UPDATE users SET name=?, phone=?, email_reminders=?, sms_reminders=? WHERE id=?",
    String(fd.get("name")).trim() || u.name, String(fd.get("phone") || "").trim() || null,
    fd.get("email_reminders") ? 1 : 0, fd.get("sms_reminders") ? 1 : 0, u.id);
  back("/parent/settings", "ok", "Saved.");
}
