"use client";
import { useActionState } from "react";
import Link from "next/link";
import { loginAction } from "../actions";

export default function Login() {
  const [state, action, pending] = useActionState(loginAction, null);
  return (
    <div className="auth card">
      <h1>Log in</h1>
      {state?.error && <div className="flash err">{state.error}</div>}
      <form className="stack" action={action}>
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
        <button className="gold" disabled={pending}>{pending ? "Logging in…" : "Log in"}</button>
      </form>
      <p className="muted">New family? <Link href="/signup">Create an account</Link></p>
      <div className="demo"><b>Demo logins</b> (password <code>demo1234</code>): parent <code>parent@demo.test</code>, tutor <code>tutor@demo.test</code>, owner <code>admin@demo.test</code></div>
    </div>
  );
}
