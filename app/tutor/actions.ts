"use server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { get, run } from "@/lib/db";
import { notifyNote } from "@/lib/notify";

export async function saveRoster(fd: FormData) {
  const u = await requireRole("tutor");
  const sessionId = Number(fd.get("session_id"));
  const s = get<{ tutor_id: number | null; starts_at: string }>("SELECT * FROM sessions WHERE id=?", sessionId);
  if (!s || (u.role !== "admin" && s.tutor_id !== u.id)) throw new Error("Not your session");
  const ids = fd.getAll("booking_id").map(Number);
  for (const id of ids) {
    const prev = get<{ note_for_parent: string | null }>("SELECT note_for_parent FROM bookings WHERE id=? AND session_id=?", id, sessionId);
    if (!prev) continue;
    const att = String(fd.get(`att_${id}`) || "") || null;
    const note = String(fd.get(`note_${id}`) || "").trim() || null;
    const priv = String(fd.get(`priv_${id}`) || "").trim() || null;
    run("UPDATE bookings SET attendance=?, note_for_parent=?, note_private=? WHERE id=?", att, note, priv, id);
    if (note && note !== prev.note_for_parent) await notifyNote(id);
  }
  if (fd.get("complete")) run("UPDATE sessions SET status='completed' WHERE id=?", sessionId);
  redirect(`/tutor?date=${s.starts_at.slice(0, 10)}${fd.get("all") ? "&all=1" : ""}&ok=${encodeURIComponent("Saved. Parents with new notes were emailed.")}#s${sessionId}`);
}
