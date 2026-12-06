# Beyond DIY – Decisions log

Every decision that shapes the build, with the date and who decided. Items marked **(confirm)** need a solicitor, accountant or regulator to check them before real users join. Nothing here is legal advice.

---

## Project and deadline

| Date | Decision | By |
|---|---|---|
| 27 Nov 2026 | Start completely from scratch (no earlier code, database or projects). | Founder |
| 27 Nov 2026 | Keep Part 0.1 (foundation) and Part 0.2 (money, jobs, reviews) as separate parts. | Founder |
| 27 Nov 2026 | Demo target is about 7 December 2026: one live path (landlord → tenant → tradesperson), with everything else seeded. | Founder |
| 27 Nov 2026 | Two-factor login is postponed until after the MVP. | Founder |
| 27 Nov 2026 | Quality bar: OWASP ASVS (backend), OWASP MASVS (mobile), WCAG 2.2 AA, UK GDPR principles, TypeScript strict. | Founder |

## Accounts and organisations

| Decision | Detail |
|---|---|
| Self-service sign-up types | owner, manager, tenant, homeowner, tradesperson, worker. **team_member and admin can only be set by admin in SQL.** |
| No in-app admin | Admin works in the Supabase SQL editor. This removes the most valuable target for attackers. |
| Homeowners get a one-person organisation | So properties and security rules work the same way for everyone. |
| Joint landlords | An organisation can have several owners, with exactly one **lead owner** for billing and adding managers. This mirrors the NI Landlord Registration joint owner group. |
| HMO tools preference | Optional card at owner sign-up (`wants_hmo_tools`). Never required. |

## Properties, rooms and HMO

| Decision | Detail |
|---|---|
| Tenancy with no room | Allowed: a whole-property let has `room_id` empty. |
| Households | The landlord gives each tenancy a household label; joint tenants share one. Each tenancy records how many people live there. |
| HMO prompt rule | Shown when there are **3 or more people AND 3 or more households** (NI definition: 3+ people forming more than two households, where rent is paid). It is a prompt only; a licence may still be needed. **(confirm with the NI HMO Unit)** |
| Property type vs letting | "Type" (house, flat, bungalow, maisonette, other) is kept separate from "letting mode" (whole property or by room). |
| Postcodes | Must be Northern Ireland (BT…) postcodes. |
| Heating | Oil is listed first (about two-thirds of NI households). Oil tank location, bunding and last service are stored. |
| Alarms | One record per alarm (smoke, heat, CO), with interlinked yes/no, install and expiry dates, and last test. Shown in the three sections. NI regulations need interlinked smoke and heat alarms. **(confirm detail against the DfC guidance)** |
| Fire detection system | Separate record: grade A–D and category. A certificate is expected for grades A–C. **(confirm)** |
| Certificates | One table: gas safety record (annual), EICR (at least every 5 years), landlord registration (3 years), HMO licence, EPC **(confirm EPC rules)**, fire alarm certificate. |
| Archiving | Properties are archived, not erased, so history is kept. Only the lead owner can archive, and only once no tenancy is active. |

## Tenants

| Decision | Detail |
|---|---|
| Invite codes | 8 characters from an alphabet with no look-alike characters (no 0/O, 1/I/L). Single use, 7-day expiry, one live code per tenancy. |
| Code storage | Only a SHA-256 hash with a server-side secret is stored. The plain code is shown to the landlord once. |
| Brute-force protection | 5 wrong attempts per account in 15 minutes locks that account out for 15 minutes. |
| What tenants control | Best visit times, pets (only if the property allows pets) and consents. Nothing else. |
| Safe-access notes | Separate table. Only owners and assigned managers can read them (not tenants, not Beyond DIY team members). |

## Managers

| Decision | Detail |
|---|---|
| Joining | The landlord invites by email, or the manager asks to join using the landlord's email and the landlord approves. |
| Pending invites by email | Allowed before the manager has an account. Only claimable once the manager has **confirmed** that email address. |
| Probing protection | Asking to join gives the same response whether or not the landlord exists. |
| Limits | Managers see only the properties assigned to them. They can't add properties, assign themselves, add managers, or see billing. |

## Tradespeople and workers

| Decision | Detail |
|---|---|
| Business | Sole trader, limited company or partnership. Companies House and VAT numbers are optional and format-checked. |
| One employer | A worker can have only one active employer at a time (MVP). |
| Verification | Only admin can change verification status. Tradespeople and workers can't verify themselves (enforced and tested). |
| Right to work | Method, date, result and follow-up date stored. Section 48 of the Border Security, Asylum and Immigration Act 2025 (in force 1 Oct 2026) appears to bring online matching services into right-to-work checks. **(confirm with an immigration solicitor)** |

## Plans and billing

| Decision | Detail |
|---|---|
| Storage | Plans and prices live in tables. Money in whole pence; commission in basis points (800 = 8%). |
| Landlord tiers | Starter £9 (8%), Starter Plus £19 (7%), Growth £45 (6%), HMO Pro £79 (5%), Enterprise £299 (5%, bespoke). |
| Not yet decided (Part 11) | Property bands per tier; whether single-property landlords are included; whether Starter is free or £9; discounts for 3, 6 and 12 months. |
| Homeowner price | Left empty ("TBC"). Admin adds it with one SQL line. |
| Subscriptions | Renewal, reminder and cancellation dates stored, ready for the DMCC subscription rules from January 2027. **(confirm whether landlords count as consumers)** |

## Beyond DIY managing a property

| Decision | Detail |
|---|---|
| Feature flag | `beyond_diy_managed`, **off** by default. |
| Opting in | Lead owner only. Must accept the commission conflict-of-interest notice. For HMOs, must also accept that a managing agent has to be named on the licence and pass the council's fit and proper test. **(confirm)** |
| Team members | Assigned by admin. They can see the property but never tenants' safe-access notes. |

## Security design

| Decision | Detail |
|---|---|
| Row Level Security | On for every public table (tested). |
| Column-level grants | Each table grants only the exact columns a user may change. Account type, verification status, organisation, archive flag and management flag can't be changed by users. |
| FORCE RLS not used | Earlier I said rules would be "forced". I changed this: forcing would break the trusted helper functions, and the only role it would restrict is the database owner, which is the admin. All protection that matters (API users) is still enforced and tested. |
| Private schema | Helpers, audit log, secrets and attempt counters live in `private`, which the API never exposes. |
| Locked functions | Every privileged function has an empty search path (tested). |
| Audit log | Append-only, even for admin (tested). Never stores invite code hashes. |
| Storage | Three private buckets with size limits and allowed file types. Paths include the organisation and property, and are checked on every read and upload. |
| Account deletion | Deleting a person works cleanly (UK GDPR erasure), and links to them are cleared (tested). |
| Demo data | All demo accounts use @example.com and one demo password that the founder sets before running seed.sql. |

## Out-of-code actions before real users

- Pay the ICO data protection fee (required unless exempt). **(confirm tier)**
- Solicitor review: right to work, PayPal holding funds (Beyond DIY must not hold customer money), the dispute rule, public reviews of tenants (NI defamation law), subscription terms.
- Decide whether to move to the Supabase Pro plan before real data (backups, leaked-password protection). **(confirm current plan features)**

---

# Part 0.2 decisions (27 November 2026)

Defaults you accepted (questions 13–26), plus decisions I made while building. Those I made are marked **(my call: tell me to change it)**.

## Reporting and approval

| Decision | Detail |
|---|---|
| Who can report | Tenants (for their home), owners, assigned managers, assigned team members, homeowners. |
| Approval | A tenant's report waits for the landlord, unless it's an emergency. Reports by the landlord side go straight to dispatch. |
| Who approves reports | Owners **and assigned managers**. **(my call)** |
| Emergency rules in the database | Gas smell, carbon monoxide, fire or smoke, sparks, and water near electrics are detected from the words used, even if the app missed it. The app shows the red screen (999, Gas Emergency Line 0800 002 001). |
| Emergencies go to the right trade | A gas or CO emergency is sent to a Gas Safe engineer, and sparks or water near electrics to an electrician, whatever category was picked. **(my call)** |
| Heating oil leak | Marked **urgent (amber)**, not a 999 emergency. Still needs landlord approval. |
| "Heating" category | Routed by the property's fuel: oil → oil heating engineer, gas or LPG → Gas Safe, heat pump → F-gas, electric → electrician. |
| "Not sure" | The landlord picks the right category when approving. |
| Extra categories | Oil heating, damp and mould, drainage, locks and security, appliances. |

## Who may attend

| Decision | Detail |
|---|---|
| Going live | The business must be verified, the owner's account verified, and every **legal** and **Beyond DIY standard** credential for the trade verified and in date. |
| Legal | Gas Safe for gas. F-gas for heat pumps and air conditioning (EU F-gas rules apply in NI). |
| Beyond DIY standard (not legally required in NI) | NICEIC **or** NAPIT for electrical; OFTEC for oil; public liability insurance for every trade. **(insurance for all trades is my call)** |
| Optional badges | WaterSafe, NFRC. |
| Handymen | Eligible only for carpentry, painting, flooring, locks and security, and appliances. **Never gas or electrical** (tested). |
| Workers | Only verified workers of the accepting business can be sent (tested). |
| Credentials | Tradespeople add them; only admin verifies. Editing a verified credential sends it back to review (tested). |

## Dispatch

| Decision | Detail |
|---|---|
| One at a time | The closest eligible, available tradesperson is alerted for **15 seconds** (the `dispatch_offer_seconds` setting), then the next closest. |
| Countdown | The app calls `dispatch_tick` when the countdown ends (no background timers in the MVP). |
| Nobody left | The job is marked "no tradesperson" so the landlord can see it. |
| Address | Hidden until accepted. Before that, the tradesperson sees only the area (e.g. "BT7, Belfast"), distance and description. |
| After accepting | Address, room, general access notes and the tenant's best visit times. **The tenant's private safe-access notes are never shared with tradespeople.** **(my call)** |
| ETA | Simulated: distance at 30 km/h plus 5 minutes (setting `assumed_speed_kmh`). |
| Job code | `BD-` plus 4 characters from the safe alphabet, e.g. `BD-7K3Q`, shown to the tenant with the attendee's name and photo. |

## Money

| Decision | Detail |
|---|---|
| Who approves prices | **Property owners only.** Managers can see quotes but can't approve them or see payments. **(my call)** |
| Commission | Added on top at the landlord's plan rate, locked on the job when the first quote is accepted. With no plan, the `default_commission_bps` setting (8%) is used. |
| Rounding | Each line, and the commission, rounds to the nearest penny, half up. **(confirm with accountant)** |
| VAT | Prices are entered including any VAT; an optional "VAT included" figure is stored for receipts. Commission is worked out on the total. **(confirm)** |
| Holding money | Accepted service fees are "held" by the payment **provider** (placeholder now, PayPal later). Beyond DIY never holds funds. **(confirm with solicitor)** |
| Dispute rule shown first | The landlord must accept the dispute rule before the service fee is taken (version `dispute-rule-v1` recorded). |
| Parts | Paid to the tradesperson in full **once the supplier invoice is uploaded**. |
| Closing | When the tradesperson closes the job with the required evidence, the held service fee is released: full price to the tradesperson, commission to Beyond DIY. There is no separate landlord sign-off step. **(my call: say if you want landlords to confirm)** |
| Standard dispute rule | Either side can use it after the visit and before parts are agreed. 35% of the service fee is kept (setting `dispute_keep_bps`); of that, the plan rate goes to Beyond DIY and the rest to the tradesperson; everything else is refunded. Your example is tested exactly. Disputes after the work are handled by admin. **(confirm wording with solicitor)** |

## Evidence

| Decision | Detail |
|---|---|
| Every job | At least one before photo and one after photo. |
| Gas and electrical jobs | Also a part photo with batch number, the supplier invoice and a certificate. Gas jobs also need the engineer's Gas Safe ID number. |
| After closing | No more evidence can be added. |

## Reviews

| Decision | Detail |
|---|---|
| When | Only after a closed job whose service fee has been released. |
| Who reviews whom | Landlord owners and the tenant review the tradesperson. The tradesperson reviews the landlord (the lead owner) and the tenant. |
| Limits | One review per person per job; one reply by the person reviewed; anyone who can see a review can report it. |
| Visibility | Reviews of tradespeople and landlords: all signed-in users. Reviews of tenants: verified tradespeople, the tenant and the author only. |
| Moderation | Admin, in SQL. Hiding a review **always** needs a written reason (enforced). Never hide a review just because it's negative (DMCC Act). |

## Assistant chat log

| Decision | Detail |
|---|---|
| Storage | Each person sees only their own messages. Logged as "scripted"; the app can't log anything as "model" (real AI comes later via a server function). |
| Retention | 90 days (setting `chat_retention_days`). Admin runs `select private.purge_old_chat();` (no scheduled jobs in the MVP). **(confirm retention)** |

---

# Part 1 decisions (27 November 2026)

| Decision | Detail |
|---|---|
| Defaults for questions 27–29 | Email confirmation **on**; draft privacy notice and terms with a required tick box; minimum password **12 characters** (letters and a number), set in the app and in Supabase. Founder said "just start building", so defaults were used. |
| Expo SDK | **58** (latest at build time), Expo Router, TypeScript strict, React Compiler on. Light mode only (as designed). |
| Sign-in token storage | iPhone Keychain / Android Keystore via `expo-secure-store`, split into chunks, "this device only". (Expo's own Supabase guide uses unencrypted storage; we chose the stronger option.) |
| Keys in the app | Only the project URL and **publishable** key, in `.env.local` (never committed). The app refuses to start if a secret key is pasted in. |
| Email confirmation | 6-digit **code** in the email instead of a link, because links don't open reliably in Expo Go. Password reset works the same way. **(my call)** |
| Consent enforced by the database | Every sign-up must confirm they are 18 or over and accept the draft privacy notice and terms. The database refuses otherwise and records the versions. **(confirm final wording with solicitor)** |
| Tenant join order | Code entered on step 1 but **checked after the email is confirmed**, so guessing is limited to 5 tries per account. The design shows "Code accepted" before sign-up; that would allow unlimited guessing by visitors. **(my call)** |
| Data minimisation | Tenants confirm "18 or over" instead of giving a date of birth; no mobile number at join. **(my call: easy to add back)** |
| Invite code format | Shown as `K7M2-QX9P`. The database accepts it with or without the dash or spaces, in any case. |
| Worker sign-up | Listed on "Who are you?" as "Worker (invite needed)". Invites appear once the worker's email is confirmed. |
| Tabs (from the design) | Landlord: Properties, Issues, Team. Manager: Landlords, Issues, Account. Tenant: Report, My issues. Homeowner: Home, History, Account. Tradesperson: Jobs, Team, Payouts, Verify. Worker: Jobs, Verify. Team member: Properties, Account. Admin: no screens. |
| Account access | A person icon at the top right for roles without an Account tab. |
| Help button | On every signed-in tab screen; not on sign-up, join, help or emergency screens. Opens a placeholder until Part 2. |
| Emergency card | Always on the tenant home: 999, and the NI Gas Emergency Line 0800 002 001. Red is used only for this. |
| Account deletion | "Ask us to delete my account" opens an email to a placeholder address (`privacy@example.com`). **Replace it with your real address before launch.** Admin deletes in SQL (tested in Parts 0.1 and 0.2). |
| Future features | Shown as greyed-out buttons with the part number, e.g. "Add property (coming in Part 3)". |

---

# Part 2 decisions (27 November 2026)

| Decision | Detail |
|---|---|
| Pipeline order (fixed) | 1. Emergency rules → 2. Gas or mains electrics DIY refusal → 3. Safety, harassment or fraud → Report a concern → 4. "Are you a person?" → always "No" → 5. Responder → 6. The answer is checked, and anything that breaks the rules is replaced. |
| Responder | Swappable `Responder` interface. **Scripted** in the MVP (nothing leaves Supabase). A real model goes through a Supabase Edge Function called `assistant`, with its key on the server, switched on with `EXPO_PUBLIC_ASSISTANT_MODE=model`. **(paid; confirm cost)** |
| Data sent to a real model (future) | Only the message text and the person's role. No name, email or address. **Update the privacy notice and DPIA before switching on (confirm).** |
| Emergency numbers | 999; NI Gas Emergency 0800 002 001 (never the GB number, which is tested); NIE Networks 03457 643 643 for danger from the electricity supply. |
| Emergency display in chat | Red "Possible emergency" card inside the conversation, with call buttons, as in the design. |
| Gas or electrics DIY | Always refused, including boiler "reset" questions. **(my call)** |
| Not a person | The greeting and a standing note say "automated assistant, not a person". The answer checks block any responder that claims to be human. |
| Northern Ireland information | HMO definition, alarms, EICR, gas safety and landlord registration answers are general information and say "not legal advice". |
| Chat log | Saved per person with the answer type; people see and delete **only their own**. Kept 90 days, cleared by admin with `select private.purge_old_chat();`. **(confirm retention)** |
| Labelling | The app can only label answers as "scripted". Labelling answers as a real model needs a database change when real AI is switched on. |
| Report a concern | The design's screen is in place; sending and automatic suspension come in Part 12. |
| Tests | 36 engine tests (`npm run test:assistant`), including a pretend AI that tries to give socket instructions and claims to be human. Both are blocked. |

---

# Email delivery (27 November 2026)

| Decision | Detail |
|---|---|
| Supabase default email (free plan) | Since 3 June 2026, templates can't be edited without your own email provider, so emails contain a confirmation **link**. Emails also only reach the project's team members, at about 2 per hour. |
| For now | Test sign-ups with your own Supabase login email: tap the link, then sign in. The demo uses seeded accounts (no email needed). |
| Before real users or a live sign-up demo | **Set up your own email provider** (e.g. Brevo or Resend, both with free tiers) on a domain you control, then apply the Part 1 code templates (README-PART-1, Step 3b). **(needs a domain: decide)** |

| Date | Decision |
|---|---|
| 27 Nov 2026 | Supabase's built-in email service blocks template edits and only emails team members. **Until a proper email service is connected:** confirm by link, then sign in. **Before real users:** connect your own email service (e.g. Brevo free plan) and switch on the code templates in README-PART-1 Step 3b. |

---

# Part 3 decisions (27 November 2026)

| Decision | Detail |
|---|---|
| Install and test steps | From Part 3 on, steps are given in the chat (founder's request). No separate README per part. |
| Wizard steps | Landlord, HMO: **5 steps** (basics → building → alarms → HMO details → HMO documents). Landlord, not HMO: **4** (the last is safety certificates). Homeowner: **3** ("Tell us about your home" → building → alarms). Each step saves as you go, so nothing is lost if the app closes. |
| Property type | House, flat, bungalow, maisonette, other, plus a separate **"Let room by room"** switch. The design shows "Rooms" as a type; a switch lets a flat be let by room too. **(my call)** |
| Rooms | A room-by-room property starts with one room per bedroom ("Room 1…"). Rooms are added on the property page, with occupancy (Occupied/Vacant) and the tenant's name. Room names are unique within a property. |
| HMO prompt | On the property page when 3+ people from 3+ households live there and it isn't marked as an HMO, with the NI HMO Unit check **(confirm)**. |
| Landlord Registration | Entered once per landlord (lead owner only), with an optional expiry. One registration per landlord, enforced by the database. |
| Owner type | Individual or company, set by the lead owner. Managers can't change it (tested). |
| Alarms | Three separate sections. Kitchen = heat alarm, other rooms = smoke alarm, plus CO alarm locations. Amber warnings: smoke/heat not interlinked in a let property; fuel-burning appliance with no CO alarm. Warnings only, never blocking **(confirm)**. |
| Fire alarm system | Grades A–D. For A–C, the certificate expiry is recorded and the certificate uploaded **(confirm that a certificate is needed for A–C)**. |
| Oil | Oil is the first heating option; tank location, bunded yes/no and last boiler service are recorded. |
| Certificates | EICR, gas safety, EPC and fire alarm certificate are stored once (one current copy per kind per property, enforced) and reused in the HMO list. Gas safety shows "Not applicable" with no gas; the fire certificate with no system or grade D. |
| HMO documents | The 13 items from the design, in its order: EICR, fire alarm certificate, emergency lighting, PAT, EPC, gas safety, chimney and flue declaration, CO alarm expiry, fire risk assessment, evacuation plans, funding letter, anti-social behaviour plan, proof of ownership. **(Confirm the current list with the NI HMO Unit; "funding letter" is as written in the design.)** Each can be uploaded with a valid-until date, or marked not applicable. |
| Expiry colours | Teal = valid; **amber** = due within 60 days, expired or missing; grey = not applicable. Red stays reserved for emergencies. |
| Uploads | Camera, photo library or PDF; JPEG, PNG, HEIC or PDF up to 10 MB; saved privately under `{organisation}/{property}/…`. The database refuses any record pointing outside that folder, or with `..` (tested). Viewing uses a link that works for 60 seconds. |
| Security fix | Reading a property straight after creating it was refused by the Part 0.1 rule (it looked the property up by id before it had fully saved). The rule now checks the property's organisation directly. All earlier tests still pass. |
| Who can add | Landlords (any owner of the organisation) and homeowners. Managers can edit assigned properties but not add new ones. |

## Tenancies and invites (Part 4)

- **One code per invite, shown once.** Only a peppered hash is stored. A lost code means making a new one, which revokes the old one. Codes last 7 days; 5 wrong tries in 15 minutes locks redeeming.
- **Landlord sets, tenant can't change:** room, dates, household, number of people, safe-access notes. **Tenant sets:** visit times, pets, photo consent. Tenants never see safe-access notes.
- **Safe-access notes are practical only** (e.g. "ring twice, hard of hearing"), max 500 characters, with a hint not to record diagnoses (UK GDPR special category data – confirm wording with an adviser).
- **Ending a tenancy** is a status change, not a delete: past reports and the audit trail stay. Unused codes are revoked automatically by the database, not the app.
- **Pets rule:** if a landlord turns pets off, existing pet records stay (we don't silently delete what a tenant told us). The landlord sees a warning and the tenant sees a notice. Whether a landlord can refuse pets is a tenancy/legal matter (confirm NI rules).
- **Shared preferences form** used in both join step 2 and My home, so the two can't drift apart.

## Reporting a problem (Part 5)

- **The check before sending is fixed rules, not AI.** The design says "Our AI checks it first"; the app says "We've checked your report" and states the checks are automatic. A real AI can be added later behind the same safety rules (as with the assistant). Saying it's AI when it isn't would mislead users.
- **Emergency rules run twice:** in the app while typing, and again in the database when saved. The database always wins, so a report can't be stored as non-urgent if its words say emergency.
- **No home tips for gas, electrics or any emergency.** Only "stay safe" steps and phone numbers (999, Gas Emergency 0800 002 001, NIE Networks 03457 643 643).
- **Emergencies never wait:** photos upload in the background after the emergency screen opens.
- **Spam limit:** 10 non-emergency reports per person per hour (`max_reports_per_hour` in app settings). Emergencies are never limited.
- **Photos are private:** stored in `job-media/{report}/`, max 6, viewed through 5-minute links. Camera and gallery photos are re-compressed with location data turned off (confirm on a real phone that GPS isn't kept).
- **Who sees the reporter's name:** landlord side and the reporter see the full name; a tradesperson on the job sees the first name only.
- **Cancel:** only while waiting for approval. After approval, stopping a job is handled with the tradesperson (later part).
- **Declining:** the landlord can add a reason (max 500 characters) that the tenant sees. Whether a repair can lawfully be declined depends on the tenancy and NI repair duties (confirm).

## Dispatch (Part 6)

- **One tradesperson is asked at a time**, closest first, for `dispatch_offer_seconds` (15 by default; use 120 while testing alone). If they decline or time out, the next closest verified and available person is asked.
- **The countdown is moved on by the apps** (report page and emergency screen, every 3 seconds). Before launch, also turn on the optional Supabase Cron sweep (every minute) so dispatch moves on when nobody has the app open.
- **Try again:** when nobody is free, the landlord side can ask everyone again (a new "round"), up to 10 times per job. Tenants see that their landlord can ask again.
- **Privacy:** before accepting, a tradesperson sees only the category, description, area (postcode district and town) and distance. The address appears after accepting and is hidden again once the job is finished. Customers see the tradesperson as "First L." with business name; no phone numbers are shared through the app.
- **Base area, not location:** tradespeople pick an area (e.g. South Belfast) instead of sharing GPS, so their home address is never stored. Distances and arrival times are estimates (assumed 30 km/h plus 5 minutes).
- **Only verified businesses can switch to available** (checked in the database).
- **Job code at the door:** customers are told to ask for the job code and only let in someone who knows it.
- **Workers attending** (sending a team member instead of yourself) comes with workers in Part 9.

## Quotes and payments (Part 7)

- **No real money moves.** The pay screen is a clearly labelled placeholder. Pressing "Pay (demo)" records the acceptance and a placeholder payment so the rest of the flow works. A real provider (PayPal) comes after the MVP; the provider, not Beyond DIY, will hold the money **(confirm with solicitor)**.
- **Accepting and paying are one step**, on the pay screen. The service fee can't be accepted until the dispute rule is ticked (version `dispute-rule-v1` recorded).
- **The figures come from the database.** The app shows the same half-up rounding (`lib/money.ts`, tested against the design's £80 → £86.40 and £28.00 / £58.40 examples). The "We couldn't agree" screen shows the database's own preview, so what you see is exactly what's settled.
- **Commission rate** is the landlord's plan rate (demo: Aoife on 7%, others 8% by default), locked on the job at the first accepted quote.
- **Who sees what:** tenants never see prices; managers and team members see quotes but not payments and can't approve; owners and homeowners approve and pay; tradespeople see their own full price, not the landlord's total.
- **Taking back a quote** is allowed until it's decided, so a typo can be fixed.
- **Parts** are paid to the tradesperson in full once the supplier invoice is uploaded (upload comes with evidence in Part 8).
- **When they can attend** is a simple choice (today, tomorrow, this week) for the MVP; exact time slots can come later.

## Evidence, closing and reviews (Part 8)

- **Closing is the tradesperson's step**, once the service fee is paid and the evidence list is complete. There's no separate landlord sign-off (as decided in Part 0.2 — say if you want landlords to confirm).
- **Evidence files** live in `job-media/{report}/evidence/`. Only people on the job can upload there; the landlord side can view; tenants don't see evidence. Files are viewed through 5-minute links. No evidence can be added after closing.
- **Gas and electrical jobs** need a part photo with batch number, the supplier invoice and a certificate; gas also needs the engineer's Gas Safe ID number (6–7 digits).
- **Reviews are one overall star rating plus an optional comment.** The design's sub-ratings (quality, time keeping, tidiness, value) are shown as prompts in the comment hint for the MVP; separate scores can come later.
- **Who reviews whom:** owner/homeowner or the tenant rates the tradesperson; the tradesperson rates the landlord and the tenant. One review per person per job, only after a completed, paid job.
- **Who sees reviews:** about tradespeople and landlords – everyone signed in; about tenants – only verified tradespeople and the tenant. Authors are shown as "First L." with their role. Everyone reviewed gets one public reply. Anyone can report a review; our team decides and always records a reason.
- **Security review:** I checked every permission check for NULL values after finding one; three were fixed (see the changelog).

## Video triage, video-fix fee and asking again (Part 8.1)

| Decision | Detail |
|---|---|
| Video call before quotes | Every job: the tradesperson does a video call before any service fee quote (setting `video_triage_required` = 1). Enforced in the database. **(Founder)** |
| Provider | Daily.co, free tier. Rooms are created by our Edge Function using a secret key; the app never sees it. Private rooms, personal tokens, 2-hour expiry, max 4 people, chat off, no recording. Opens in the phone's browser. **(Founder, confirm Daily's terms and UK GDPR position)** |
| Who joins | The person who reported it, plus the landlord side if they want. Housemates who didn't report it can't join. **(Founder)** |
| Outcomes | Visit needed, Fixed on the call, Not my trade, Emergency. "Start the call" must happen before an outcome can be recorded. **(Founder)** |
| Video-fix fee | One fixed fee set by Beyond DIY (£25 default, admin can change it), plus commission. The **owner** agrees before the call; managers can't agree prices. Charged only when the fix is confirmed by the person on the call or the landlord side; otherwise refunded in full. Tenants never see the amount. **(Founder)** |
| No confirmation | If nobody confirms the fix, the fee stays held. An automatic confirmation after a set time can be added later. **(my call)** |
| Ask again | After "We couldn't agree": the landlord side sends a new request straight away; the tenant's needs approval. The tradesperson they couldn't agree with is skipped, for every follow-up of the same problem. Only one open follow-up at a time. **(Founder)** |

## Verification and workers (Part 9)

| Decision | Detail |
|---|---|
| Who reviews | Beyond DIY, in the Supabase SQL editor (`private.review_step`). Nobody can verify themselves; the app can't call the review function. **(my call)** |
| Required steps (tradesperson) | ID and selfie, right to work, insurance, criminal record check, business and payouts, agreement; plus a trade registration if any of their trades needs one (gas, electrical, oil, heat pumps). Reference and workers are optional. |
| Required steps (worker) | ID and selfie, right to work, criminal record check, agreement; plus their own Gas Safe registration if they do gas work. Insurance and business are the business owner's. |
| Right to work | Home Office share code and date of birth, checked by Beyond DIY; then only the outcome and date are kept (share code and date of birth deleted). Irish citizens use their Irish passport or passport card instead (confirm with solicitor). |
| Criminal record | AccessNI basic check, shared through nidirect; certificate must be from the last 12 months; we record only that it was shared and the date (confirm the timeframe). |
| ID photos | Stored privately; Beyond DIY should delete them from Storage once verified (confirm the retention period in the privacy notice). |
| Agreement | Draft wording (`agreement-draft-2026-11`), signed in the app with no review. Solicitor to finalise (confirm). |
| Changes | Changing a required step (e.g. new insurance) sends the account back to review and switches off "available" until checked. Credentials that expire stop dispatch automatically (since Part 0.2). |
| Workers | Up to 20 per business; one employer per worker. A worker sent to a gas job needs their own verified Gas Safe registration. |
| Demo accounts | Declan, Orla, Fergal and Shauna were verified before this checklist existed, so they stay verified until they change a step. |

## Video provider and sharing (Part 8.2)

| Decision | Detail |
|---|---|
| Provider | **LiveKit Cloud** (free Build plan) instead of Daily. Open source, so it can later run on our own server without changing the app. **(Founder)** |
| In-app, still Expo Go | The call opens in a full-screen screen inside the app showing LiveKit's open-source meeting page (meet.livekit.io), joined with our own token. A native in-app call needs a development build, which needs an Apple Developer account on iPhone; that comes after the MVP. **(Founder)** |
| meet.livekit.io | It's LiveKit's public demo page, fine for the MVP and demo. Before launch, host our own copy of the open-source page or move to the native SDK. **(my call)** |
| Tokens | Signed by our Edge Function, 2 hours, one room per job (`bd-{job id}`), identity = the user's id, display name = "First L.". Calls aren't recorded. |
| Sharing without an Apple account | ~~Expo Go + EAS Update~~ dropped: Expo Go can't load updates published with a runtime version, and current EAS CLI forces one. Replaced by the web version (Part 8.3). **(Founder)** |

## Web version for remote demo users (Part 8.3)

| Decision | Detail |
|---|---|
| Why | People in Northern Ireland must use the app live while the founder demos from Nigeria. A web link works on iPhone and Android with no install and no Apple account. **(Founder)** |
| Hosting | Netlify (free), by dragging the built `dist` folder onto Netlify Drop. No command-line deploy needed. **(my call)** |
| Session on web | Kept in the browser tab only (`sessionStorage`): survives a refresh, wiped when the tab closes. Not `localStorage`, so a forgotten tab on a shared computer doesn't stay signed in for days. Phones still use the secure Keychain/Keystore. **(my call)** |
| Pop-ups on web | React Native's Alert does nothing in a browser, so `lib/alert.ts` uses the browser's own OK/Cancel boxes there. |
| Photos and files on web | The browser's chooser (it offers camera or library on phones). Files are read from the browser's own `blob:`/`data:` address only. |
| Video on web | The call opens in a new browser tab (LiveKit's page), because a page can't show another site's camera call inside itself safely. |
| Security headers | `public/_headers`: strict Content-Security-Policy (scripts only from our own site; connections only to Supabase), no framing (stops click-jacking), no referrer, HSTS, camera only for our own page, not indexed by search engines. Tested in Chrome with the policy on: no errors. |
| Not a public launch | The link is unlisted and `noindex`. Access is still controlled by sign-in and the database rules; the link itself gives nothing away. |

## Managers and team (Part 10)

| Decision | Detail |
|---|---|
| Who adds and removes managers | The **lead owner** only (unchanged from Part 0.1). Co-owners can change which properties a manager has. **(my call)** |
| Properties chosen up front | An invite must include at least one property (checked in the app); the database also accepts an empty list so a landlord can pause a manager without removing them. |
| Invite properties | Kept on the invite and applied only when the manager accepts with the invited, confirmed email. Before that they see nothing. |
| Managers can't widen their access | They can't change their own properties, approve their own request or add rows directly (all tested). |
| Leaving | A manager can stop managing at any time; access ends straight away. Past reports stay with the landlord. |
| Asking a landlord | Same "If that email belongs to a landlord…" message whether or not the landlord exists, so the form can't be used to check who uses Beyond DIY. |
| What managers can do | See their assigned properties, report and follow problems. They can't approve prices, pay, change billing or add managers. **(Founder – confirm)** |
| "Let Beyond DIY manage it" | Still switched off (feature flag `beyond_diy_managed`). Not shown in the app until the service exists. **(Founder)** |
| Manager contracts and data sharing | A landlord sharing tenants' details with a manager needs a written agreement between them; the privacy notice should name managers as a category of people who see data. **(confirm with a solicitor)** |

## Web build fix (Part 10.1)

| Decision | Detail |
|---|---|
| Fonts and icons folder | Renamed from `assets/node_modules` to `assets/vendor` after every web build, because Netlify drops any `node_modules` folder on upload. The script stops with an error if any `node_modules` folder is left, so a broken build can't be uploaded by mistake. |
| Laptop layout | Pages are capped at 640px wide and centred. The app is designed for phones; investors on laptops still get a tidy view. |

## Plans and pricing (Part 11)

| Decision | Detail |
|---|---|
| Free Starter | 1–2 properties free. August is free for 2 tenancies and Landlord Studio for 3 units, so a paid Starter would be the expensive option. Income comes mainly from commission on jobs. **(Founder)** |
| Counting | By properties (not rooms or tenancies). An HMO counts as 1 property. **(Founder)** |
| Plans | Starter free (2), Growth £9.99 (5), Portfolio £24.99 (15), HMO Pro £49.99 (40 + £1.50 each), Custom, Homeowner free. **(Founder)** |
| Managers per plan | Starter 1, Growth 1, Portfolio 3, HMO Pro unlimited. Managers invited by a landlord never pay. **(Founder)** |
| Agency plan | £1.50 per property a month, £29 minimum, paid by the manager; covered landlords use the app free. A property is never paid for twice. **(Founder)** |
| Upfront discounts | 5% / 10% / 20% for 3 / 6 / 12 months. **(Founder)** |
| Super admin | Account type `admin`, set only in the Supabase SQL editor (sign up as a Manager first, then change the type). Every admin function checks it in the database. Two-factor login for admin comes with the post-MVP two-factor work. **(my call)** |
| Changing prices | New prices apply to new sign-ups and plan changes; existing customers keep the price stored on their subscription. Customers get at least 30 days' notice before a change to their own plan. **(confirm with a solicitor: UK subscription and consumer rules)** |
| Who changes the plan | The lead owner only. Co-owners can see it. Managers can't see a landlord's billing. |
| Offer codes | Not readable by app users. One use per landlord, limited places, optional end date. |
| Payment | Placeholder for the demo, like Part 7. Live billing (Stripe or PayPal subscriptions, renewal reminders, failed payments) is a separate step after the demo. |
| VAT | Prices shown as entered. If Beyond DIY registers for VAT, consumer prices must include VAT. **(confirm with an accountant)** |
| Change history | Plans, prices, discounts, offers, settings and feature switches are recorded in the append-only audit log with who changed them. |

## Part 12 plan: safety, staff roles and the admin web dashboard (decided 5 December 2026, to build after the demo)

| Decision | Detail |
|---|---|
| Admin dashboard | A separate web app (`admin-web/`, own Netlify site), not screens in the phone app. The Part 11 admin tabs move there and leave the phone app. **(Founder)** |
| Staff roles | Super admin (everything, incl. plans, settings, staff, audit log), Admin (concerns, verification, reviews, disputes, suspensions, look-up), Support (read-only; can't change anything or open right-to-work documents). **(Founder)** |
| Two-factor login | Required for every staff role (authenticator app). The database refuses staff actions without it. 30-minute idle sign-out. **(Founder)** |
| Auto-pause (option B) | A tradesperson stops getting new jobs straight away on a "someone not on the list turned up" report, or a Safety report where the reporter ticks "I felt unsafe / threatened / inappropriate behaviour". Other safety reports go to the urgent queue without a pause. **(Founder)** |
| Auto-pause safeguards | Only people on that job (reporting tenant, landlord, their manager), within 7 days of the visit; new jobs only (today's booked jobs are flagged, not cancelled); neutral message to the tradesperson without the reporter's name; urgent admin queue with a 24-hour target; repeat false reporters flagged and lose the ability to trigger a pause; every pause and restore logged with a reason. |
| Suspended accounts | Can still sign in to see why and ask for a review; can't take jobs, report, quote or pay. Enforced in the database. Restoring needs a reason. |
| Staff never delete | Only pause, hide or close. Opening personal documents asks for a reason and is logged. |
| Legal | Terms of use must allow pausing while a report is checked; safeguarding process; how long concern evidence is kept; limited, logged staff access to right-to-work documents. **(confirm with a solicitor / UK GDPR)** |

### Part 12a/12b, how it was built

| Decision | Detail |
|---|---|
| Staff accounts | Account type stays `admin`; the role lives in `staff_members` (no new account type, so the file runs in one go in the Supabase SQL Editor). A super admin adds staff from an existing confirmed Manager account with no landlords; landlord or tradesperson accounts can't be made staff. |
| Two-factor rollout | `staff_mfa_required` starts at 0 so today's phone admin keeps working, and is switched to 1 in the SQL editor when the web dashboard (with authenticator-app sign-in) goes live. It can't be changed from the app. **(my call)** |
| Private files for staff | Storage only lets staff open a file for 10 minutes after they log why (`staff_open_document`). Support can open concern and job photos, never ID or right-to-work documents. |
| Disputes in the dashboard | Read-only for now; changing a settled split needs real payments first. **(my call)** |
| Emails to reporters when a concern closes | Recorded as `reporter_notified_at`; sending comes with the dashboard (Part 12c), via Brevo. |

### Part 12b.4: "Who came?" (founder decision, 6 December 2026)

| Decision | Detail |
|---|---|
| Pause straight away | Only Safety reports where the reporter ticks "I felt unsafe / threatened / inappropriate behaviour" (harassment). **(Founder)** |
| "Someone not on the list" | The business is asked who attended (2 hours). A verified team member clears it; "not on this list" or no answer pauses them. Staff still review every report. **(Founder)** |
| No scheduled job | The deadline is checked whenever the system asks "is this business live?", so it takes effect the moment it passes. **(my call)** |
| Settings | `not_on_list_mode` and `who_came_minutes`, changeable by super admin. |

### Part 12c/12d: the staff dashboard (6 December 2026)

| Decision | Detail |
|---|---|
| Technology | Vite + React + TypeScript (strict), React Router, supabase-js. Separate from the Expo app: smaller, no phone code, its own security headers. **(my call)** |
| Two-factor in the dashboard | Always required at sign-in, even while the database switch is still 0, so there is never a window where the dashboard works without it. **(my call)** |
| Sessions | Kept in the browser tab only (sessionStorage); 30-minute idle sign-out. Nothing stays on a shared computer. |
| Data access | Only through the `staff_*` / `admin_*` database functions, which check the role on every call. Menus hidden by role are a convenience, not the protection. |
| Sensitive values | Share codes and dates of birth are partly hidden on screen; staff open the document (logged) if they need more. **(my call)** |
| Phone app | Super admin screens removed; staff accounts see a pointer to the dashboard. A lost phone can't expose staff tools. **(Founder, from Part 12 plan)** |
| Reporter emails | Not built yet; needs Brevo. After the demo. **(my call)** |
| Legal | Logged reasons for opening documents, partial hiding of right-to-work data, and how long the access log is kept. **(confirm with a solicitor / UK GDPR)** |

### Part 12e: real AI and documents (6 December 2026)

| Decision | Detail |
|---|---|
| Real AI, not "looks like AI" | Founder asked for the chatbot to look AI-connected. I built a real AI connection instead: presenting fixed answers as AI to investors or users would be misleading. **(my call, founder agreed)** |
| Provider | Groq free plan: no card, no charges (it just stops at the limit), and it doesn't train on your data according to a third-party summary. Google Gemini's free tier was ruled out: its terms only allow paid use for apps used by people in the UK. The function works with any OpenAI-compatible provider, so a paid model (e.g. Claude) is a change of secrets only. **(Founder: free option; confirm Groq's terms and data processing before launch: UK GDPR)** |
| What's sent | Question, account type, the last 6 chat lines. No names, emails, addresses or job details. The chat note asks people not to share personal details. |
| Safety | The app's fixed safety rules run before the AI and check after; the AI's own instructions also forbid gas/electrical instructions, claiming to be a person and quoting plan prices. |
| Fallback | Any AI problem → the fixed answers, labelled as fixed. The chat never just fails. |
| Limits | 40 questions per person per day (setting). The free plan also has its own per-minute limit (about 8,000 tokens a minute per model); the smaller model is tried when the larger is busy. |
| Labels | `responder` can now be `scripted` or `model`; anything else (e.g. a person) is refused. The app labels its own messages (people can only write their own chat history). |
| Staff documents | Admins see every document at any time, in full, with download, because they must check with official bodies (GOV.UK share code check, Gas Safe Register…). One logged reason per look; each file opened is logged. Support excluded. **(Founder; confirm retention of downloaded copies: UK GDPR)** |
| Downloaded files | Files downloaded to a staff computer leave our access controls. Staff should delete them after checking. **(confirm a staff data-handling policy)** |

