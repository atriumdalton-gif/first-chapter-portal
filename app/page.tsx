import Link from "next/link";
import { redirect } from "next/navigation";
import { brand } from "@/lib/brand";
import { currentUser, homeFor } from "@/lib/auth";

export default async function Home() {
  const u = await currentUser();
  if (u) redirect(homeFor(u));
  return (
    <div className="hero">
      <div>
        <p className="muted">{brand.city}</p>
        <h1>{brand.name} Parent Portal</h1>
        <p style={{ maxWidth: 520, margin: "0 auto 1.5rem" }}>{brand.tagline}. Book your child's weekly group, pay on autopay, and read notes from their tutor after every session.</p>
        <div className="row" style={{ justifyContent: "center" }}>
          <Link className="btn gold" href="/signup">Create a parent account</Link>
          <Link className="btn ghost" href="/login">Log in</Link>
        </div>
      </div>
    </div>
  );
}
