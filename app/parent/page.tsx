import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { all } from "@/lib/db";
import { fillSchedule } from "@/lib/scheduling";
import { today, addDays, fmtDate, fmtTime, minToTime, DAYS, hoursUntil } from "@/lib/time";
import { policy } from "@/lib/brand";
import { Flash, type SP } from "@/components/Flash";
import { Hero, Avatar, Empty } from "@/components/Ui";
import { Icon } from "@/components/Icon";
import { cancel, stopWeekly } from "./actions";

type Up = { id: number; starts_at: string; title: string; tutor: string | null; student: string; paid_with: string };
const PAID: Record<string, [string, string]> = { credit: ["ok", "make-up"], dropin: ["", "drop-in"], free: ["warn", "free assessment"] };

function CancelBtn({ b, big }: { b: Up; big?: boolean }) {
  const late = hoursUntil(b.starts_at) < policy.cancelHours;
  return (
    <form action={cancel}><input type="hidden" name="booking_id" value={b.id} />
      <button className={`${big ? "" : "small"} ghost`} title={late ? `Less than ${policy.cancelHours} hours away, so no make-up credit` : "You'll get a make-up credit"}>
        {late ? "Cancel (no make-up)" : "Can't make it"}</button></form>
  );
}

export default async function ParentHome({ searchParams }: { searchParams: SP }) {
  const u = await requireRole("parent");
  fillSchedule();
  const first = u.name.split(" ")[0];
  const kids = all<{ id: number; name: string; grade: string }>("SELECT * FROM students WHERE parent_id = ? AND active = 1 ORDER BY name", u.id);
  const upcoming = all<Up>(
    `SELECT b.id, b.paid_with, s.starts_at, s.title, t.name tutor, st.name student FROM bookings b
     JOIN sessions s ON s.id=b.session_id JOIN students st ON st.id=b.student_id LEFT JOIN users t ON t.id=s.tutor_id
     WHERE st.parent_id=? AND b.status='booked' AND s.status='scheduled' AND s.starts_at >= ? AND s.starts_at < ?
     ORDER BY s.starts_at`, u.id, today(), addDays(today(), 21));
  const weekly = all<{ id: number; student_id: number; title: string; weekday: number; start_min: number; tutor: string | null }>(
    `SELECT e.id, e.student_id, g.title, g.weekday, g.start_min, t.name tutor FROM enrollments e
     JOIN groups g ON g.id=e.group_id JOIN students st ON st.id=e.student_id LEFT JOIN users t ON t.id=g.tutor_id
     WHERE st.parent_id=? AND (e.end_date IS NULL OR e.end_date >= ?) ORDER BY g.weekday, g.start_min`, u.id, today());
  const notes = all<{ starts_at: string; title: string; student: string; student_id: number; tutor: string | null; attendance: string | null; note_for_parent: string | null }>(
    `SELECT s.starts_at, s.title, st.name student, st.id student_id, t.name tutor, b.attendance, b.note_for_parent FROM bookings b
     JOIN sessions s ON s.id=b.session_id JOIN students st ON st.id=b.student_id LEFT JOIN users t ON t.id=s.tutor_id
     WHERE st.parent_id=? AND (b.attendance IS NOT NULL OR b.note_for_parent IS NOT NULL) ORDER BY s.starts_at DESC LIMIT 10`, u.id);
  const credits = all<{ student: string; n: number; next: string }>(
    `SELECT st.name student, COUNT(*) n, MIN(c.expires_on) next FROM makeup_credits c JOIN students st ON st.id=c.student_id
     WHERE st.parent_id=? AND c.used_booking_id IS NULL AND c.expires_on >= ? GROUP BY st.id`, u.id, today());
  const sub = all<{ name: string; status: string }>("SELECT p.name, s.status FROM subscriptions s JOIN plans p ON p.id=s.plan_id WHERE s.parent_id=? AND s.status IN ('active','past_due')", u.id);
  const nCredits = credits.reduce((a, c) => a + c.n, 0);
  const next = upcoming[0];
  const byDay = new Map<string, Up[]>();
  for (const b of upcoming) { const d = b.starts_at.slice(0, 10); byDay.set(d, [...(byDay.get(d) ?? []), b]); }
  const when = (d: string) => d === today() ? "today" : d === addDays(today(), 1) ? "tomorrow" : `on ${fmtDate(d)}`;
  const dayLabel = (d: string) => d === today() ? "Today" : d === addDays(today(), 1) ? "Tomorrow" : fmtDate(d);

  return (
    <>
      <Flash sp={await searchParams} />
      <Hero art="hero-nook" eyebrow={fmtDate(today())} title={`Hi, ${first}`}>
        {next ? `${next.student.split(" ")[0]} has ${/^Free/.test(next.title) ? "a f" + next.title.slice(1) : next.title} ${when(next.starts_at.slice(0, 10))} at ${fmtTime(next.starts_at.slice(11, 16))}.` : "Here's everything for your family in one place."}
      </Hero>

      {next ? (
        <div className="card next">
          <div className="date"><span>{fmtDate(next.starts_at).split(",")[0]}</span><b>{Number(next.starts_at.slice(8, 10))}</b></div>
          <div><div className="eyebrow" style={{ color: "var(--cobalt)", marginBottom: 2 }}>Next up</div>
            <h3>{next.title}</h3>
            <div className="muted small">{fmtTime(next.starts_at.slice(11, 16))} · {next.student}{next.tutor ? ` with ${next.tutor}` : ""}</div></div>
          <CancelBtn b={next} big />
        </div>
      ) : kids.length > 0 && (
        <div className="card next"><span className="ic" style={{ background: "var(--card2)", color: "var(--cobalt)" }}><Icon n="cal" /></span>
          <div><h3>Nothing booked yet</h3><div className="muted small">Pick a weekly class and we'll save the seat every week.</div></div>
          <Link className="btn" href="/parent/book">Book a class</Link></div>
      )}

      <div className="stack sec">
        {sub.some((s) => s.status === "past_due") && <div className="flash err"><Icon n="alert" /><span>Your last autopay payment didn't go through. <Link href="/parent/billing">Update your card</Link>.</span></div>}
        {kids.length > 0 && sub.length === 0 && <div className="flash info"><Icon n="card" /><span>No plan yet. <Link href="/parent/billing">Choose a monthly plan</Link> to turn on autopay.</span></div>}
        {nCredits > 0 && (
          <div className="ticket"><Icon n="star" /><div>{nCredits} make-up credit{nCredits > 1 ? "s" : ""}: {credits.map((c) => `${c.student.split(" ")[0]} ${c.n}`).join(", ")}
            <div className="tiny" style={{ fontWeight: 600 }}>Use by {fmtDate(credits.map((c) => c.next).sort()[0])}. Any open class works.</div></div>
            <Link className="btn sm" href="/parent/book?tab=once">Book a make-up</Link></div>)}
      </div>

      <section className="sec">
        <div className="sec-h"><h2>Your kids</h2><Link className="btn sm line" href="/parent/kids"><Icon n="plus" />Add a child</Link></div>
        {kids.length === 0 ? (
          <div className="card"><Empty art="bookdoor" title="Let's add your first reader">Add your child, book a free 30-minute assessment, and we'll place them in the right group.
            <div style={{ marginTop: 12 }}><Link className="btn" href="/parent/kids">Add your child</Link></div></Empty></div>
        ) : (
          <div className="grid">{kids.map((k) => {
            const w = weekly.filter((x) => x.student_id === k.id);
            const last = notes.find((n) => n.student_id === k.id && n.note_for_parent);
            return (
              <div className="card kid" key={k.id}>
                <div className="row"><Avatar name={k.name} size="l" /><div><h3>{k.name}</h3><div className="muted small">{k.grade === "K" ? "Kindergarten" : `${k.grade} grade`}</div></div></div>
                {w.length === 0 ? <div className="muted small">No weekly class yet. <Link href={`/parent/book?kid=${k.id}`}><b>Find one</b></Link></div> : (
                  <div className="list">{w.map((x) => (
                    <div key={x.id} className="spread" style={{ padding: "6px 0" }}>
                      <div><b className="small">{x.title}</b><div className="muted tiny">{DAYS[x.weekday]}s, {fmtTime(minToTime(x.start_min))}{x.tutor ? ` · ${x.tutor}` : ""}</div></div>
                      <form action={stopWeekly}><input type="hidden" name="enrollment_id" value={x.id} /><button className="small ghost" title="Stop this weekly seat">Stop weekly</button></form>
                    </div>))}</div>)}
                {last && <div className="quote"><div className="tiny muted" style={{ fontWeight: 800, marginBottom: 2 }}>Latest note{last.tutor ? ` from ${last.tutor}` : ""}</div>“{last.note_for_parent}”</div>}
              </div>);
          })}</div>
        )}
      </section>

      <div className="grid2 sec">
        <section className="card">
          <div className="sec-h"><h2>Coming up</h2><Link className="btn sm sun" href="/parent/book"><Icon n="plus" />Book</Link></div>
          <p className="muted small">Cancel at least {policy.cancelHours} hours ahead and you get a make-up credit.</p>
          {upcoming.length === 0 ? <Empty art="reading" title="Nothing in the next 3 weeks">Book a weekly seat and it shows up here.</Empty> : (
            <div className="list">{[...byDay].map(([d, items]) => (
              <div key={d}>
                <div className="daylab">{dayLabel(d)}</div>
                {items.map((b) => (
                  <div className="li" key={b.id} data-day={fmtDate(d)}>
                    <span className="time small">{fmtTime(b.starts_at.slice(11, 16))}</span>
                    <div><b>{b.title}</b>{PAID[b.paid_with] && <> <span className={`pill ${PAID[b.paid_with][0]}`}>{PAID[b.paid_with][1]}</span></>}
                      <div className="muted small">{b.student.split(" ")[0]}{b.tutor ? ` · ${b.tutor}` : ""}</div></div>
                    <CancelBtn b={b} />
                  </div>))}
              </div>))}</div>)}
        </section>
        <section className="card">
          <h2>Notes from teachers</h2>
          {notes.length === 0 ? <Empty art="notes" title="Notes arrive after each class">The teacher writes what your child worked on and what to practice at home.</Empty> : (
            <div className="list">{notes.map((n, i) => (
              <div className="entry" key={i}>
                <Avatar name={n.student} size="s" />
                <div>
                  <div className="row" style={{ gap: 8 }}><b>{n.student.split(" ")[0]}</b><span className="muted small">{n.title} · {fmtDate(n.starts_at)}</span>
                    {n.attendance && <span className={`stamp ${n.attendance === "present" ? "ok" : n.attendance === "late" ? "warn" : "bad"}`} style={{ background: "none" }}>{n.attendance === "present" ? "Here" : n.attendance === "late" ? "Late" : "Absent"}</span>}</div>
                  {n.note_for_parent && <p className="note">{n.note_for_parent}</p>}
                  {n.tutor && <div className="muted tiny" style={{ marginTop: 4 }}>{n.tutor}</div>}
                </div>
              </div>))}</div>)}
        </section>
      </div>
    </>
  );
}
