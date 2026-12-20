"use client";
import { useActionState } from "react";
import Link from "next/link";
import { signupAction } from "../actions";
import { AuthShell } from "@/components/AuthShell";

export default function Signup() {
  const [state, action, pending] = useActionState(signupAction, null);
  return (
    <AuthShell art="bookdoor" title="Start your child's first chapter." sub="Make one account for your family. Your kids don't need their own logins.">
      <h2>Create a parent account</h2>
      <p className="muted" style={{ marginBottom: 18 }}>You'll add your kids on the next step.</p>
      {state?.error && <div className="flash err">{state.error}</div>}
      <form className="stack" action={action}>
        <label>Your name<input name="name" required autoComplete="name" /></label>
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Mobile, for text reminders (optional)<input name="phone" type="tel" autoComplete="tel" /></label>
        <label>Password, 8 or more characters<input name="password" type="password" required minLength={8} autoComplete="new-password" /></label>
        <button disabled={pending}>{pending ? "Creating…" : "Create account"}</button>
      </form>
      <p className="muted" style={{ marginTop: 16 }}>Already have one? <Link href="/login"><b>Log in</b></Link></p>
    </AuthShell>
  );
}
