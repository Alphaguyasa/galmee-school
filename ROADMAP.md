# ROADMAP: Galmee School

## M0: Foundation (shared pattern for all Galmee products)

- [x] Next.js App Router + TS + Tailwind + shadcn/ui scaffold; `npm run build` passes
- [x] PWA manifest, icons, offline shell; installs from Android Chrome
- [x] Supabase client (`@supabase/ssr`) with `.env.example` values; middleware session refresh
- [x] Auth: sign up, log in, log out; after first signup call `create_tenant` (vertical `school`)
- [x] next-intl with `am`, `om`, `en`; language switcher; Ethiopic-friendly font (Noto Sans Ethiopic)
- [x] Ethiopian calendar date display helper + tests
- [x] App shell: bottom navigation on mobile, sidebar on desktop, tenant name and logo
- [x] Staff management (owner only): invite staff, set role
- [x] Generated Supabase TypeScript types committed

## M1: Core screens

- [x] Students as the customers: list by class, search by name, number or phone, detail with guardian phone and what is open
- [x] Payments: recorded per student or for a family, with the open bills beside them
- [x] Reports: today / this week / this Ethiopian month / this term / this school year; export CSV
- [x] Offline queue for fee payments only, with sync status indicator

## M2: Galmee School features

- [x] Student register by class and section
- [x] Fee plans per grade
- [x] Fee collection with receipt
- [x] Unpaid fees by class
- [x] Grade entry and report card print
- [x] Attendance
- [x] Parent contact list
- [x] Student page (tap a name in the register): class, roll and ID, parent with a call link, brothers and sisters in the school, every fee bill with what is left (opens the pay screen), latest receipts, and attendance of the last 30 days
- [x] Absences to follow up (Attendance → Absences to follow up): students away on the last two or more days marked, or absent three times in two weeks, still-away first, with a call button for the parent
- [x] Family fee statement (from the student page): every child of one parent this year with their unpaid bills, past-due marked, and the total, ready to print and hand over
- [x] Migration: sc_students
- [x] Migration: sc_guardians
- [x] Migration: sc_classes
- [x] Migration: sc_enrollments
- [x] Migration: sc_fee_plans
- [x] Migration: sc_fee_invoices
- [x] Migration: sc_subjects
- [x] Migration: sc_grades
- [x] Migration: sc_attendance
- [x] Generate monthly/term invoices for all students in one click
- [x] `sc_record_fee_payment` RPC (writes core `payments`)
- [x] Rank calculation per class

## M-next: Tier 1 close-out

- [x] Thermal receipt layout (Amharic) for fee receipts
- [x] Print + reprint from the receipt screen
- [x] Payment-received SMS row queued by `sc_record_fee_payment`

## Student ID cards

- [x] ID card per student: photo, QR code, school name, class and year; printed ten to an A4 sheet per class
- [x] Photo taken or picked on the phone, cropped and shrunk before upload; private storage, owner/manager only

## M-after: Tier 2 and 3

- [x] Fee-due SMS generator per class/period into notifications
- [x] Absence SMS on attendance save
- [x] Collections report screen (today / Ethiopian month) + CSV
- [x] Offline queue for fee payment with client_ref
- [x] Report-card-ready Telegram batch
- [x] Teacher role: restrict mark entry to own subjects (with audit log)
- [x] Academic-year roll-over: one screen moves every class to the class chosen for next year (suggested from the grades), marks who repeats or left, finishing classes leave as graduated; running it again skips students already moved
- [x] Export everything to one Excel file (owner only)
- [x] Excel import of students (CSV saved from Excel, with a check of every row before saving)
- [x] Balances from before: when a school moves over mid-year, the owner or a manager enters what each student already owed, class by class or with the new student; it becomes a normal fee with a receipt and shows on the class's unpaid list
- [x] Fee forecast (owner and managers only): expected vs paid this week, the next four weeks, and the families who may need a reminder, worked out per family from how they paid earlier fee bills; never shown to teachers or parents, never printed or sent
- [x] Sibling and scholarship discounts: rules (brothers and sisters, staff child, scholarship, sponsor; a percentage or a fixed amount), brothers and sisters found from the shared parent (the child in the highest class pays in full), scholarships and sponsors given by hand with a note; taken off new fee bills and shown on the bill, its receipt, the student's page and the fees report
- [x] Before creating a period's fee bills: how many students, full fees, each discount and what will be collected, who is already billed and who has no fee for their grade; nothing is written until the second tap

## M-polish: for the director

- [x] Class results for a term (office only): each subject's average out of 100, weakest first, highest and lowest mark, how many students are under half marks, the class average and how many students have every mark; linked from the marks screen; prints on one clean page for staff meetings
- [x] Student page (office only): this year's marks per term, average and place in class, with a link to that term's report card
- [x] Family statement can be shared from the phone's share menu (Telegram, WhatsApp, SMS, or copy): what each child still owes and the total

## M-records: keeping the register right

- [x] Edit a student: name, gender, number, class (next free number there; fees, marks and attendance stay) and parent; a new phone reaches brothers and sisters too, a phone another parent has moves the student to that parent, and a Telegram chat on the old number is disconnected
- [x] A student who left the school: off the register, attendance and new bills, with old bills, receipts and marks kept; one tap brings them back
- [x] A refused save keeps what was typed (adding and editing a student)
- [x] Long lists are read completely: attendance follow-up and class attendance, collections, parent contacts, marks of big classes and the fee reports now read past the first 1000 rows (two weeks of a school of 120 is already more)
- [x] Change a fee's name or amount for the bills to come, stop billing it or start again; rename a subject, and change its maximum or remove it while it has no marks

## M3: Notifications

- [ ] SMS/Telegram to parents: fee due, payment received, report card ready, absence. A parent connects with a code at the window; Telegram first, SMS for everybody else. Ready, it is switched on with the bot
- [x] Edge Function reads the `notifications` queue and sends the Telegram messages, every minute
- [ ] The same queue sends SMS (needs the key of the SMS service)

## M4: Demo ready

- [x] Demo tenant "Galmee School Demo" with data: 1 KG + primary school, 6 classes, 120 fictional students, fee plans, one term of grades (`supabase/demo/school_demo_data.sql`: also this year's fees with payments and receipts, and two weeks of attendance)
- [x] Demo login for the demo business (the password is handed over privately, never committed)
- [x] The main action works in airplane mode: the screen opens cold from its kept copy, a fee payment waits on the phone and is recorded once when the internet is back (checked in a real browser at phone size with the network cut)
  - Checked in a 360 px phone browser on the production build: the fee payment page opens from the phone's copy with the network off, the payment is kept on the phone (sync chip shows 1), and with the network back it is sent once with its own reference. Still to do on a real phone against the live demo
- [x] Reset the demo school to its sample start before a visit (owner of the demo school only, on the home screen: 6 classes, 120 students, this year's fees with receipts, first-term marks, two weeks of attendance).
- [ ] Amharic and Afaan Oromo text reviewed list in the decision log for Alpha (native speaker)

## M5: Client ready

- [ ] Receipt printing (58/80 mm thermal, done) and Telegram receipt (the payment message with the receipt number, switched on with the bot)
- [x] Data import from Excel/CSV: students (with a check of every row) and balances from before (see M2)
- [x] Export all tenant data to Excel
- [x] Error monitoring hook (Sentry, DSN via env): server errors and screens that crash in the browser, only when SENTRY_DSN is set
- [x] README: setup, env vars, deploy steps

## Q: Quality and security baseline (do these inside M0 and M1, not after)

- [x] `docs/DESIGN.md` written per the frontend guidelines (palette, type with Ethiopic support, layout wireframes, reviewed against generic defaults)
- [x] Tailwind theme tokens and `next/font` fonts from DESIGN.md
- [x] `server-only` Data Access Layer in `src/server/dal/`; every Server Action validates with zod and re-checks auth + role
- [x] Security headers and CSP with nonce (the security guidelines section 5)
- [x] Cross-tenant RLS test extended to this product's tables and passing
- [x] Playwright screenshot script for 360 px and 1280 px
- [x] `npm audit` clean, Dependabot active (CI fails on a high or critical advisory in production dependencies)
- [x] Self-audit (the security guidelines section 9) recorded in the dev log
- [x] Public "Your data and Galmee" page (`/trust`, am/om/en): whose data it is, who sees it, payments that cannot be edited, fee payments without network, leaving with your data, how to report a problem; each sentence is shown only when the feature behind it has shipped here (claims checklist checked by tests). `/.well-known/security.txt`; link on the login and sign-up pages
- [x] Student page: this school year's attendance line (days marked, present, absent, late) under the last 30 days
- [x] Attendance by class (`/attendance/classes`, link on Attendance): share of marked student-days present over the last 14, 30 or 60 days, late counted as present, excused left out, lowest class first, whole-school figure on top (am/om/en)
- [x] Screen theme: Light, Dark or follow the phone (at the end of home on a phone, in the side bar on wide screens); kept per browser and painted by the server, so there is no flash; dark colours pass WCAG AA (contrast test, and axe in both themes in the screenshots script)
- [x] The phone's address bar follows the chosen screen theme (the header colour in light and in dark, both with media queries when following the phone)

## M-office: what the school office asks for

- [x] Subscription page for owner and manager: plan, state, price and the payments sent, and a note under the header when a payment is due. Payment steps show once `GALMEE_PAY_TO` is set
- [x] Classes: change a grade or section name, hide a class without students, bring it back by adding it again. Every list shows KG first and Grade 2 before Grade 10
- [x] Leaving letter: a printable letter for a student who moves to another school, with class, attendance, average, and whether the fees are paid
- [x] Blank class list to print: names in roll order with empty columns for a teacher's paper register
- [x] Attendance sheet for a month: one class, every school day of the Ethiopian month, totals per student, printed sideways on A4
- [x] Fee notes to print and send home with students who owe, for parents without a phone

## M-daily: a school day without trouble

- [x] Attendance without network: the marks wait on the phone, the class shows what still waits, and marks that could not replace someone else's for an earlier day are shown instead of disappearing
- [x] Marks without network, the same way; and only what a teacher changed is sent, so an old copy of the page never overwrites newer entries
- [x] An unpaid school is read-only everywhere: attendance and fee payments say why, and what waited offline is kept and sent once it is paid
- [x] A record that does not exist shows a clear page inside the app, with the navigation still there
- [x] Cancel a wrong fee payment: the receipt stays with a "cancelled" mark and a reason, the bill is open again, and the day's money and reports are right.
- [x] Correct fee bills already made (owner and managers): a wrong price for every bill of a fee and period at once with each student's discount worked out again, one bill to another amount, or cancel the open bills of a student who left; nothing already paid is touched and every change keeps its reason, person and date


## M-family: a parent pays at the desk

- [x] One payment for several bills: all the children of a parent, or several months of one child. The money pays the oldest bills first (any bill can be left out, the last one can be paid in part), every bill keeps its own receipt number, one slip shows them all, the change to give back is worked out, and it also waits on the phone without a network
- [x] The month's attendance as an Excel file: one class, or every class on its own sheet
- [x] The sections of one grade side by side: each subject's average per section, the widest gap first (owner and managers)
- [x] A note to all parents (meeting, school closed, exams, fees, shorter day, or own words): ready sentences in Amharic, Afaan Oromo and English with the Ethiopian date and time, printed one to eight on a page or shared from the phone
- [x] The weekly timetable: subject and teacher for each lesson of a class, a day copied to another, the hours of the lessons in Ethiopian time, a warning when one teacher is in two classes at once, "my lessons" for teachers, printed on one page
- [x] A teacher's lessons of today on the home screen: what is on now and what comes next by the phone's clock, with the attendance and the marks of that class one tap away, also without a network
- [x] A teacher is away: the lessons without a teacher that day, a proposal of who takes each (the same subject first, then the fewest lessons, nobody in two classes), to change by hand, send to the teachers or print (owner and managers)
- [x] The full export also has discounts, corrected and cancelled fees, the timetable and the money out of the drawer
- [x] Public holidays are known: named on the home screen, no reminder about attendance, grey on the month sheet and listed under it, in the Excel file too

## M-offline: a phone that opens anywhere, and a phone that is shared

- [x] Every screen a person opened by tapping also opens without a network, with its scripts, and so do the attendance and fee screens, even if nobody opened them; until now only a screen loaded whole was kept, so a tapped one could answer "no internet" during a power cut
- [x] Log out removes the kept screens from the phone, also those of anyone who was logged in there before, and waits until everything recorded without a network is sent, so it never goes out under the next person's name
- [x] Attendance opened from the phone's copy is about today: a copy from yesterday used to save yesterday's attendance, now it moves to the real day and says so
- [x] Every class of the attendance screen opens without a network, not only the first one, and one class is never shown in place of another
- [x] A broken connection never throws away what was typed in a form: the text stays, and the screen says whether it was sent or may already be saved

## M-reach: parents hear from the school the same day

- [x] A parent whose child is marked absent today gets a message from the school's own phone in one tap, one per parent with all the children in it; the list remembers who was written to
- [x] The same for fees: everything a parent still has to pay this year in one message, those past the day to pay first
- [x] The note to parents goes to every parent of a class, one tap each
- [x] Amounts and marks typed with a comma are read the way they were meant; a refused form keeps what was typed
- [x] A fee receipt as text to the parent, by SMS or any app that shares text; one text for a family payment
- [x] The results of a term to the parents of a class: average and rank of each child, one message per parent, from the report cards

## M-year: the papers of a school year

- [x] Class roster: every student with every subject, total, average and rank, one term or the whole year; a missing mark is shown, printed sideways with room for signatures, or as an Excel file (one class with a sheet per term, or every class)
- [x] Year report card: every term side by side with the year's average and rank and the days absent and late, one page per student, with room for conduct, the decision and three signatures
- [x] Marks still to enter: for every class of the school the subjects not finished this term, with the teacher's name, least finished first (owner and managers)
- [x] Certificates of honour for the first places of a class in a term, in the three languages, one on a sheet; it says when marks are still missing and the places can change (owner and managers)
- [x] Exam seats: the classes that write are mixed over the rooms so that neighbours have different papers, every room gets its share, and each room has its page for the door with names, seats and room to sign (owner and managers)

## M-drawer: the cash of the day

- [x] Fees taken in on one day by way of paying and by person, less receipts cancelled that day, with the cash that should be in the drawer; staff see what they took in themselves; on paper with two signatures
- [x] Expenses, what the owner took, what went to the bank and change put in are written down when they happen, taken off that figure and struck out with a reason when wrong; expenses of the month by kind for owner and manager; in the Excel export
