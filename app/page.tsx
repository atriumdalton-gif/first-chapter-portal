import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser, homeFor } from "@/lib/auth";
import { AuthShell } from "@/components/AuthShell";
import { Icon } from "@/components/Icon";

export default async function Home() {
  const u = await currentUser();
  if (u) redirect(homeFor(u));
  return (
    <AuthShell title="Every great story starts here." sub="Small-group reading and math for grades K-5 in Houston.">
      <h2>Welcome</h2>
      <p className="muted">Book your child's weekly class, pay on autopay, and read a note from the teacher after every session.</p>
      <div className="list" style={{ margin: "18px 0" }}>
        {[["cal", "Pick a weekly seat or a one-time class"], ["star", "Free 30-minute assessment for new kids"], ["pen", "Teacher notes after every class"]].map(([i, t]) => (
          <div key={t} className="row" style={{ padding: "8px 0" }}><span className="ic" style={{ background: "var(--card2)", color: "var(--cobalt)" }}><Icon n={i as "cal"} /></span><b>{t}</b></div>))}
      </div>
      <div className="grid" style={{ gap: 10 }}>
        <Link className="btn sun block" href="/signup">Create a parent account</Link>
        <Link className="btn line block" href="/login">Log in</Link>
      </div>
    </AuthShell>
  );
}
