# First Chapter Tutoring: parent portal (prototype)

Our own version of Teachworks for First Chapter Tutoring: parents book their kids into small-group classes,
pay on autopay, and read tutor notes. Tutors take attendance. The owner runs the schedule, families and billing.

Name, colors, prices and center rules live in `lib/brand.ts` and the plans table (owner can edit prices in the app).

**Pricing (matches the website):** $60 per child per hour; monthly autopay of $240 for 1 hour a week, $480 for 2, $720 for 3;
a free 30-minute assessment for every new child. **Make-up policy:** cancel at least 24 hours ahead (or the center cancels)
and the child gets a make-up credit, good for 60 days, for any open session.

## Run it

Needs Node 22.13 or newer (it uses Node's built-in SQLite, so there is no database to install).

```bash
npm install
npm run seed      # demo data; wipes data/portal.db
npm run build && npm start   # or: npm run dev
```

Open http://localhost:3000. Every demo login uses password `demo1234`:

| Who | Email |
|---|---|
| Owner (admin) | admin@demo.test |
| Tutor | tutor@demo.test (also tutor2@demo.test) |
| Parent with 2 kids | parent@demo.test |

Without any keys, payments and messages run in **demo mode**: checkout marks plans paid, and reminders are logged
on the owner's Messages page instead of being sent. Copy `.env.example` to `.env.local` to turn the real services on.

## Put the demo online (free)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/atriumdalton-gif/first-chapter-portal)

Sign in to Render with GitHub, click the button, then **Deploy Blueprint**. It builds in about 3 to 5 minutes and gives a
`*.onrender.com` link. The free plan sleeps after 15 minutes without visits (the first visit then takes about a minute) and
re-creates the demo data on every restart. For real families, switch to a paid plan with a disk or to hosted Postgres.

## What it does

**Parents** (kids never log in)
- Sign up, add each child (grade, school, notes for the tutor)
- Take a **weekly seat** in a small group (same day and time every week, booked automatically), or book a **one-time** session
- Classes that fit the child's grade are listed first; seat counts are live and full classes can't be booked
- Book the **free 30-minute assessment** (one per child; the owner opens assessment times on the schedule)
- "Can't make it" on any session: 24+ hours ahead earns a **make-up credit**; later than that, no make-up
- One-time bookings use a make-up credit if the child has one, otherwise they're a $60 drop-in
  (added to the next autopay invoice when Stripe is connected; otherwise listed on the owner's dashboard to collect)
- Pick a plan and pay by card or bank account (ACH) with Stripe Checkout; monthly plans renew automatically
- Read attendance and the tutor's note after every session
- Email reminders the day before, text reminders if they add a phone

**Tutors**
- Day view of their sessions with the roster, parent phone and the child's notes
- Mark present / late / absent, write a note for the parent and a staff-only note; the parent gets an email when a note is posted
- Mark the session done (that's what counts toward hours for payroll)

**Owner**
- Dashboard: upcoming free assessments, drop-ins to collect (mark paid or waive), active students, monthly recurring revenue, cash collected, seats filled this week, show-up rate, late cancels,
  failed payments and enrolled families with no plan
- Weekly classes: add a class (subject, grades, day, time, seats, tutor), change tutor or seats, stop a class
- Week schedule: who's in every session, add a one-time session or free assessment slot, cancel a session (every child gets a make-up credit and every family an email)
- Families, tutors (add a tutor login, hours taught for payroll), plans and prices, cash/check/Zelle payments, failed autopay
- Messages: every reminder, note alert and cancellation sent

## How it's built

- **Next.js 15** (App Router, server actions; almost no client JavaScript)
- **SQLite** through Node's built-in `node:sqlite`; schema in `lib/db.ts`. Plain SQL, so moving to hosted Postgres later is straightforward
- **Stripe Checkout + Billing** for card and ACH autopay (`lib/billing.ts`, webhook at `/api/stripe/webhook`)
- **Resend** for email and **Twilio** for texts (`lib/notify.ts`), both optional
- Reminders: call `GET /api/cron/reminders` every 15 to 60 minutes (header `Authorization: Bearer $CRON_SECRET`)
- Passwords hashed with bcrypt; sessions are random tokens stored hashed in an httpOnly cookie
- All times are stored as wall-clock time in the center's zone (`CENTER_TZ`, default America/Chicago)

Code map: `lib/` (data, scheduling rules, billing, messages), `app/parent`, `app/tutor`, `app/admin`, `scripts/seed.mts`,
`scripts/e2e.mjs` (browser test of the main flows; run against a freshly seeded server).

## Before real families use it

1. **Hosting.** SQLite needs a server with a persistent disk (Render or Railway, about $7 to $20 a month), or switch to
   hosted Postgres (Supabase or Neon free tier) to run on Vercel.
2. **Stripe.** Create the account in the center's business name, turn on ACH Direct Debit, add the keys and the webhook
   (events: checkout.session.completed, invoice.paid, invoice.payment_failed, customer.subscription.deleted). Test with Stripe test cards first.
3. **Email/texts.** Resend (free up to 3,000 emails a month) with the center's domain; Twilio texts need US A2P 10DLC registration (takes 1 to 3 weeks).
4. **Still to build:** password reset by email, waitlist for full classes,
   signed liability/photo waivers at signup, printable monthly statement, data backup job.
5. **Policies to write down:** cancellation window, make-up rules, refunds, pickup authorization.
