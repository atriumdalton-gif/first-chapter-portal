import { requireRole } from "@/lib/auth";
import { all } from "@/lib/db";

export default async function Outbox() {
  await requireRole("admin");
  const msgs = all<{ created_at: string; channel: string; to_addr: string; subject: string | null; body: string; kind: string; status: string; error: string | null }>("SELECT * FROM outbox ORDER BY id DESC LIMIT 100");
  return (
    <>
      <h1>Messages sent to families</h1>
      <p className="muted">Reminders, note alerts and cancellations. "demo" means email/text keys aren't set yet, so it was logged here instead of sent.</p>
      <div className="card">
        <table><thead><tr><th>When (UTC)</th><th>Type</th><th>To</th><th>Message</th><th>Status</th></tr></thead><tbody>
          {msgs.map((m, i) => <tr key={i}><td>{m.created_at}</td><td>{m.kind} · {m.channel}</td><td>{m.to_addr}</td><td>{m.subject && <b>{m.subject}<br /></b>}<span className="muted" style={{ whiteSpace: "pre-wrap" }}>{m.body}</span></td>
            <td><span className={`pill ${m.status === "sent" ? "ok" : m.status === "failed" ? "bad" : ""}`}>{m.status}</span>{m.error && <div className="muted">{m.error}</div>}</td></tr>)}
        </tbody></table>
      </div>
    </>
  );
}
