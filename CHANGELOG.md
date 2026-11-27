# Changelog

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
