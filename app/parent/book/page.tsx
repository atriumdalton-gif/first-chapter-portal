import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { all } from "@/lib/db";
import { fillSchedule, standingSeats, openCredits, hadAssessment, type Group } from "@/lib/scheduling";
import { policy } from "@/lib/brand";
import { today, addDays, fmtDate, fmtTime, minToTime, DAYS, nowLocal, money } from "@/lib/time";
import { Flash, type SP } from "@/components/Flash";
import { PageHead, Avatar, Dots, Empty } from "@/components/Ui";
import { Icon } from "@/components/Icon";
import { book } from "../actions";

// "K-2" / "3-5" / "K-5" -> does this grade fit?
const gnum = (g: string) => (g.startsWith("Pre") ? -1 : g.startsWith("K") ? 0 : parseInt(g));
function fits(range: string, grade: string) {
  const [a, b = a] = range.split("-").map((x) => gnum(x.trim()));
  const g = gnum(grade);
  return Number.isNaN(a) || (g >= a && g <= b);
}

export default async function Book({ searchParams }: { searchParams: SP }) {
  const u = await requireRole("parent");
  const sp = await searchParams;
  fillSchedule();
  const kids = all<{ id: number; name: string; grade: string }>("SELECT * FROM students WHERE parent_id=? AND active=1 ORDER BY name", u.id);
  if (kids.length === 0) return <div className="card"><Empty art="bookdoor" title="Add your child first">Then come back here to pick a class.<div style={{ marginTop: 12 }}><Link className="btn" href="/parent/kids">Add your child</Link></div></Empty></div>;
  const kid = kids.find((k) => String(k.id) === sp.kid) ?? kids[0];
  const groups = all<Group & { tutor: string | null }>("SELECT g.*, t.name tutor FROM groups g LEFT JOIN users t ON t.id=g.tutor_id WHERE g.active=1 ORDER BY weekday, start_min");
  groups.sort((x, y) => Number(fits(y.grades, kid.grade)) - Number(fits(x.grades, kid.grade)));
  const mine = new Set(all<{ group_id: number }>("SELECT group_id FROM enrollments WHERE student_id=? AND (end_date IS NULL OR end_date >= ?)", kid.id, today()).map((r) => r.group_id));
  const sessions = all<{ id: number; starts_at: string; title: string; capacity: number; taken: number; tutor: string | null; mine: number }>(
    `SELECT s.id, s.starts_at, s.title, s.capacity, t.name tutor,
       (SELECT COUNT(*) FROM bookings b WHERE b.session_id=s.id AND b.status='booked') taken,
       (SELECT COUNT(*) FROM bookings b WHERE b.session_id=s.id AND b.status='booked' AND b.student_id=?) mine
     FROM sessions s LEFT JOIN users t ON t.id=s.tutor_id
     WHERE s.status='scheduled' AND s.kind='class' AND s.starts_at > ? AND s.starts_at < ? ORDER BY s.starts_at`, kid.id, nowLocal(), addDays(today(), 14));
  const credits = openCredits(kid.id);
  const assessed = hadAssessment(kid.id);
  const assessSlots = assessed ? [] : all<{ id: number; starts_at: string; tutor: string | null }>(
    `SELECT s.id, s.starts_at, t.name tutor FROM sessions s LEFT JOIN users t ON t.id=s.tutor_id
     WHERE s.kind='assessment' AND s.status='scheduled' AND s.starts_at > ?
       AND (SELECT COUNT(*) FROM bookings b WHERE b.session_id=s.id AND b.status='booked') < s.capacity
     ORDER BY s.starts_at LIMIT 8`, nowLocal());

  const tab = sp.tab === "once" ? "once" : sp.tab === "assess" && !assessed ? "assess" : "weekly";
  const fname = kid.name.split(" ")[0];
  const q = (t: string) => `/parent/book?kid=${kid.id}&tab=${t}`;
  const art = (title: string) => /math/i.test(title) ? "math" : /read|phonics|book/i.test(title) ? "reading" : "group";
  const byDay = new Map<string, typeof sessions>();
  for (const s of sessions) { const d = s.starts_at.slice(0, 10); byDay.set(d, [...(byDay.get(d) ?? []), s]); }

  return (
    <>
      <Flash sp={sp} />
      <PageHead title="Book a class" sub="Small groups of up to 4 kids with a certified teacher." />
      <div className="kidpick" role="group" aria-label="Booking for">
        {kids.map((k) => <Link key={k.id} href={`/parent/book?kid=${k.id}&tab=${tab}`} className={`btn line ${k.id === kid.id ? "on" : ""}`} aria-current={k.id === kid.id ? "true" : undefined}><Avatar name={k.name} size="s" />{k.name.split(" ")[0]} · {k.grade}</Link>)}
      </div>
      <nav className="tabsx" aria-label="Kind of booking">
        <Link href={q("weekly")} aria-current={tab === "weekly" ? "page" : undefined}>Weekly class</Link>
        <Link href={q("once")} aria-current={tab === "once" ? "page" : undefined}>One-time{credits.length > 0 && <span className="pill ok" style={{ marginLeft: 6 }}>{credits.length} credit{credits.length > 1 ? "s" : ""}</span>}</Link>
        {!assessed && <Link href={q("assess")} aria-current={tab === "assess" ? "page" : undefined}>Free assessment</Link>}
      </nav>

      {tab === "weekly" && (<>
        {!assessed && (
          <Link href={q("assess")} className="ticket" style={{ textDecoration: "none", marginBottom: 18 }}><Icon n="star" />
            <div>New here? Start with a free 30-minute assessment<div className="tiny" style={{ fontWeight: 600 }}>One-on-one, so we place {fname} in the right group.</div></div>
            <span className="btn sm">See times</span></Link>)}
        <p className="muted" style={{ marginBottom: 14 }}>Same day and time every week. {fname} is booked automatically and you can skip any week.</p>
        <div className="grid">
          {groups.map((g) => {
            const taken = standingSeats(g.id), left = g.capacity - taken, fit = fits(g.grades, kid.grade);
            return (
              <div key={g.id} className={`card cls slot ${left <= 0 ? "full" : ""}`}>
                <img src={`/art/${art(g.title)}.webp`} alt="" />
                <div className="b">
                  <div className="spread"><h3>{g.title}</h3><span className={`pill ${fit ? "ok" : ""}`}>{fit ? `Grades ${g.grades} ✓` : `Grades ${g.grades}`}</span></div>
                  <div className="muted small">{DAYS[g.weekday]}s · {fmtTime(minToTime(g.start_min))} · {g.duration_min} min{g.tutor ? ` · ${g.tutor}` : ""}</div>
                  <div className="spread" style={{ marginTop: "auto", paddingTop: 6 }}>
                    <span className="row small" style={{ gap: 8 }}><Dots taken={Math.min(taken, g.capacity)} cap={g.capacity} /><span className="muted">{left <= 0 ? "Full" : `${left} seat${left > 1 ? "s" : ""} open`}</span></span>
                    {mine.has(g.id) ? <span className="pill ok"><Icon n="check" />Enrolled</span> : left > 0 && (
                      <form action={book}><input type="hidden" name="kind" value="weekly" /><input type="hidden" name="group_id" value={g.id} /><input type="hidden" name="student_id" value={kid.id} />
                        <button className="small">Join weekly</button></form>)}
                  </div>
                </div>
              </div>);
          })}
        </div>
      </>)}

      {tab === "once" && (
        <div className="card">
          <h2>One-time class, next 2 weeks</h2>
          <p className="muted small">For a make-up or extra help before a test. {credits.length > 0
            ? <b>{fname} has {credits.length} make-up credit{credits.length > 1 ? "s" : ""} (next one expires {fmtDate(credits[0].expires_on)}), so the next booking is free.</b>
            : <>Without a make-up credit it's a {money(policy.dropInCents)} drop-in, added to your next bill.</>}</p>
          {sessions.length === 0 ? <Empty art="group" title="No open classes in the next 2 weeks">Call us and we'll find a time.</Empty> : (
            <div className="list">{[...byDay].map(([d, items]) => (
              <div key={d}><div className="daylab">{fmtDate(d)}</div>
                {items.map((s) => {
                  const left = s.capacity - s.taken;
                  return (
                    <div className="li" key={s.id}>
                      <span className="time small">{fmtTime(s.starts_at.slice(11, 16))}</span>
                      <div><b>{s.title}</b><div className="muted small row" style={{ gap: 8 }}><Dots taken={Math.min(s.taken, s.capacity)} cap={s.capacity} />{left <= 0 ? "Full" : `${left} open`}{s.tutor ? ` · ${s.tutor}` : ""}</div></div>
                      {s.mine ? <span className="pill ok">Booked</span> : left > 0 ? (
                        <form action={book}><input type="hidden" name="kind" value="once" /><input type="hidden" name="session_id" value={s.id} /><input type="hidden" name="student_id" value={kid.id} />
                          <button className={`small ${credits.length ? "" : "ghost"}`}>{credits.length ? "Use make-up credit" : `Book (${money(policy.dropInCents)})`}</button></form>) : <span />}
                    </div>);
                })}</div>))}</div>)}
        </div>)}

      {tab === "assess" && (
        <div className="grid2">
          <div className="card cls"><img src="/art/assess.webp" alt="" className="assess-img" style={{ height: 220 }} />
            <div className="b"><h2>Start with a free 30-minute assessment</h2>
              <p className="muted">One-on-one with a teacher. We listen to {fname} read, try a few math problems, and recommend the right weekly group. No charge and no commitment.</p></div></div>
          <div className="card">
            <h3 style={{ marginBottom: 12 }}>Pick a time</h3>
            {assessSlots.length === 0 ? <p className="muted">No open times right now. Call us and we'll find one.</p> : (
              <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 10 }}>{assessSlots.map((a) => (
                <form key={a.id} action={book}><input type="hidden" name="kind" value="once" /><input type="hidden" name="session_id" value={a.id} /><input type="hidden" name="student_id" value={kid.id} />
                  <button className="gold" style={{ width: "100%", flexDirection: "column", gap: 0, lineHeight: 1.2, padding: "10px 8px" }}><span className="tiny">{fmtDate(a.starts_at)}</span>{fmtTime(a.starts_at.slice(11, 16))}</button></form>))}</div>)}
          </div>
        </div>)}
    </>
  );
}
