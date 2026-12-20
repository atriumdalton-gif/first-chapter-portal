"use client";
import { useActionState } from "react";
import Link from "next/link";
import { signupAction } from "../actions";

export default function Signup() {
  const [state, action, pending] = useActionState(signupAction, null);
  return (
    <div className="auth card">
      <h1>Create a parent account</h1>
      <p className="muted">One login per family. You'll add your kids next; they don't need their own accounts.</p>
      {state?.error && <div className="flash err">{state.error}</div>}
      <form className="stack" action={action}>
        <label>Your name<input name="name" required autoComplete="name" /></label>
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Mobile (for text reminders, optional)<input name="phone" type="tel" autoComplete="tel" /></label>
        <label>Password (8+ characters)<input name="password" type="password" required minLength={8} autoComplete="new-password" /></label>
        <button className="gold" disabled={pending}>{pending ? "Creating…" : "Create account"}</button>
      </form>
      <p className="muted">Already have one? <Link href="/login">Log in</Link></p>
    </div>
  );
}
