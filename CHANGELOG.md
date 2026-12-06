# Changelog

## Part 12e – Real AI help assistant; all documents for staff (6 December 2026)

**Status:** database: 22 new tests pass, run twice the way the Supabase SQL Editor runs files, and all 488 database tests pass. AI server function: type-checked with Deno and run against a stand-in database and AI (answer, busy fallback, AI down, bad key, daily limit, no sign-in, bad input). App: TypeScript, lint, 81 unit tests (6 new) and all three bundles pass; the chat was tried in Chrome with AI answers and with the AI down. Dashboard: tried in Chrome as super admin and support. **Not yet tried with a real Groq key, your real database or a real phone.**

### Added: real AI in the help chat
- The help chat now asks a real AI (Groq's free plan; model `openai/gpt-oss-120b`, with `openai/gpt-oss-20b` when busy) through a new server function, `assistant`.
  - The AI key lives only in Supabase Secrets.
  - Only the question, the account type and the last 6 chat lines are sent: never names, emails or addresses.
- **Safety unchanged:**
  - Emergencies, gas or electrics DIY, concerns and "are you a person?" are handled by fixed rules *before* the AI is asked.
  - Every AI answer is checked *after*. Answers giving gas or electrical instructions, or claiming to be a person, are replaced.
- **If the AI can't answer** (no key, busy, down, or the daily limit is reached), the fixed answers are used. They are labelled as fixed.
- **Labelling:** AI answers show "AI answer · check important details". The header says "Beyond DIY AI assistant", and the note says it can make mistakes and asks people not to share personal details. Answers are saved in the chat history as `model` (AI) or `scripted` (fixed).
- **Daily limit** per person: setting `assistant_daily_limit`, default 40, changeable by super admin from 0 to 500. Setting it to 0 turns the AI off.
- To use only the fixed answers, add `EXPO_PUBLIC_ASSISTANT_MODE=scripted` to `app/.env.local`.

### Added: all documents for staff
- **Look up → a person → Documents** (admin and super admin):
  - every verification step, **including approved ones**, with all details: the full share code, date of birth, Gas Safe number, policy number;
  - business details, insurance and registrations, and the team.
  - Each file can be **opened or downloaded**. One reason covers the list and its files, and every file opened is logged.
- **"Check with" links** for each document: GOV.UK right to work (share code), Gas Safe Register, NICEIC, NAPIT, OFTEC, Companies House, and GOV.UK VAT check. For insurance: phone the insurer.
- **Verification page:** share codes and dates of birth are no longer partly hidden (staff need them to check on GOV.UK). Documents can be downloaded. Check links added.
- Support still can't see ID or right-to-work documents, and the database refuses it.

### Fixed
- **Opening any private file from the dashboard failed** on a real database ("invalid repetition count"). The file-name check in Part 12 used a pattern Postgres doesn't allow. Fixed in `schema-part-12e.sql`, and in `schema-part-12.sql` for new installs.

### Changed tests
- `tests-part-0.2.sql` A2 and `tests-part-2.sql` C3 used to check that answers couldn't be labelled `model`. Now that real AI exists, they check that an answer can't be labelled as coming from a person.

## Part 12c/12d – Staff web dashboard; admin screens leave the phone app (6 December 2026)

**Status:** the dashboard type-checks and builds. It was tried in Chrome against a stand-in database, as signed out, not staff, two-factor set-up, two-factor code, super admin and support: every page loads with no errors and sends the right requests. App: TypeScript, lint, 75 unit tests and all three bundles pass. No database change in this part (the 47 Part 12 tests already cover every function it uses). **Not yet tried on your real database, a real authenticator app or a real phone.**

### Added: `admin-web/`, a separate website for staff
- **Sign-in:** email and password, then a 6-digit code from an authenticator app. First-time set-up shows a QR code and a typed key. Accounts that aren't staff are turned away. Signs out after 30 minutes idle, or when the tab is closed.
- **Home:** urgent and open concerns, paused accounts, review requests, verifications waiting, expiring insurance and Gas Safe, emergency jobs, jobs today, average minutes to find a tradesperson.
- **Concerns:**
  - List, urgent first, with filters.
  - Detail page: what happened, who it's from, the reporter's earlier false reports, team notes, photos (opened with a logged reason).
  - Actions: "Assign to me", and close with an outcome (no action, warning, suspend, restore, false report).
- **Suspensions:** everyone paused or suspended (automatic, by staff, or no "Who came?" answer), with their "look again" message. Lift with a reason.
- **Verification:**
  - Pending steps with details. Share codes and dates of birth are partly hidden.
  - Documents open with a logged reason. Approve, or reject with a note. Optional right-to-work follow-up date.
  - Expiring insurance and Gas Safe list.
- **Reviews:** reported reviews with the reasons. Hide or show again with a reason.
- **Disputes:** read-only list with the money split.
- **Look up:** search people, businesses, job codes and postcodes. Contact details open only with a logged reason. Suspend a person or a business (until a date, or until lifted). Job summary.
- **Super admin only:**
  - **Plans:** list with subscriber numbers and rough income; edit and create.
  - **Offers:** list, edit and create.
  - **Settings:** discounts for paying ahead, all app settings with plain-English hints, and the change log. Two-factor shows as "SQL editor only".
  - **Staff:** add by email and role, change role, remove.
  - **Audit log:** filter by table, pages, CSV download. Also a log of who opened private details or files.

### Changed (phone app)
- The Plans, Offers and Settings tabs are **removed from the phone app**. A staff account now opens a "Use the staff dashboard" screen.
- The "no screens" message no longer mentions the SQL editor.

### Security
- The dashboard refuses to start with a secret key, including old-style keys (it reads the key's role).
- Files open in a new tab that can't reach back into the dashboard. Links last 2 minutes, and storage allows 10 minutes after the logged reason.
- CSV downloads neutralise spreadsheet formulas.
- Support never sees ID or right-to-work details, and has no action buttons. The database refuses support actions anyway.

### Not in this part
- Emailing the reporter when a concern is closed (needs the Brevo email set-up). Planned after the demo.

## Part 12b.4 – "Who came?" instead of pausing at once (6 December 2026)

**Status:** 47 Part 12 database tests pass (10 new), run twice the way the Supabase SQL Editor runs files; all earlier tests pass; TypeScript, lint, 75 unit tests and all three bundles pass. The "Who came?" card and the report screens were tried in Chrome at phone size against a stand-in database. **Not yet tried on your real database or a real phone.**

### Changed (founder decision)
- **"Someone not on the list"** no longer pauses at once. The business owner gets a **"Who came to job BD-…?"** card at the top of Jobs and has **2 hours** to answer:
  - a **verified team member** → cleared, the job's safety flag is removed, staff still review the report;
  - **"Someone not on this list"** → paused until staff decide;
  - **no answer in time** → paused automatically the moment the deadline passes (no scheduled job needed), until they answer with a verified team member or staff close the report.
- **Safety + "I felt unsafe / threatened / harassed"** still pauses at once.
- New super-admin settings: `not_on_list_mode` (0 never pause, 1 ask "Who came?", 2 pause at once) and `who_came_minutes` (15 min to 24 h, default 120).
- The reporter sees "We've asked the tradesperson who came" after sending, and the answer's progress on their report page.


## Part 12b.3 – Dropdown of names, clear "paused" result, clickable reports (5 December 2026)

### Changed
- **"Who is it about?" is a dropdown** of names from your recent jobs (business and first name, job code, problem, postcode, date), plus "Not about a particular job".
- After sending, the screen says plainly **whether the tradesperson was paused**. If the report could have paused them but didn't (visit over 7 days ago, already paused…), it says it went to the urgent queue.

### Added
- **Your reports are clickable:** each opens a page with who it's about, the job, progress (Received → Being looked at → Resolved), whether the tradesperson is still paused, and what you wrote. Staff notes stay private.
- Database: `my_concerns()` now includes who it's about and whether it paused someone; new `my_concern_detail()` (own reports only). In `schema-part-12.sql`, safe to run again. 37 Part 12 tests pass, run the way the Supabase SQL Editor runs them.


## Part 12b.2 – Choose who a concern is about (5 December 2026)

### Added
- **"Who is it about?"** on Report a concern: your jobs from the last 60 days (customers see the tradesperson's business and first name; tradespeople see the customer's first name), plus "Not about a particular job". Opening it from a report pre-selects that job.
- Tradespeople can now report the customer on their own job (behaviour, safety, fraud). These reports go to the queue and never pause anyone.
- Database: `my_concern_targets()` and the trade-side rule in `submit_concern` (in `schema-part-12.sql`; safe to run again). 35 Part 12 tests pass (2 new), run the way the Supabase SQL Editor runs them.


## Part 12b.1 – Report a concern is easier to find (5 December 2026)

### Changed
- A **shield button** sits next to the account icon at the top of every main screen (landlords, tenants, tradespeople).
- **Account** has a "Report a concern" button for every role (managers and homeowners reach it from their Account tab).
- The tenant home screen has a **"Worried about a tradesperson?"** card.
- On a report, right under "Who's coming": **"Not the person shown, or feel unsafe? Report it"**, already linked to that job.
- Checked in Chrome at phone size; no database change.


## Part 12a + 12b – Staff roles, two-factor checks, concerns, auto-pause, suspensions (5 December 2026)

**Status:** TypeScript strict and lint pass; the web, iOS and Android bundles build; 75 unit tests pass. Database: 33 new tests pass, all earlier tests still pass, and the file was run twice **the way the Supabase SQL Editor runs it** (whole file as one query). Report a concern and the paused-account screen were tried in Chrome (phone size) against a stand-in database: the report and the review request send exactly the right details. **Not yet tried against your real database or on a real phone.** The staff web dashboard is Part 12c.

### Added (database: `schema-part-12.sql`, `tests-part-12.sql`)
- **Staff roles:** `staff_members` with super admin, admin and support. Your existing admin account becomes super admin.
- **Two-factor check** for every staff action when `staff_mfa_required` = 1 (starts at 0 so the phone admin keeps working; switch on in the SQL editor when the dashboard is live). Part 11's admin functions use it too. It can't be switched off from the app.
- **Concerns** with categories, photos (private `concern-evidence` bucket, own folder only), priority, status, staff notes, outcomes, and a limit of 5 reports a day.
- **Auto-pause (option B)** with the agreed safeguards: on the job, within 7 days, not after 2 false reports, new jobs only, booked jobs flagged, neutral message.
- **Suspensions:** paused or suspended people can't report, quote, pay, review or accept jobs (checked in the database); they can ask for a review once at a time. Staff lift with a reason.
- **Staff functions for the dashboard:** overview, concerns, suspensions, verification queue and decisions (replaces the SQL editor), expiring credentials, reported reviews, disputes, look-up, person and job details (reason required and logged), private-file access only after logging why (support never sees ID or right-to-work documents), staff management, audit and access logs.

### Added (phone app)
- **Report a concern** now works: categories, "I felt unsafe…" for Safety, up to 6 photos, linked to the job from the report and dispute pages (landlords can report too), and "Your reports" with status.
- **Paused account:** a bar across the top of every tab, and on Account the reason with "Ask us to look again".
- **Safety check banner** on a report whose tradesperson is paused.
- Clearer sign-up message: "If this email is new, we've sent it a code… Already have an account? Sign in."

### Changed
- `tests-part-11.sql` gives its test admin a staff role when Part 12 is installed.


## Part 11.1 – Fix: Part 11 database update failed in the Supabase SQL Editor (5 December 2026)

### Fixed
- `schema-part-11.sql` stopped with "unsafe use of new value agency": the Supabase SQL Editor runs a whole file in one go, and PostgreSQL doesn't allow adding a new kind of plan and using it in the same run. Nothing was saved, so the admin area and plan pages couldn't load. The first line now lives in **`schema-part-11a.sql`**, which is run on its own first. `schema-part-11.sql` stops with a clear message if 11a hasn't been run. Both files were re-tested the way the Supabase SQL Editor runs them (whole file as one query), twice, and the 32 Part 11 tests pass.


## Part 11 – Plans, Agency plan and super admin (5 December 2026)

**Status:** TypeScript strict and lint pass; the web, iOS and Android bundles build; 75 unit tests pass (6 new for plan prices). Database: 32 new tests pass, all earlier tests still pass, and the update was run twice to check it can be re-run. The new screens were opened in Chrome (phone size) against a stand-in database for a landlord, a manager and super admin: choosing a plan, starting the Agency plan and saving a price send exactly the right details. **Not yet tried against your real database or on a real phone. Payment is a placeholder: no money is taken.**

### Added
- **Plans** (all editable by super admin): Starter free (1–2 properties, 1 manager), Growth £9.99 (5, 1 manager), Portfolio £24.99 (15, 3 managers), HMO Pro £49.99 (40, then £1.50 each, unlimited managers), Custom (talk to us), Homeowner free.
- **Paying upfront:** 5% off 3 months, 10% off 6 months, 20% off 12 months.
- **Limits:** landlords can't add more properties or managers than their plan allows; the message tells them to choose a bigger plan.
- **Agency plan** for managers: £1.50 per property a month, £29 minimum. Each landlord the agency covers uses Beyond DIY free. A property is paid for by its landlord or by the agency, never both. Managers choose per landlord.
- **Launch offers:** codes giving free months on a plan, with limited places. Demo offer **BELFAST100**: Growth free for 6 months, 100 places.
- **Super admin area** (account type `admin`, set in SQL only): Plans (overview, every plan, edit price/limits/features/commission, add plans), Offers (add, change, switch off), Settings (discounts, every app setting, change history showing who changed what).
- **Your plan** page for landlords and homeowners (Account → Your plan, and a summary on the Properties tab). **Agency plan** page for managers (Account → Agency plan) and a "My agency pays for this landlord" switch on each landlord's page.
- `supabase/schema-part-11.sql`, `supabase/tests-part-11.sql`, `app/src/features/plans/`, routes `plan`, `agency`, `admin`, `admin-edit`.

### Changed
- The old demo plans (Starter £9, Starter Plus, Growth £45…) are replaced. Demo landlords on Starter Plus or old Growth move to Portfolio. Every plan now uses the default commission (8%) unless super admin sets a plan rate.
- Existing subscribers keep the price they signed up at; new prices apply to new sign-ups and plan changes.
- Earlier test files switch plan limits off inside their own run (limits have their own tests); two configuration tests now allow the public discounts table.


## Part 10.2 – Web fix: icons still missing (5 December 2026)

**Status:** the web build was opened in Chrome: icons and fonts show. No database change.

### Fixed
- Fonts loaded after 10.1 but the **icons** were still missing on Netlify: their file sat in a deep package folder that Netlify didn't publish. `scripts/fix-web-assets.mjs` now moves **every** font and icon file into one flat folder, `assets/lib`, and fails the build if anything still points at the old place.


## Part 10.1 – Web fix: missing icons and fonts (5 December 2026)

**Status:** TypeScript strict and lint pass; all three bundles build; 69 unit tests pass. The fixed web build was opened in Chrome at phone and laptop size: icons and fonts show. No database change.

### Fixed
- **Icons showed as empty boxes and text was in the wrong font on Netlify.** The web build keeps fonts and icons in a folder called `node_modules`, and Netlify skips folders with that name when you upload. `npm run build:web` now runs `scripts/fix-web-assets.mjs`, which moves them to `assets/vendor` and updates the addresses.

### Changed
- On a laptop browser, pages stay phone-width and centred instead of stretching across the screen.


## Part 10 – Managers and team (2 December 2026)

**Status:** TypeScript strict and lint pass; the web, iOS and Android bundles build; 69 unit tests pass. Database: 28 new tests pass, all earlier tests still pass, and the update was run twice to check it can be re-run. The new screens were opened in Chrome (phone size) against a stand-in for the database: inviting and approving send exactly the right details. **Not yet tried against your real database or on a real phone.**

### Added
- **Owners – Team tab:** managers with their properties and tenant counts, invites waiting, and a **Manager requests** section.
- **Add a manager:** email plus tick the properties they look after. They get those properties when they accept.
- **Manager page:** change their properties, approve or decline a request (with properties), cancel an invite or remove a manager.
- **Properties list** shows "Manager: Niamh Q." or "No manager: you look after it". **Property page** has a Manager section with a Change button.
- **Managers – Your landlords:** Active and Pending chips, each landlord's assigned properties, **Ask a landlord to add me**, **Stop managing** and **Withdraw request**.
- `supabase/schema-part-10.sql`: choose properties when inviting or approving, change a manager's properties, a manager leaving, team lists. `supabase/tests-part-10.sql` (28 tests).
- `app/src/features/managers/` and routes `managers/add`, `managers/[linkId]`, `landlords/request`, `landlords/[linkId]`.

### Changed
- Accepting a manager invite now applies the properties the landlord chose.

### Removed
- The old manager loaders in `features/data.ts` (replaced by `features/managers/api.ts`).


## Part 8.3 – Web version for the live demo (28 November 2026)

**Status:** TypeScript strict and lint pass; the web, iOS and Android bundles build; 69 unit tests pass. The web build was opened in Chrome (phone size) with the security headers switched on: welcome and sign-in screens load with no errors. **Signed-in screens not yet tried in a browser against the real database, and not yet tried on a real iPhone or Android browser.** No database change.

### Added
- **Web version** of the app, so people in Northern Ireland can use it from a link during the demo (iPhone and Android, no install).
- `app/public/_headers` (security headers) and `app/public/_redirects` (every address opens the app), read by Netlify.
- `app/src/lib/alert.ts` (pop-ups that work in browsers), `lib/read-bytes.ts` (uploads from a browser), `lib/open-external.ts` (opens links safely, new tab on web).
- `npm run build:web`.

### Changed
- Web sign-in is kept in the browser tab (survives refresh, ends when the tab closes) instead of being lost on refresh.
- On web, "Add photos" and "Add a document" go straight to the browser's chooser; the video call opens in a new tab with a "Join the video call" button.
- All confirmation pop-ups now use `lib/alert.ts`.

### Dropped
- Sharing through Expo Go with EAS Update (it can't load the update reliably).


## Part 8.2 – In-app video with LiveKit, and sharing the app (28 November 2026)

**Status:** TypeScript strict and lint pass; the iOS and Android bundles build; 69 unit tests pass. The Edge Function type-checks and its token signing was checked against a standard HS256 JWT. No database change. **Not yet tried on a real phone or with a real LiveKit account.**

### Changed
- **Video calls now use LiveKit instead of Daily, and open inside the app** (a full-screen call screen, still in Expo Go) instead of the browser. "Open in browser" stays as a fallback.
- `supabase/functions/video-room/index.ts` rewritten for LiveKit: it checks the database for who may join, records the call, and signs a personal 2-hour token for that job's room only. Secrets: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` (the Daily secret is no longer used).
- Clearer messages when a call can't start (not deployed, not set up, not allowed).

### Added
- `app/src/app/(app)/call/[jobId].tsx` (the call screen) and the `react-native-webview` package (included in Expo Go).

## Part 9 – Verification steps and workers (28 November 2026)

**Status:** TypeScript strict and lint pass; the iOS bundle builds; 69 unit tests pass. Database: 22 new tests pass, and all 317 earlier tests still pass. **Not yet opened on a real phone.**

### Added
- **Get verified checklist** (Verify tab) for tradespeople and workers: ID and selfie, right to work (Home Office share code, or Irish citizen), insurance, trade registration (Gas Safe, NICEIC, NAPIT, OFTEC, F-gas), AccessNI basic check, reference (optional), business and payouts (trades you do, UTR/VAT/company number, PayPal placeholder), platform agreement. Each shows Not started / In review / Needs changes (with Beyond DIY's note) / Verified.
- **Admin review in SQL:** `select * from private.pending_reviews;` and `select private.review_step(...)`. Once every required step is verified, the account and business become verified automatically. Changing a required step sends it back to review and switches off "available".
- **Your team:** invite a worker (name, email, role, gas work), see their checks, cancel or remove. Workers sign up, accept on their Jobs screen and complete their own checks.
- **Who is attending?** on a job request: you or a verified worker. Gas jobs need the worker's own verified Gas Safe registration. Customers see exactly who's coming.
- Tradespeople with no business yet get a "Get verified to receive jobs" prompt on the Jobs tab.
- `features/verify/`: `api.ts`, `verify-screen.tsx`, `file-slot.tsx`; routes `verify/[step]`, `workers/invite`.
- `supabase/schema-part-9.sql`, `supabase/tests-part-9.sql` (22 tests).

### Removed
- The old read-only verification screen and two unused data loaders.

## Part 8.1 – Video call before any quote, video-fix fee, ask again (28 November 2026)

**Status:** TypeScript strict and lint pass; the iOS bundle builds; 69 unit tests pass (4 new). Database: 26 new tests pass, and all 291 earlier tests still pass. The Edge Function type-checks. **Not yet opened on a real phone, and the video call has not been tried with a real Daily account.**

### Added
- **Video call before any quote.** After accepting, the tradesperson starts a private Daily.co video call (in the browser, up to 4 people, never recorded, expires after 2 hours). The person who reported it joins; the landlord side can join too. The service fee quote stays locked until the outcome is recorded.
- **Outcomes after the call:** Visit needed (unlocks the quote), Fixed on the call, Not my trade (the next closest is asked; this tradesperson is skipped), It's an emergency.
- **Video-fix fee:** £25 by default (`video_fix_fee_pence`), plus commission. The **owner** agrees it first (when approving, when reporting their own problem, or on the report page). It's charged only when the person on the call (or the landlord side) taps **Yes, it's fixed**; **No, still broken** refunds it in full and moves to a visit quote. Tenants never see the amount.
- **After "We couldn't agree":** the timeline now says "Ended before the work: not fixed yet" for everyone, including the tenant. The landlord side can **Find another tradesperson** (straight to dispatch, skipping the one they disagreed with); the tenant can **Ask my landlord again** (needs approval). Lists show "Not fixed".
- `supabase/functions/video-room/index.ts` (Edge Function), `supabase/schema-part-8.1.sql`, `supabase/tests-part-8.1.sql` (26 tests).
- `features/video/`: `api.ts`, `trade-triage.tsx`, `customer-video.tsx`.

### Fixed
- The timeline showed "Visit and repair" as done when a job ended with the "couldn't agree" rule.

### Changed
- Earlier quote tests (Parts 0.2, 7, 8) switch the video-call rule off inside their own test run, because they test prices directly. The real rule is tested in Part 8.1.

## Part 8 – Evidence, closing the job, reviews, repair history (28 November 2026)

**Status:** TypeScript strict and lint pass; the iOS bundle builds; 65 unit tests pass. Database: 28 new tests pass, and all 263 earlier tests still pass. **Not yet opened on a real phone.**

### Added
- **Evidence on the tradesperson's job page:** before/after photos, part photo with batch number, supplier invoice and certificate (photo or PDF), with a live checklist. Gas jobs also need the engineer's Gas Safe ID number. **Close job and release payout** works only when everything is there. Adding the supplier invoice pays out accepted parts.
- **Job done** on the report page: who did it, badges, evidence on file (landlord side, with photos and PDFs), "Added to the property's repair history".
- **Reviews:** customers (owner, homeowner or the tenant) rate the tradesperson; the tradesperson rates the landlord and the tenant. "See reviews" for a tradesperson (from Who's coming and Job done), with **Report this review**. **Reviews about me** in Account, with one public reply each.
- **Repair history** on the property page: finished jobs, tradesperson, evidence count, certificate, and the amount paid (owners only).
- `features/evidence/`: `api.ts`, `trade-evidence.tsx`, `job-done.tsx`, `review-form.tsx`, `stars.tsx`, `history-section.tsx`; routes `reviews/job/[jobId]` and `reviews/mine`.
- `supabase/schema-part-8.sql`: evidence must be in the job's own folder (max 40); only people on the job can upload into the evidence folder in storage; `tradesperson_reviews`, `my_reviews`, `property_history`.
- `supabase/tests-part-8.sql`: 28 tests.

### Fixed (security)
- **Reply to a review:** a person could reply to a review they had written about a tradesperson, because a NULL value slipped through the permission check (from Part 0.2). Now checked strictly.
- **Cancel a report:** the same NULL issue if the reporter's account had been deleted (from Part 5).
- **End a worker invite:** the same NULL issue for invites nobody had accepted yet (from Part 0.1).
- All three now have tests (C8, C9, F1, F2).

## Part 7 – Quotes, placeholder payments, "We couldn't agree", payouts (28 November 2026)

**Status:** TypeScript strict and lint pass; the iOS bundle builds; 65 unit tests pass (6 new for money). Database: 20 new tests pass, and all 243 earlier tests still pass. **Not yet opened on a real phone. No real money moves.**

### Added
- **Tradesperson sends quotes** from the job page: service fee (amount, when they can attend, optional note), then a parts quote with up to 20 lines after the fee is paid. They can take back an undecided quote.
- **Landlord side sees prices** on the report page: the tradesperson's price, Beyond DIY commission (their plan rate), total, attend time, note, and the dispute rule with the real figures. **Owners and homeowners** accept or decline (with a reason); managers and team members can only look. Tenants never see prices.
- **Pay screen** (`pay/[quoteId].tsx`): breakdown, tick to agree the dispute rule (service fee only), PayPal placeholder, "Pay £X (demo)". Nothing is charged.
- **We couldn't agree** (`dispute/[jobId].tsx`): for the owner side or the tradesperson, after the visit and before parts are agreed. Shows exactly what's kept, who gets what, and the refund, before confirming.
- **Payouts tab** for tradespeople: held, paid, parts waiting for an invoice, recent items. Always their full price.
- `lib/money.ts` (+ tests): pence and basis points, half-up rounding identical to the database, safe parsing of typed pounds.
- `features/money/`: `api.ts`, `parts.tsx`, `quotes-section.tsx`, `trade-quotes.tsx`.
- `supabase/schema-part-7.sql`: attend time and note on quotes (`send_quote`), `withdraw_quote`, `dispute_preview` (same sums as settling), `my_payouts`, payments `updated_at` kept current.
- `supabase/tests-part-7.sql`: 20 tests.

### Fixed
- Friendly messages for Part 6 dispatch errors (they showed a general "didn't work" message before).

## Part 6 – Dispatch: job requests, accept, who's coming (28 November 2026)

**Status:** TypeScript strict and lint pass; the iOS bundle builds; 59 unit tests pass. Database: 23 new tests pass, and all 220 earlier tests still pass. **Not yet opened on a real phone.**

### Added
- **Tradesperson Jobs tab:** "Available for jobs" switch and a base area (an area, never a home address); live job requests with a countdown, area and distance (no address), **Accept** / **Decline**; jobs open their own page.
- **Job page for the tradesperson** (`job/[id].tsx`): description, photos, address (only while the job is open), room, best visit times, access notes, Open in Maps, **I'm on my way** (with arrival time) and **I've arrived**.
- **On the report page and emergency screen:** "Alerting Declan M." with a live countdown and a progress bar; the next closest is asked when time runs out; "No verified tradesperson is free" with **Try again** for the landlord side; choosing the type of work if it's still "Not sure"; then **who's coming**: name, business, rating, jobs done, ID checked and verified badges, on the way / arrived, and the job code to check at the door.
- `features/jobs/`: `api.ts`, `dispatch-card.tsx`; `hooks/use-interval.ts` (refreshes only while the screen is open).
- `supabase/schema-part-6.sql`: dispatch rounds and `retry_dispatch()`; `dispatch_status()`; `job_tradesperson()`; `update_job_progress()`; `sweep_dispatch()` (optional Supabase Cron every minute); the address is hidden once a job is finished; only verified businesses can switch to available.
- `supabase/tests-part-6.sql`: 23 tests.

### Fixed
- Tenant preferences save (see Part 5 fixes) and the "Check your email" hint are included.

## Part 5 – Report a problem, emergency screen, approve or decline (28 November 2026)

**Status:** TypeScript strict and lint pass; the iOS bundle builds; 59 unit tests pass (19 new for report checks). Database: 23 new tests pass, and all 197 earlier tests still pass. **Not yet opened on a real phone.**

### Added
- **Report a problem** (`report/new.tsx`) for tenants, landlords, managers, team members and homeowners: 1) kind of problem and where, 2) what's happening plus up to 6 photos, 3) our check (category, urgency, safe tips), then send.
- **Live emergency detection** while typing (gas, CO, fire/smoke, sparks, water near electrics) with call buttons for 999, the NI Gas Emergency Line and NIE Networks. Emergencies skip approval.
- **Emergency screen** (`report/emergency.tsx`): safety steps first, then whether a verified tradesperson is being alerted, and the job code.
- **Report page** (`issue/[id].tsx`): description, photos (private, 5-minute links), progress timeline, add photos, cancel, and for the landlord side **Approve and find a tradesperson** (with a category for "Not sure") or **Decline** with a reason the tenant can see.
- Issue lists open the report page; reports waiting for approval are shown first with a count. "Report a problem" buttons on the tenant home, homeowner home, landlord/manager Issues tabs and the property page.
- `features/issues/`: `triage.ts` (+ tests), `api.ts`, `emergency-card.tsx`, `photo-strip.tsx`, `pick-photos.ts`.
- `supabase/schema-part-5.sql`: max 10 non-emergency reports per person per hour (emergencies never limited); photo checks (own folder only, 6 max, open reports only, no access = refused first); `cancel_issue()`; `issue_reporter_name()` (full name for the landlord side, first name only for a tradesperson).
- `supabase/tests-part-5.sql`: 23 tests.

### Removed
- `app/src/lib/upload.ts` (an unused early helper).

### Fixed (after Part 5)
- **Tenant preferences wouldn't save** ("permission denied for table tenant_preferences"): the app used an upsert, which needs permission to change `tenancy_id`. It now updates, then inserts if there's no row. No database change.
- "Check your email" screen explains that no new code is sent if the email already has an account.

## Part 4 – Tenant invites, tenant profile and pets rule (28 November 2026)

**Status:** TypeScript strict and lint pass; the iOS bundle builds; 40 unit tests pass. Database: 16 new tests pass, and all 181 earlier tests still pass. **Not yet opened on a real phone.**

### Added
- **Invite a tenant** (`property/invite.tsx`): pick a vacant room (or whole property), dates, household name, number of people and optional safe-access notes, then get a one-time 8-character code to copy or share. If any step fails, the half-made tenancy is cancelled.
- **Tenancy page** (`property/tenancy.tsx`): details, edit household/people/end date/notes, see the tenant's preferences, make a new code (old one stops working), remove tenant or cancel invite.
- **Tenants section** on the property page with status chips (Tenant, Invite sent, Code expired, No code yet) and a pets warning.
- **My home** (`my-home.tsx`): tenant profile: visit times, pets (only if allowed), privacy and photo consent. Linked from the tenant home screen.
- `features/tenancy/`: `api.ts`, `preferences-form.tsx` (shared by join step 2 and My home), `invite-code-card.tsx`, `tenants-section.tsx`.
- `supabase/schema-part-4.sql`: ending a tenancy revokes unused codes and fills the end date; safe-access notes 1–500 characters; `pets_rule_conflicts()` for the landlord warning.
- `supabase/tests-part-4.sql`: 16 tests.
- `schema-part-4.sql` is safe to run more than once (fixes "function already exists" on a second run).

### Changed
- `about-stay.tsx` now uses the shared preferences form.
- The locked "Invite a tenant (coming in Part 4)" button is replaced by the live Tenants section.

## Part 3 – Add property, rooms, HMO details and documents (27 November 2026)

**Status:** TypeScript strict and lint pass; the iOS bundle builds; 40 unit tests pass (4 new for dates). Database: 20 new tests pass, and all 161 earlier tests still pass. **Not yet opened on a real phone.**

### Added
- **Add property wizard** (`app/src/app/(app)/property/new.tsx`): 5/4/3 steps by type, saving as you go, with a progress bar.
- **Property page** (`property/[id].tsx`): chips, HMO licence prompt, rooms with occupancy and "Add a room", summaries with Edit buttons, certificates or HMO documents.
- **Edit any section** (`property/edit.tsx`), reusing the wizard steps.
- `features/property/`: `api.ts` (data, uploads, private view links), `steps.tsx` (basics, building, alarms, HMO details), `documents.tsx` (certificates and the 13 HMO items), `pick-file.ts` (camera, photos, PDF).
- `components/form.tsx` (date field, choice chips, switches, number fields, progress bar); `lib/dates.ts` and tests.
- Landlord **Add property** and homeowner **Tell us about your home** buttons are now live; property cards open the property page.
- Packages: `expo-document-picker`, `expo-image-picker`, `expo-file-system` (all included in Expo Go). `npm test` runs all unit tests.
- `supabase/schema-part-3.sql`: bedrooms; HMO shared kitchens/bathrooms and council district; `hmo_documents`; one current certificate per kind; one landlord registration per landlord; file-path checks.
- `supabase/tests-part-3.sql`: 20 tests.

### Fixed
- **Security rule bug from Part 0.1:** a landlord creating a property couldn't read it back in the same request. Fixed in `schema-part-3.sql`.
- Removed an unfinished earlier draft of these screens that was left in the working folder (never shipped).

## Part 2 – Help assistant (27 November 2026)

**Status:** TypeScript strict and lint pass, and the iOS bundle builds. 36 assistant tests and 10 database tests pass; all 161 earlier database tests still pass. **Not yet opened on a real phone.**

### Added
- `app/src/features/assistant/`: the assistant engine, with no screen code so it can be tested on its own.
  - `safety.ts`: emergency rules (matching the database), gas or electrics DIY guard, concern routing, "are you a person" answer, checks on any responder's answer.
  - `scripted.ts`: role-aware scripted answers (reporting, approval, quotes, payments, disputes, who is coming, invites, HMO, alarms, EICR and gas checks, verification, pets, privacy, account, heating) and suggestion chips.
  - `engine.ts`: the fixed safety pipeline. `responders.ts`: picks scripted (default) or a future Edge Function model.
  - `chat-store.ts`: load, save and delete your own chat. `chat-ui.tsx`: bubbles, emergency card, typing dots.
  - `assistant.test.ts`: 36 tests.
- `app/src/app/(app)/help.tsx`: full chat screen. `concern.tsx`: Report a concern layout.
- `supabase/schema-part-2.sql`: `reply_kind` on chat messages; people can delete their own chat.
- `supabase/tests-part-2.sql`: 10 tests.
- `npm run test:assistant` script; `tsx` and `@types/node` dev tools.

### Fixed during building
- "How do quotes work?" (plural) wasn't recognised, so a suggestion chip got the fallback answer. Plurals are now accepted.
- One engine test checked its results after the test had finished, so it couldn't fail. It now waits for each answer.
- Two lint issues (state set inside an effect; empty list header type).
- Signing in failed with "Invalid path specified in request URL" when the Supabase URL was pasted with `/rest/v1/` or a trailing slash. The app now tidies the URL itself and explains the problem in plain English.
- "Check your email" now explains that the email may contain a link instead of a code (Supabase's built-in email service doesn't allow template edits), and adds an "I've confirmed by link: sign in" button.

## Part 1 – App foundation (27 November 2026)

**Status:** TypeScript strict and lint pass with no errors, and a full iOS bundle builds. Database: 9 new tests pass and all 142 earlier tests still pass. **Not yet opened on a real phone.**

### Added
- `app/`: new Expo SDK 58 app (Expo Router, TypeScript strict).
  - Design tokens (teal, tint, ink, muted; green only for verified, amber for attention, red only for emergencies), Space Grotesk and Inter fonts.
  - Building blocks: buttons, cards that slide up, chips, text fields with show/hide password, tick boxes, toggles, option cards, and loading, empty and error states. All have screen-reader labels and 44-point touch targets, and respect Reduce Motion.
  - Welcome, sign-in, choose role, your details (with the optional HMO card), tenant join (step 1), email code check, password reset by code, and draft privacy and terms screens.
  - Signed-in area with role guards and tab bars for every account type; tenant "Join your home" and "About your stay" (step 2); Account screen; Help placeholder; pending manager and worker invites.
  - Live lists from the database (properties, issues, team, landlords, job requests, my jobs, verification, workers).
  - Sessions in secure storage; only public keys in the app; friendly error messages (no raw technical errors shown).
- `supabase/schema-part-1.sql`: consent columns and enforcement at sign-up; consent can't be edited by users; invite codes accepted with a dash.
- `supabase/tests-part-1.sql`: 9 tests.
- Root `README.md`, root `.gitignore`, `README-PART-1.md`.

### Changed
- `seed.sql` and `seed-part-0.2.sql`: demo accounts include consent, so a clean reinstall still works after Part 1.

### Fixed during building
- A property card counted finished jobs as "open".
- Invite codes typed as shown (`K7M2-QX9P`) were refused by the database, which only accepted them without the dash.
- Lint issues raised by the React Compiler rules (animation values and one state update).

## Part 0.2 – Reporting, jobs, money and reviews (27 November 2026)

**Status:** Tested locally on top of Part 0.1: 74 new tests pass, and the 68 Part 0.1 tests still pass. **Not yet run on your real Supabase project.**

### Added
- `supabase/schema-part-0.2.sql` (installs on top of 0.1; keeps your data)
  - Settings table: dispatch seconds, default commission, dispute share, chat retention, ETA speed.
  - Trades, issue categories (including oil heating, damp and mould, drainage, locks and security, appliances), credential rules, business trades and credentials.
  - Issues with database emergency rules, issue photos, jobs with `BD-XXXX` codes, dispatch offers.
  - Quotes with itemised lines, placeholder payments, the standard dispute rule.
  - Job evidence with strict rules for gas and electrical work.
  - Reviews both ways, replies and reports; assistant chat log.
  - App functions: report, approve, set category, dispatch tick, job offers, respond to offer, job address, who is coming, submit quote, approve quote, settle dispute, complete job, leave/reply/report review.
  - Private `job-media` storage bucket.
- `supabase/seed-part-0.2.sql`: 2 more demo tradespeople; one finished and reviewed job, one quote awaiting approval, one report awaiting approval; a sample assistant chat.
- `supabase/tests-part-0.2.sql`: 74 tests, including your exact money examples.
- `README-PART-0.2.md`.

### Changed
- `reset.sql` now also removes everything from Part 0.2.

### Fixed during building
- A gas smell reported under "Plumbing" would have been sent to a plumber. Emergencies are now routed to the right trade.
- One test passed for the wrong reason (a typo made it "blocked" by accident). It now checks the real expiry message.

## Part 0.1 – Foundation database (27 November 2026)

**Status:** Tested against a local PostgreSQL 16 copy with stand-ins for Supabase's sign-in and storage. **Not yet run on your real Supabase project.**

### Added
- `supabase/schema.sql`
  - Accounts, organisations (joint owners, one lead), properties (NI postcodes, oil-first heating, oil tank details), access notes.
  - Rooms, per-alarm records, fire detection systems, certificates with expiry dates, HMO details.
  - Tenancies with household labels and occupant counts; tenant preferences; safe-access notes; hashed single-use invite codes.
  - Managers across several landlords (invite by email, or request and approve) and property assignments.
  - Trade businesses, workers (one active employer), account verification, right-to-work checks.
  - Plans, prices and subscriptions; feature flags; Beyond DIY management (flag off).
  - Security: RLS everywhere, column-level grants, guard triggers, hardened helper functions, append-only audit log, private storage buckets, brute-force lockout on invite codes.
  - App functions: HMO check, create and redeem invite codes, manager invite, request, decide and revoke, worker invite, respond and end, pending invites, archive property, enable and disable Beyond DIY management.
- `supabase/reset.sql`: removes everything for a clean start (development only).
- `supabase/seed.sql`: Belfast-style demo data with 12 demo accounts. Refuses to run until you set your own demo password.
- `supabase/tests.sql`: 68 automatic tests covering attacks and normal flows, all undone after running.
- `DECISIONS.md`, `README-PART-0.1.md`.

### Fixed during building (before you received it)
- The invite-code lockout would never have triggered: failed attempts were undone along with the error. Wrong codes now return "not valid" instead of raising an error, so each attempt is kept.
- The tenancy guard would have blocked the invite function itself. Guards now check which database role is running the change.
- Deleting a user account failed because of "created by" links. These now clear themselves (needed for UK GDPR erasure).
- reset.sql tried to delete demo accounts before removing tables that point to them. The order is fixed.
