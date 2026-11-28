# Changelog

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
