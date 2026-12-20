import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./Ui";

export function AuthShell({ art = "hero-nook", title, sub, children }: { art?: string; title: ReactNode; sub: ReactNode; children: ReactNode }) {
  return (
    <div className="auth-wrap">
      <section className="auth-art" style={{ backgroundImage: `url(/art/${art}.webp)` }}>
        <Link href="/" style={{ textDecoration: "none" }} className="logo"><Logo /></Link>
        <div><div className="eyebrow">Parent portal</div><h1>{title}</h1><p>{sub}</p></div>
      </section>
      <section className="auth-form"><div className="view">{children}</div></section>
    </div>
  );
}
