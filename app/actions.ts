"use server";
import { redirect } from "next/navigation";
import { login, logout, hashPassword, startSession, homeFor } from "@/lib/auth";
import { get, run } from "@/lib/db";

export async function logoutAction() { await logout(); redirect("/login"); }

export async function loginAction(_: unknown, fd: FormData) {
  const u = await login(String(fd.get("email")), String(fd.get("password")));
  if (!u) return { error: "That email and password don't match." };
  redirect(homeFor(u));
}

export async function signupAction(_: unknown, fd: FormData) {
  const email = String(fd.get("email")).trim(), name = String(fd.get("name")).trim(), pw = String(fd.get("password"));
  const phone = String(fd.get("phone") || "").trim() || null;
  if (!email || !name || pw.length < 8) return { error: "Fill in your name, email and a password of 8+ characters." };
  if (get("SELECT 1 FROM users WHERE email = ?", email)) return { error: "An account with that email already exists. Log in instead." };
  const id = Number(run("INSERT INTO users (email, password_hash, name, phone, role, sms_reminders) VALUES (?,?,?,?, 'parent', ?)", email, await hashPassword(pw), name, phone, phone ? 1 : 0).lastInsertRowid);
  await startSession(id);
  redirect("/parent/kids?welcome=1");
}
