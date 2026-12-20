import { NextResponse } from "next/server";
import { sendDueReminders } from "@/lib/notify";
import { fillSchedule } from "@/lib/scheduling";

// Call every 15-60 minutes (Vercel Cron, Render cron, or any uptime pinger) with Authorization: Bearer $CRON_SECRET.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  fillSchedule();
  const sent = await sendDueReminders();
  return NextResponse.json({ ok: true, reminders: sent });
}
