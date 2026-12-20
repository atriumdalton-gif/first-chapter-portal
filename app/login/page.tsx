"use client";
import { useActionState } from "react";
import Link from "next/link";
import { loginAction } from "../actions";
import { AuthShell } from "@/components/AuthShell";

export default function Login() {
  const [state, action, pending] = useActionState(loginAction, null);
  return (
    <AuthShell title="Welcome back." sub="See what's coming up, read teacher notes, and book a make-up in a few taps.">
      <h2>Log in</h2>
      <p className="muted" style={{ marginBottom: 18 }}>One login per family.</p>
      {state?.error && <div className="flash err">{state.error}</div>}
      <form className="stack" action={action}>
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
        <button disabled={pending}>{pending ? "Logging in…" : "Log in"}</button>
      </form>
      <p className="muted" style={{ marginTop: 16 }}>New family? <Link href="/signup"><b>Create an account</b></Link></p>
      <div className="hint"><b>Demo logins</b>, password <code>demo1234</code>: parent <code>parent@demo.test</code>, teacher <code>tutor@demo.test</code>, owner <code>admin@demo.test</code></div>
    </AuthShell>
  );
}
