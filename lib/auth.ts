import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { get, run, type User } from "./db";

const COOKIE = "portal_session";
const DAYS = 30;

export async function hashPassword(pw: string) { return bcrypt.hash(pw, 10); }

export async function login(email: string, password: string): Promise<User | null> {
  const row = get<User & { password_hash: string }>("SELECT * FROM users WHERE email = ?", email.trim());
  if (!row || !(await bcrypt.compare(password, row.password_hash))) return null;
  await startSession(row.id);
  return row;
}

export async function startSession(userId: number) {
  const token = crypto.randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + DAYS * 864e5);
  run("INSERT INTO auth_sessions (token, user_id, expires_at) VALUES (?,?,?)", hashToken(token), userId, expires.toISOString());
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires });
}

export async function logout() {
  const c = await cookies();
  const t = c.get(COOKIE)?.value;
  if (t) run("DELETE FROM auth_sessions WHERE token = ?", hashToken(t));
  c.delete(COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  const u = get<User>(
    `SELECT u.id, u.email, u.name, u.phone, u.role, u.email_reminders, u.sms_reminders, u.stripe_customer_id
     FROM auth_sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?`,
    hashToken(t), new Date().toISOString(),
  );
  return u ?? null;
}

/** Use at the top of every page and server action. Admins can see everything. */
export async function requireRole(...roles: User["role"][]): Promise<User> {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (!roles.includes(u.role) && u.role !== "admin") redirect(homeFor(u));
  return u;
}

export const homeFor = (u: User) => (u.role === "admin" ? "/admin" : u.role === "tutor" ? "/tutor" : "/parent");
const hashToken = (t: string) => crypto.createHash("sha256").update(t).digest("hex");
