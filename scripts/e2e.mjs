import { createRequire } from "node:module"; const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const B = "http://localhost:3000", S = "/tmp/e2e/shots/";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const fail = [];
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail.push(m); };
async function as(email) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => fail.push("pageerror " + e));
  await p.goto(B + "/login");
  await p.fill("input[name=email]", email); await p.fill("input[name=password]", "demo1234");
  await p.click("button:has-text('Log in')"); await p.waitForTimeout(1800);
  return p;
}
const txt = (p) => p.locator("main").innerText();

// Parent
let p = await as("parent@demo.test");
check(p.url().endsWith("/parent"), "parent lands on /parent");
let t = await txt(p);
check(t.includes("Coming up") && t.includes("Maya Lee"), "parent sees upcoming sessions");
check(await p.locator("text=First Chapter").count() > 0, "brand shows First Chapter Tutoring");
check(t.includes("Notes from teachers") && /Here|Late|Absent/.test(t), "parent sees notes and attendance");
await p.screenshot({ path: S + "1-parent-home.png", fullPage: true });
await p.goto(B + "/parent/book?kid=2"); // Eli
await p.screenshot({ path: S + "2-parent-book.png", fullPage: true });
const join = p.locator("form:has(input[value=weekly]) button:has-text('Join weekly')").first();
await join.click(); await p.waitForTimeout(1800);
check((await txt(p)).includes("weekly seat"), "parent joins a weekly class: " + (await p.locator(".flash").first().innerText().catch(() => "no flash")));
// one-off booking
await p.goto(B + "/parent/book?kid=1&tab=once");
await p.locator("button:has-text('Use make-up credit')").first().click(); await p.waitForURL(/parent\?ok=/, { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(1800);
check((await txt(p)).includes("using a make-up credit"), "Maya's one-time booking uses her make-up credit");
// Eli has no credit: drop-in
await p.goto(B + "/parent/book?kid=2&tab=once");
await p.locator("button:has-text('Book ($60)')").first().click(); await p.waitForURL(/parent\?ok=/, { timeout: 8000 }).catch(() => {});
check((await txt(p)).includes("$60 drop-in"), "Eli's one-time booking is a $60 drop-in");
// free assessment for Eli
await p.goto(B + "/parent/book?kid=2");
check((await txt(p)).includes("free 30-minute assessment"), "book page offers a free assessment");
await p.goto(B + "/parent/book?kid=2&tab=assess");
await p.locator("form:has(input[value=once]) button.gold").first().click(); await p.waitForURL(/parent\?ok=/, { timeout: 8000 }).catch(() => {});
check((await txt(p)).includes("Free assessment booked"), "parent books the free assessment");
await p.goto(B + "/parent/book?kid=2");
check(!(await txt(p)).includes("free 30-minute assessment"), "assessment offer disappears after booking");
await p.goto(B + "/parent");
// cancel
await p.locator(".li[data-day^=Thu] button:has-text(\"Can't make it\")").first().click(); await p.waitForURL(/ok=Cancelled/, { timeout: 8000 }).catch(() => {});
check((await p.locator(".flash").first().innerText()).includes("earned a make-up credit"), "cancelling 24h+ ahead earns a make-up credit");
check((await txt(p)).includes("make-up credit"), "parent home shows make-up credits");
// billing demo
await p.goto(B + "/parent/billing");
await p.locator("input[name=plan_id]").nth(2).check();
await p.click("button:has-text('Continue to payment')"); await p.waitForTimeout(1800);
check((await txt(p)).includes("Payment received"), "demo checkout records payment");
await p.screenshot({ path: S + "3-parent-billing.png", fullPage: true });
// can't touch other family's booking
const r = await p.context().request.get(B + "/admin"); check(!(await r.text()).includes("Monthly recurring revenue"), "parent blocked from admin");

// Signup new family
const ctx2 = await browser.newContext(); const n = await ctx2.newPage();
await n.goto(B + "/signup");
await n.fill("input[name=name]", "Taylor Brooks"); await n.fill("input[name=email]", "taylor@demo.test"); await n.fill("input[name=password]", "password123");
await n.click("button:has-text('Create account')"); await n.waitForURL(/kids/, { timeout: 10000 }).catch(() => {});
check(n.url().includes("/parent/kids"), "signup goes to add kids");
await n.fill("input[name=name]", "Zoe Brooks"); await n.selectOption("select[name=grade]", "1st");
await n.click("button:has-text('Add child')"); await n.waitForURL(/parent\/book/, { timeout: 8000 }).catch(() => {});
check(n.url().includes("/parent/book"), "after adding kid, goes to booking");
// fill Monday Reading K-2 (cap 4: Maya, Ava already) -> join, then check seats
await n.locator(".slot:has-text('Grades K-2 ✓') >> button:has-text('Join weekly')").first().click(); await n.waitForURL(/parent\?ok=/, { timeout: 8000 }).catch(() => {});
check((await n.locator(".flash").first().innerText()).includes("weekly seat"), "new family joins Monday reading");

// Tutor
const tu = await as("tutor@demo.test");
check(tu.url().endsWith("/tutor"), "tutor lands on /tutor");
// find a Tuesday (Ms. Rivera teaches Tue) in the future
let d = new Date(); for (let i = 0; i < 8; i++) { const x = new Date(d.getTime() + i * 864e5); if (x.getUTCDay() === 2) { d = x; break; } }
const day = d.toISOString().slice(0, 10);
await tu.goto(B + "/tutor?date=" + day);
await tu.screenshot({ path: S + "4-tutor.png", fullPage: true });
const hasRoster = await tu.locator("input[name^=att_]").count();
check(hasRoster > 0, "tutor sees roster on " + day);
if (hasRoster) {
  await tu.locator("input[name^=att_][value=present]").first().check({ force: true });
  await tu.locator("textarea[name^=note_]").first().fill("Read two chapters aloud with great expression. Practice sight words at home.");
  await tu.click("button:has-text('Save and send notes')"); await tu.waitForTimeout(1800);
  check((await tu.locator(".flash").first().innerText()).includes("Saved"), "tutor saves attendance + note");
}
// tutor cannot open admin
await tu.goto(B + "/admin"); check(tu.url().endsWith("/tutor"), "tutor redirected away from admin");

// Admin
const a = await as("admin@demo.test");
check(a.url().endsWith("/admin"), "owner lands on dashboard");
t = await txt(a);
check(t.includes("Monthly recurring revenue") && t.includes("To do"), "dashboard shows KPIs and needs-attention");
check(t.includes("drop-in") && t.includes("Eli Lee"), "dashboard lists the drop-in to collect");
check(t.includes("New families"), "dashboard lists booked assessments");
await a.locator("form:has(input[name=booking_id]) button:has-text('Mark paid')").first().click(); await a.waitForURL(/ok=/, { timeout: 8000 }).catch(() => {});
check((await txt(a)).includes("Drop-in marked paid"), "owner marks drop-in paid");
await a.screenshot({ path: S + "5-admin-dashboard.png", fullPage: true });
await a.goto(B + "/admin/outbox");
check((await txt(a)).includes("New session note"), "note email logged in outbox");
await a.goto(B + "/admin/schedule"); await a.screenshot({ path: S + "6-admin-schedule.png", fullPage: true });
// add one-off session tomorrow 4pm -> reminder should go
// a session 3 hours from now (center time), so its reminder is due
const soon = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(Date.now() + 3 * 3600e3));
const tomorrow = soon.slice(0, 10), startT = soon.slice(11, 16);
await a.goto(B + "/admin/schedule?date=" + tomorrow);
await a.fill("input[name=date]", tomorrow); await a.fill("input[name=start]", startT);
await a.click("form:has(input[name=date]) button:has-text('Add')"); await a.waitForTimeout(1800);
check((await a.locator(".flash").first().innerText()).includes("Session added"), "owner adds one-off session");
// parent books it
await p.goto(B + "/parent/book?kid=1&tab=once");
const row = p.locator(`.li:has-text('Make-up session') >> button`);
check(await row.count() > 0, "parent sees the make-up session");
if (await row.count()) { await row.first().click(); await p.waitForTimeout(1800); }
await a.goto(B + "/admin"); await a.click("button:has-text('Send due reminders now')"); await a.waitForTimeout(1800);
const fl = await a.locator(".flash").first().innerText(); console.log("  " + fl);
check(/[1-9]\d* sent/.test(fl), "reminder sent for session within 24h");
await a.goto(B + "/admin/classes"); await a.screenshot({ path: S + "7-admin-classes.png", fullPage: true });
check((await txt(a)).includes("STAAR"), "classes page lists classes");
// cancel session & notify
await a.goto(B + "/admin/schedule?date=" + tomorrow);
await a.locator("tr:has-text('Make-up session') button:has-text('Cancel')").first().click(); await a.waitForTimeout(1800);
check((await a.locator(".flash").first().innerText()).includes("families emailed"), "owner cancels session and families are emailed");
await a.goto(B + "/admin/outbox"); check((await txt(a)).includes("has a make-up credit"), "cancellation email promises a make-up credit");
await a.goto(B + "/admin/billing"); await a.screenshot({ path: S + "8-admin-billing.png", fullPage: true });
for (const path of ["/admin/families", "/admin/staff", "/admin/outbox", "/parent/settings"]) { const res = await a.goto(B + path); check(res.status() === 200, "loads " + path); }
await a.goto(B + "/admin/outbox"); await a.screenshot({ path: S + "9-admin-messages.png", fullPage: true });

// capacity: fill a 4-seat weekly class
console.log(fail.length ? `\n${fail.length} FAILED:\n` + fail.join("\n") : "\nALL PASSED");
await browser.close();
