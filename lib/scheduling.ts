import { all, get, run, tx } from "./db";
import { policy } from "./brand";
import { addDays, today, weekday, minToTime, hoursUntil } from "./time";

export type Group = { id: number; title: string; subject: string; grades: string; tutor_id: number | null; weekday: number; start_min: number; duration_min: number; capacity: number; active: number };

/** Next date (>= from) that falls on the given weekday. */
export function nextOnWeekday(from: string, wd: number) {
  return addDays(from, (wd - weekday(from) + 7) % 7);
}

/**
 * Creates dated sessions for every active group for the next N weeks, then books
 * every student with a standing weekly seat into them. Safe to run any time (idempotent).
 */
export function fillSchedule(weeks = policy.bookAheadWeeks) {
  const start = today();
  const end = addDays(start, weeks * 7);
  const groups = all<Group>("SELECT * FROM groups WHERE active = 1");
  tx(() => {
    for (const g of groups) {
      for (let d = nextOnWeekday(start, g.weekday); d <= end; d = addDays(d, 7)) {
        run(
          `INSERT OR IGNORE INTO sessions (group_id, title, tutor_id, starts_at, duration_min, capacity)
           VALUES (?,?,?,?,?,?)`,
          g.id, g.title, g.tutor_id, `${d}T${minToTime(g.start_min)}`, g.duration_min, g.capacity,
        );
      }
    }
    // Standing seats -> bookings (skips sessions the family cancelled, since the row already exists)
    run(
      `INSERT OR IGNORE INTO bookings (session_id, student_id, enrollment_id)
       SELECT s.id, e.student_id, e.id FROM enrollments e
       JOIN sessions s ON s.group_id = e.group_id AND s.status = 'scheduled'
       JOIN students st ON st.id = e.student_id AND st.active = 1
       WHERE substr(s.starts_at,1,10) >= e.start_date
         AND (e.end_date IS NULL OR substr(s.starts_at,1,10) <= e.end_date)
         AND substr(s.starts_at,1,10) >= ?`,
      start,
    );
  });
}

export function seatsTaken(sessionId: number): number {
  return get<{ n: number }>("SELECT COUNT(*) n FROM bookings WHERE session_id = ? AND status = 'booked'", sessionId)!.n;
}

/** Seats taken in every future meeting of a group by standing enrollments (for "every week" booking). */
export function standingSeats(groupId: number): number {
  return get<{ n: number }>(
    "SELECT COUNT(*) n FROM enrollments WHERE group_id = ? AND (end_date IS NULL OR end_date >= ?)", groupId, today(),
  )!.n;
}

export class BookingError extends Error {}

export type PaidWith = "plan" | "credit" | "dropin" | "free";

/** Unused, unexpired make-up credits for a child, oldest first. */
export function openCredits(studentId: number) {
  return all<{ id: number; reason: string; expires_on: string }>(
    "SELECT id, reason, expires_on FROM makeup_credits WHERE student_id = ? AND used_booking_id IS NULL AND expires_on >= ? ORDER BY expires_on",
    studentId, today());
}

export function hadAssessment(studentId: number): boolean {
  return !!get("SELECT 1 FROM bookings b JOIN sessions s ON s.id=b.session_id WHERE b.student_id=? AND s.kind='assessment' AND b.status='booked'", studentId);
}

/**
 * Books a single session. A free assessment is free (one per child); otherwise a make-up credit
 * is used if the child has one, else it's a $60 drop-in.
 */
export function bookOnce(sessionId: number, studentId: number): { bookingId: number; paidWith: PaidWith } {
  return tx(() => {
    const s = get<{ capacity: number; status: string; starts_at: string; kind: string }>("SELECT * FROM sessions WHERE id = ?", sessionId);
    if (!s || s.status !== "scheduled") throw new BookingError("That session isn't available.");
    if (hoursUntil(s.starts_at) < 0) throw new BookingError("That session already started.");
    const existing = get<{ id: number; status: string }>("SELECT id, status FROM bookings WHERE session_id = ? AND student_id = ?", sessionId, studentId);
    if (existing?.status === "booked") throw new BookingError("Already booked.");
    if (seatsTaken(sessionId) >= s.capacity) throw new BookingError("That session is full.");
    clashCheck(studentId, s.starts_at, sessionId);
    let paidWith: PaidWith;
    if (s.kind === "assessment") {
      if (hadAssessment(studentId)) throw new BookingError("Your child already has a free assessment booked.");
      paidWith = "free";
    } else paidWith = openCredits(studentId).length ? "credit" : "dropin";
    let bookingId: number;
    if (existing) {
      run("UPDATE bookings SET status='booked', cancelled_late=0, paid_with=?, dropin_status=?, enrollment_id=NULL WHERE id = ?", paidWith, paidWith === "dropin" ? "owed" : null, existing.id);
      bookingId = existing.id;
    } else {
      bookingId = Number(run("INSERT INTO bookings (session_id, student_id, paid_with, dropin_status) VALUES (?,?,?,?)", sessionId, studentId, paidWith, paidWith === "dropin" ? "owed" : null).lastInsertRowid);
    }
    if (paidWith === "credit") run("UPDATE makeup_credits SET used_booking_id = ? WHERE id = ?", bookingId, openCredits(studentId)[0].id);
    return { bookingId, paidWith };
  });
}

function giveCredit(bookingId: number, studentId: number, reason: string) {
  run("INSERT OR IGNORE INTO makeup_credits (student_id, source_booking_id, reason, expires_on) VALUES (?,?,?,?)",
    studentId, bookingId, reason, addDays(today(), policy.makeupDays));
}

export function enrollWeekly(groupId: number, studentId: number) {
  const g = get<Group>("SELECT * FROM groups WHERE id = ? AND active = 1", groupId);
  if (!g) throw new BookingError("That class isn't available.");
  if (standingSeats(groupId) >= g.capacity) throw new BookingError("That weekly class is full. Book single sessions or join another time.");
  const dup = get("SELECT 1 FROM enrollments WHERE group_id = ? AND student_id = ? AND (end_date IS NULL OR end_date >= ?)", groupId, studentId, today());
  if (dup) throw new BookingError("Already enrolled in this class.");
  const other = get("SELECT 1 FROM enrollments e JOIN groups g ON g.id = e.group_id WHERE e.student_id = ? AND g.weekday = ? AND g.start_min = ? AND (e.end_date IS NULL OR e.end_date >= ?)", studentId, g.weekday, g.start_min, today());
  if (other) throw new BookingError("Your child already has a weekly class at that time.");
  run("INSERT INTO enrollments (group_id, student_id, start_date) VALUES (?,?,?)", groupId, studentId, today());
  fillSchedule();
}

export function endEnrollment(enrollmentId: number) {
  const t = today();
  tx(() => {
    run("UPDATE enrollments SET end_date = ? WHERE id = ?", addDays(t, -1), enrollmentId);
    run(
      `UPDATE bookings SET status = 'cancelled' WHERE enrollment_id = ? AND status = 'booked'
       AND session_id IN (SELECT id FROM sessions WHERE starts_at >= ?)`, enrollmentId, t,
    );
  });
}

/**
 * Parents can cancel any time. 24+ hours ahead: a plan or make-up seat earns a make-up credit, and a drop-in
 * isn't charged. Inside 24 hours: no credit, and a drop-in is still owed.
 */
export function cancelBooking(bookingId: number): { late: boolean; credit: boolean; paidWith: PaidWith } {
  return tx(() => {
    const b = get<{ starts_at: string; status: string; student_id: number; paid_with: PaidWith; title: string }>(
      "SELECT s.starts_at, s.title, b.status, b.student_id, b.paid_with FROM bookings b JOIN sessions s ON s.id = b.session_id WHERE b.id = ?", bookingId);
    if (!b || b.status !== "booked") throw new BookingError("Nothing to cancel.");
    const h = hoursUntil(b.starts_at);
    if (h < 0) throw new BookingError("That session already started.");
    const late = h < policy.cancelHours;
    run("UPDATE bookings SET status='cancelled', cancelled_late=? WHERE id = ?", late ? 1 : 0, bookingId);
    let credit = false;
    if (!late && (b.paid_with === "plan" || b.paid_with === "credit")) {
      giveCredit(bookingId, b.student_id, `Cancelled ${b.title} ahead of time`);
      credit = true;
    }
    if (!late && b.paid_with === "dropin") run("UPDATE bookings SET dropin_status='waived' WHERE id = ?", bookingId);
    return { late, credit, paidWith: b.paid_with };
  });
}

/** The center cancels a session: every child booked in it gets a make-up credit (drop-ins aren't charged). */
export function centerCancel(sessionId: number) {
  tx(() => {
    const booked = all<{ id: number; student_id: number; paid_with: PaidWith }>("SELECT id, student_id, paid_with FROM bookings WHERE session_id=? AND status='booked'", sessionId);
    for (const b of booked) {
      if (b.paid_with === "dropin") run("UPDATE bookings SET dropin_status='waived' WHERE id=?", b.id);
      else if (b.paid_with !== "free") giveCredit(b.id, b.student_id, "Center cancelled a session");
    }
    run("UPDATE sessions SET status='cancelled' WHERE id=?", sessionId);
  });
}

function clashCheck(studentId: number, startsAt: string, exceptSession: number) {
  const c = get("SELECT 1 FROM bookings b JOIN sessions s ON s.id = b.session_id WHERE b.student_id = ? AND b.status='booked' AND s.starts_at = ? AND s.id != ?", studentId, startsAt, exceptSession);
  if (c) throw new BookingError("Your child already has a session at that time.");
}
