# Part 0.2 – How to install and test (reporting, jobs, money, reviews)

**Time needed:** about 10 minutes.
**Before you start:** Part 0.1 must already be installed and passing (it is).
**This does NOT delete anything.** It adds to your existing database.

> Honest status: I tested this on a local copy of PostgreSQL, on top of Part 0.1. All 74 new tests pass and the 68 old tests still pass. It has **not** been run on your real Supabase project yet.

---

## Step 1 – Unzip the new files

1. Find `beyond-diy-part-0.2.zip` in your Downloads folder.
2. Right-click → **Extract All…** → destination `D:\focalleap\Clients\beyound-diy` → **Extract**.
3. If Windows asks about replacing files, choose **Replace the files in the destination**. Your `seed.sql` password edit will be overwritten in the folder, but that's fine: Part 0.1 is already installed in Supabase.

New files in `beyond-diy\supabase\`:
- `schema-part-0.2.sql`
- `seed-part-0.2.sql`
- `tests-part-0.2.sql`

## Step 2 – Install the new tables

1. Supabase → your project → **SQL Editor** → **+ New query**.
2. In VS Code open `supabase/schema-part-0.2.sql` → **Ctrl + A** → **Ctrl + C**.
3. Paste into Supabase → **Run**.

✅ **Expected:** `Success. No rows returned`
❌ **Error?** Copy the full red message and send it to me. Don't continue.

## Step 3 – Load the demo jobs

1. **+ New query** → copy all of `supabase/seed-part-0.2.sql` → paste → **Run**.
   (No password to set: the two new demo tradespeople use the same password as your other demo accounts.)

✅ **Expected:** a small table with **2 jobs**:

| job_code | category | status | tradesperson |
|---|---|---|---|
| BD-xxxx | Plumbing | closed | Moore Plumbing & Heating |
| BD-xxxx | Heating | service_fee_quoted | Moore Plumbing & Heating |

(The 4 letters after `BD-` are random.)

## Step 4 – Run the new tests

1. **+ New query** → copy all of `supabase/tests-part-0.2.sql` → paste → **Run**.

✅ **Expected:** first row `PASS | SUMMARY: 74 of 74 tests passed`, and every row PASS.

## Step 5 – Re-run the Part 0.1 tests (regression check)

1. **+ New query** → copy all of `supabase/tests.sql` → paste → **Run**.

✅ **Expected:** still `PASS | SUMMARY: 68 of 68 tests passed`.

## Step 6 – Security Advisor

**Advisors → Security Advisor → Refresh.**

- The same expected warnings as before: our app functions can be run by signed-in users (by design), and leaked password protection is off.
- **Not expected:** any ERROR item. If you see one, send me a screenshot.

---

## Test checklist

| # | Check | Expected |
|---|---|---|
| 1 | schema-part-0.2.sql | "Success. No rows returned" |
| 2 | seed-part-0.2.sql | Table with 2 jobs |
| 3 | tests-part-0.2.sql | `SUMMARY: 74 of 74 tests passed` |
| 4 | tests.sql (Part 0.1) | Still `68 of 68` |
| 5 | Storage | 4 private buckets (new: `job-media`) |
| 6 | Security Advisor | No ERROR items |

**What the new tests prove** (highlights):
- **Your money examples, exactly:** £80.00 + 8% = £86.40; parts £24.70 + £1.98 = £26.68; dispute: paid £86.40, kept £28.00 (£25.76 + £2.24), refunded £58.40.
- Commission follows the landlord's plan (Aoife is on 7%: £80.00 + £5.60).
- Tenant reports wait for approval; emergencies don't. "I can smell gas" is caught even if the app missed it, and goes to a Gas Safe engineer.
- Heating oil leak is amber (urgent), not 999.
- Only the closest eligible tradesperson is alerted, for 15 seconds, then the next. Expired offers can't be accepted.
- The address stays hidden until the tradesperson accepts. The tenant sees who is coming and the job code.
- Tenants never see prices. Managers can't approve prices or see payments.
- Parts money waits for the supplier invoice. Gas jobs can't close without part photos with batch numbers, the invoice, the certificate and the Gas Safe ID.
- Handymen never get gas work. Expired or suspended credentials block jobs. Unverified workers can't attend.
- Editing a verified credential sends it back to review. Nobody can verify themselves.
- Reviews only after paid, completed jobs. One each, one reply. Reviews of tenants are seen only by verified tradespeople and the tenant.
- Accounts with job history can still be erased on request.

---

## New demo accounts (same password as the others)

| Person | Email | Role |
|---|---|---|
| Fergal Doyle | fergal.trade@example.com | Verified handyman (south Belfast) |
| Shauna McKee | shauna.trade@example.com | Verified plumber (north Belfast, further away) |

Declan now has Gas Safe, OFTEC, WaterSafe and insurance. Orla has NICEIC and insurance. All four tradespeople are "available".

## Useful admin SQL

```sql
-- Give tradespeople 30 seconds instead of 15 to accept a job
update public.app_settings set int_value = 30 where key = 'dispatch_offer_seconds';

-- Verify a credential
update public.business_credentials set status = 'verified', reviewed_at = now()
where id = 'PASTE-CREDENTIAL-ID';

-- Hide a review (a reason is required, and never hide one just because it's negative)
update public.reviews set status = 'hidden', moderation_reason = 'Contains personal phone number', moderated_at = now()
where id = 'PASTE-REVIEW-ID';

-- Delete assistant chats older than 90 days
select private.purge_old_chat();
```

---

## What could go wrong

| Problem | Meaning | What to do |
|---|---|---|
| `type "credential_kind" already exists` | schema-part-0.2.sql was already run. | Nothing needed, it's installed. To start again: reset.sql, then all four install files in order. |
| seed-part-0.2.sql: `Run seed.sql first` | The Part 0.1 demo data is missing. | Run seed.sql (with your password), then this file again. |
| seed-part-0.2.sql: `duplicate key` | It was already run. | Fine, the demo jobs exist. |
| A test says FAIL | Real Supabase differs from my local copy in that spot. | Send me the FAIL rows. |

## Full clean reinstall order (if ever needed)

`reset.sql` → `schema.sql` → `seed.sql` (set password) → `schema-part-0.2.sql` → `seed-part-0.2.sql` → `tests.sql` → `tests-part-0.2.sql`

---

## Next: Part 1 – the app itself

Theme (your design), sign-in and sign-up for all account types, tenant join with code, role-based tabs and the floating help button. This is where we create the Expo project on your laptop. I'll describe it and wait for your "go".
