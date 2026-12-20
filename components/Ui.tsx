import type { ReactNode } from "react";

export function Logo({ size = 34, sub = true }: { size?: number; sub?: boolean }) {
  return (
    <span className="logo">
      <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden="true"><path d="M3 7c4-2 8-2 12 1v17c-4-3-8-3-12-1z" fill="#F5C23C" /><path d="M27 7c-4-2-8-2-12 1v17c4-3 8-3 12-1z" fill="#fff" /></svg>
      <span>First Chapter{sub && <b>Tutoring · Houston</b>}</span>
    </span>
  );
}

/** Painted banner at the top of a page. */
export function Hero({ art, eyebrow, title, children }: { art: string; eyebrow?: string; title: ReactNode; children?: ReactNode }) {
  return (
    <section className="hero" style={{ backgroundImage: `url(/art/${art}.webp)` }}>
      <div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{children && <p>{children}</p>}</div>
    </section>
  );
}

export function PageHead({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return <div className="page-h"><div><h1>{title}</h1>{sub && <p className="muted">{sub}</p>}</div>{children && <div className="row">{children}</div>}</div>;
}

const COLORS = ["#2B46AD", "#E4553A", "#3f9a6a", "#b5527e", "#c98a1a", "#4a6fd6"];
export function Avatar({ name, size }: { name: string; size?: "s" | "l" }) {
  const c = COLORS[[...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % COLORS.length];
  return <span className={`av ${size ?? ""}`} style={{ background: c }}>{name.trim()[0]?.toUpperCase()}</span>;
}

export function Empty({ art, title, children }: { art: string; title: string; children?: ReactNode }) {
  return <div className="empty"><img src={`/art/${art}.webp`} alt="" /><h3>{title}</h3>{children && <div className="muted">{children}</div>}</div>;
}

export function Dots({ taken, cap }: { taken: number; cap: number }) {
  return <span className="dots" aria-label={`${Math.max(cap - taken, 0)} of ${cap} seats open`}>{Array.from({ length: cap }, (_, i) => <i key={i} className={i < taken ? "" : "e"} />)}</span>;
}
