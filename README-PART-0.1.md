# Part 0.1 – How to install and test the database

**Time needed:** about 15 minutes.
**What you need:** your Supabase project (London region), VS Code, and this folder unzipped.

> Honest status: I ran all of this against a local copy of PostgreSQL with stand-ins for Supabase, and all 68 tests passed. It has **not** been run on your real Supabase project yet. If anything shows an error, copy the whole message and send it to me. I'll fix it before we add anything new.

---

## Step 1 – Unzip the files

1. Find `beyond-diy-part-0.1.zip` in your Downloads folder.
2. Right-click it → **Extract All…**
3. For the destination, type: `D:\focalleap\Clients\beyound-diy` → click **Extract**.
4. You should now have `D:\focalleap\Clients\beyound-diy\beyond-diy\supabase\` containing four `.sql` files.

## Step 2 – Open the folder in VS Code

1. Open **VS Code**.
2. **File → Open Folder…** → choose `D:\focalleap\Clients\beyound-diy\beyond-diy` → **Select Folder**.
3. If VS Code asks "Do you trust the authors?", click **Yes**.

## Step 3 – Set your demo password (important)

1. In VS Code, open `supabase/seed.sql`.
2. Find the line with `CHANGE ME` (around line 14):
   ```
   demo_password constant text := 'CHANGE-ME-before-running-2026';
   ```
3. Replace only the text **between the single quotes** with your own password: 12 or more characters, and no single quote (`'`) inside it. For example: `'Belfast-Demo-Strong-91'`
4. Save the file (**Ctrl + S**).
5. Store this password in your password manager. All 12 demo accounts use it.

seed.sql refuses to run until you've done this.

## Step 4 – Run the schema in Supabase

1. Go to **supabase.com** → open your project `beyond-diy-dev`.
2. In the left sidebar, click **SQL Editor**.
3. Click **+ New query** (top left).
4. In VS Code, open `supabase/schema.sql` → press **Ctrl + A** (select all) → **Ctrl + C** (copy).
5. Click into the Supabase editor → **Ctrl + V** (paste).
6. Click **Run** (bottom right), or press **Ctrl + Enter**.

✅ **Expected:** `Success. No rows returned`
❌ **If you see an error:** copy the full red message and send it to me. Don't run the next file.

## Step 5 – Load the demo data

1. Click **+ New query** again.
2. Copy all of `supabase/seed.sql` (with your password) → paste → **Run**.

✅ **Expected:** a table with **12 rows**: Aoife Kerr, Beth Ferguson, Ciaran Boyd, and so on.
❌ **"Edit seed.sql first"** means you skipped Step 3.

## Step 6 – Run the security tests

1. Click **+ New query**.
2. Copy all of `supabase/tests.sql` → paste → **Run**.

✅ **Expected:** a table whose first row says
`PASS | SUMMARY: 68 of 68 tests passed`
and every row below it says **PASS**.

❌ **If any row says FAIL:** take a screenshot of the whole table (or copy the FAIL rows) and send it to me.

The tests undo all their own changes, so you can run them as many times as you like.

## Step 7 – Run Supabase's Security Advisor

1. Left sidebar → **Advisors** → **Security Advisor**.
2. Click **Refresh** (or **Rerun linter**).

**Warnings that are expected and safe:**
- "Function … can be executed by authenticated users" (or similar wording) for our app functions, such as `create_tenant_invite` and `redeem_tenant_invite`. Signed-in users are meant to call these, and every one checks permissions itself.
- "Leaked password protection is disabled". That's a paid-plan feature; we'll decide on it before any real users join.

**Not expected:** any **ERROR**-level item, or anything mentioning "RLS disabled" or "Security definer view". If you see one, send me a screenshot.

## Step 8 – Quick look around (optional, 2 minutes)

1. Left sidebar → **Table Editor**.
2. Open `properties`: you should see **4** demo properties.
3. Open `profiles`: you should see **12** people.
4. Left sidebar → **Storage**: you should see **3** buckets (`avatars`, `property-documents`, `verification-evidence`), each marked **Private**.

---

## Test checklist (what "working" means)

| # | Check | Expected |
|---|---|---|
| 1 | schema.sql runs | "Success. No rows returned" |
| 2 | seed.sql runs | Table of 12 demo people |
| 3 | tests.sql runs | First row: `PASS – SUMMARY: 68 of 68 tests passed` |
| 4 | Security Advisor | No ERROR items; only the expected warnings above |
| 5 | Storage | 3 buckets, all Private |
| 6 | Running tests.sql a second time | Still 68 of 68 (tests leave no traces) |

**Security tests included** (all in tests.sql):
- Visitors who aren't signed in can't read any data except the price list.
- Tenants see only their own home, room and tenancy, never housemates or safe-access notes.
- Nobody can make themselves admin or change their account type.
- Managers see only assigned properties, can't add properties or managers, and can't see billing. Access is removed immediately when revoked.
- Landlords can't see or change other landlords' data, or move properties between accounts.
- Invite codes: stored only as hashes, single use, expire after 7 days, and lock the account out after 5 wrong guesses.
- Tradespeople and workers can't verify themselves; a worker can't have two employers.
- Nobody can sign up as admin or team member.
- The audit log can't be deleted, even by admin.
- Every table has security rules on; all buckets are private; every privileged function is locked.
- Deleting an account works cleanly (UK GDPR erasure).

## Regression checklist (run after every future part)

1. Run `tests.sql`: still all PASS (the number of tests will grow).
2. Run the Security Advisor: no new ERROR items.
3. Sign in to a few demo accounts in the app (from Part 1) and check each sees only its own data.

---

## What could go wrong

| Problem | What it means | What to do |
|---|---|---|
| `type "account_type" already exists` | schema.sql was already run once. | Run `reset.sql` first, then schema.sql again. |
| `permission denied for table users` (on seed.sql) | Supabase blocked writing demo accounts directly. | Send me the message. I'll switch to creating demo accounts through the dashboard. |
| seed.sql: `duplicate key value` | seed.sql was already run. | Run reset.sql → schema.sql → seed.sql again. |
| A test says FAIL | Real Supabase behaves differently from my local copy in that spot. | Send me the FAIL rows. Nothing is broken for users yet. |
| reset.sql says "Buckets not removed" | A bucket still has files in it. | Harmless. Empty the bucket in Storage if you want it gone. |
| Project shows "Paused" | Free projects pause after about a week without activity. | Click **Restore project**. Open the project the day before the demo. |

## Demo accounts

All use `@example.com` and the password you set in Step 3.

| Person | Email | Role in the demo |
|---|---|---|
| Aoife Kerr | aoife.owner@example.com | Landlord (lead owner), 2 properties; HMO tools on |
| Ciaran Boyd | ciaran.owner@example.com | Second landlord, 1 property |
| Niamh Quinn | niamh.manager@example.com | Manager working for both landlords |
| Sean Doherty | sean.tenant@example.com | Tenant, Room 1 at Demo Avenue |
| Erin Walsh | erin.tenant@example.com | Tenant, Room 2 |
| Tomas Kowalski | tomas.tenant@example.com | Tenant, Room 3 |
| Mairead Kelly | new.tenant@example.com | New tenant with no home yet (use her to demo the invite code) |
| Declan Moore | declan.trade@example.com | Verified sole trader (plumbing and heating) |
| Orla Hughes | orla.trade@example.com | Verified limited company (electrical) |
| Ruairi Byrne | ruairi.worker@example.com | Orla's worker, **not yet verified** |
| Grainne Lynch | grainne.home@example.com | Homeowner |
| Beth Ferguson | beth.team@example.com | Beyond DIY team member |

**Admin jobs in SQL** (examples you can paste into the SQL Editor later):

```sql
-- Set the homeowner monthly price to £12.00
update public.plan_prices set price_pence = 1200
where plan_id = (select id from public.plans where code = 'homeowner') and billing_period = 'monthly';

-- Mark a worker as verified
update public.account_verifications set status = 'verified', reviewed_at = now()
where profile_id = (select id from public.profiles where email = 'ruairi.worker@example.com');
```

---

## Next: Part 0.2

Quotes, placeholder payments, disputes (the 35% rule), reviews both ways, issue categories (including oil heating and damp and mould), the job record with evidence rules, dispatch settings and the assistant chat log. I'll describe it and wait for your "go".
