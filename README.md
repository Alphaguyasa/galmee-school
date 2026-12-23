# Galmee School

Know exactly which parents haven't paid this month, and remind them all with one tap.

Part of **Galmee**, business systems for Ethiopian businesses, by Alpha. A mobile-first web app (installable on Android) in Amharic, Afaan Oromo and English, with Ethiopian dates on every screen.

Live: https://galmee-school.vercel.app

![Fees due and paid this term, on a phone](docs/screenshots/fees-reports-en-360.png)

## What it does

| Area | Screens |
| --- | --- |
| Students | Register by class and section, add a student with a parent, parent contact list, classes, import from a CSV saved from Excel, ID cards with photo and QR (ten to an A4 sheet) |
| Fees | Fee plans per grade, bill a whole month, term or year in one step, unpaid fees by class, take a payment (also offline) and print the 58 mm thermal receipt, reminders to parents who have not paid, collections today or this month, fee reports by day, week, Ethiopian month, term or school year with CSV |
| Attendance | Daily sheet per class; parents of absent children get an SMS; the home screen shows which classes have not taken attendance yet |
| Marks | Marks per subject and term, class rank, printable report cards, class roster on paper and in Excel, "report card ready" message to parents; teachers enter marks only for their own subjects, every change is logged |
| Owner | Export everything to one Excel file; three roles (owner, manager, staff) decide who sees money and who can change what |

Money is always shown in birr; every date is stored in the Gregorian calendar and shown in the Ethiopian one.

## Stack

- Next.js (App Router) + TypeScript + Tailwind, installable PWA with an offline queue for fee payments (IndexedDB)
- Supabase: Postgres with row-level security per school, Auth (email + password)
- next-intl with `am` (default), `om` and `en`; all visible text is in `messages/*.json`
- SMS, Telegram and payment providers are called only from server functions; their keys live in Supabase secrets, never in this repo

## Run it locally

Needs Node.js 20 or newer (Next.js 16).

```sh
npm ci
cp .env.example .env.local   # then fill in your own Supabase project, see below
npm run dev                  # http://localhost:3000
```

### Environment variables

| Name | What | Where |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | The Supabase project URL | `.env.local`, and the hosting project's settings |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The project's publishable (public) key | same |
| `SENTRY_DSN` | Optional, server only. Sends server errors (`src/instrumentation.ts`) and screens that crash in the browser (`src/actions/errors.ts`, signed-in users only, rate-limited) to Sentry: error, stack and route pattern only, never cookies, query strings or form data. Unset means nothing is sent | the hosting project's settings |
| `GALMEE_PAY_TO` | Vercel (server, optional) | The name and Telebirr number subscriptions are paid to, shown on the subscription page. Unset means the page shows no payment steps |

Nothing else goes in the app's environment. Server-only secrets of the platform (SMS and Telegram tokens, payment keys) are set as Supabase secrets.

### Database

The app shares one Supabase project with the other Galmee apps. The shared tables (`tenants`, `profiles`, `payments`, `notifications` and their functions) come first; this app's own tables all start with `sc_` and are created by the files in `supabase/migrations/`, applied in file-name order. Every `sc_` table has a `tenant_id`, row-level security on, and money changes go through database functions, never direct writes.

- `supabase/tests/`: row-level security and money tests. Each runs inside one block that ends by raising an exception, so everything it creates is rolled back; every item in the result line should read `ok`.
- `supabase/demo/school_demo_data.sql`: a sample school (kindergarten and grades 1 to 5, 120 made-up students, fees, payments, marks and attendance) for the tenant named exactly `Galmee School Demo`. It runs once and contacts nobody.

## Checks

```sh
npm run lint
npm test          # unit tests (Vitest)
npm run build
npm audit --omit=dev
```

Screenshots of every screen at 360 and 1280 px in Amharic and English:

```sh
npm run build && npx next start -p 3123 &
SHOT_EMAIL=... SHOT_PASSWORD=... npm run screenshots   # a demo login; never commit it
```

## Deploy

The repository is linked to Vercel: every push to `main` builds and deploys to production. A new deployment needs only the two environment variables above. In Supabase, add the deployed address to Authentication > URL Configuration so sign-up confirmation links come back to the app.

## Project files

- `ROADMAP.md`: what is done and what is next
- `docs/DESIGN.md`: colours, type (with Ethiopic), layout
- `docs/screenshots/`: screens rendered at phone width
