// All session times are stored as local wall-clock strings in the center's time zone: "YYYY-MM-DDTHH:MM".
export const TZ = process.env.CENTER_TZ || "America/Chicago";

export function nowLocal(d: Date = new Date()): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(d).map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export const today = () => nowLocal().slice(0, 10);

// Pure calendar math on local strings (no DST surprises because we never convert to UTC).
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
export function weekday(date: string): number {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun
}
export function addMinutesLocal(local: string, mins: number): string {
  const [date, time] = local.split("T");
  const [h, mi] = time.split(":").map(Number);
  const total = h * 60 + mi + mins;
  const days = Math.floor(total / 1440);
  const rem = ((total % 1440) + 1440) % 1440;
  return `${addDays(date, days)}T${pad(Math.floor(rem / 60))}:${pad(rem % 60)}`;
}
export function hoursUntil(local: string): number {
  return minutesBetween(nowLocal(), local) / 60;
}
export function minutesBetween(a: string, b: string): number {
  const toMin = (s: string) => {
    const [date, time] = s.split("T");
    const [y, m, d] = date.split("-").map(Number);
    const [h, mi] = time.split(":").map(Number);
    return Date.UTC(y, m - 1, d) / 60000 + h * 60 + mi;
  };
  return toMin(b) - toMin(a);
}
export const pad = (n: number) => String(n).padStart(2, "0");
export const minToTime = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
export const timeToMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function fmtTime(t: string): string {
  const [h, m] = t.split(":").map(Number);
  const ampm = h >= 12 ? "PM" : "AM";
  return `${((h + 11) % 12) + 1}:${pad(m)} ${ampm}`;
}
export function fmtDate(local: string): string {
  const [y, m, d] = local.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
}
export const fmtWhen = (local: string) => `${fmtDate(local)}, ${fmtTime(local.slice(11, 16))}`;
export const money = (cents: number) => `$${(cents / 100).toFixed(2).replace(/\.00$/, "")}`;
