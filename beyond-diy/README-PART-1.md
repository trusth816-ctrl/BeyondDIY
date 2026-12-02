# Part 1 – The app on your iPhone: theme, sign-in, sign-up, tenant join, tabs, help button

**Time needed:** about 45 minutes the first time.
**You need:** Windows laptop, PowerShell, VS Code, your iPhone with **Expo Go** (updated), and your Supabase project.

> Honest status: I checked that the app passes **TypeScript strict**, **lint**, and **builds a full iOS bundle** with no errors. The database update passed 9 new tests, and the 68 + 74 earlier tests still pass. **I could not open it on a real phone.** If anything looks wrong or shows an error, take a screenshot (Windows + Shift + S, then Ctrl + V into our chat) and I'll fix it before Part 2.

Copy each grey box **on its own**, paste into PowerShell, press **Enter**, and wait for it to finish before the next one.

---

## Step 1 – Unzip

1. Right-click `beyond-diy-part-1.zip` → **Extract All…** → destination `D:\focalleap\Clients\beyound-diy` → **Extract**.
2. If asked, choose **Replace the files in the destination**.
3. You now have `D:\focalleap\Clients\beyound-diy\beyond-diy\app\`.

## Step 2 – Database update (Supabase SQL Editor)

1. Supabase → **SQL Editor** → **+ New query**.
2. Copy all of `supabase/schema-part-1.sql` → paste → **Run**. ✅ Expected: `Success. No rows returned`.
3. **+ New query** → copy all of `supabase/tests-part-1.sql` → paste → **Run**. ✅ Expected: `PASS | SUMMARY: 9 of 9 tests passed`.
   (If you can't copy results, a screenshot is perfect.)

## Step 3 – Supabase sign-in settings (dashboard, about 5 minutes)

Supabase moves these menus around now and then. If you can't find something, use the search box at the top of the dashboard.

**3a. Email confirmation and password rules**
1. Left sidebar → **Authentication** → **Sign In / Providers** (may be called **Providers**) → click **Email**.
2. Make sure **Confirm email** is **ON**.
3. **Minimum password length**: type `12`.
4. **Password requirements**: choose **Letters and digits** (or stronger).
5. **Email OTP length**: leave at `6`.
6. Click **Save**.

**3b. Make the emails show a code** ⚠️ *Since June 2026 this only works once you have your own email provider (custom SMTP). On a new free project the template editor is locked: skip 3b for now, and confirm sign-ups by tapping the link in the email, then signing in.*
1. Left sidebar → **Authentication** → **Emails** (or **Email Templates**).
2. Open **Confirm signup**. Replace the **body** with this, then **Save**:
   ```html
   <h2>Welcome to Beyond DIY</h2>
   <p>Your confirmation code is:</p>
   <p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
   <p>Enter it in the app. It expires soon. If you didn't sign up, ignore this email.</p>
   ```
3. Open **Reset password** (may be called **Reset Password**). Replace the body with this, then **Save**:
   ```html
   <h2>Reset your Beyond DIY password</h2>
   <p>Your code is:</p>
   <p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
   <p>If you didn't ask for this, ignore this email. Your password has not changed.</p>
   ```

> **Free plan email limit:** Supabase's built-in email sender only sends a few emails an hour. That's fine for testing. Before launch, connect a proper email service (confirm). The demo accounts don't need emails.

## Step 4 – Get your two public values

1. Left sidebar → **Project Settings** (gear icon) → **API Keys**.
2. Copy the **Publishable key**. It starts with `sb_publishable_`.
   ⚠️ **Never** copy the **Secret key** or `service_role` key into the app. The app refuses to start if you do.
3. **Project Settings** → **Data API** (or the API page) → copy the **Project URL**, e.g. `https://abcdefgh.supabase.co`.

## Step 5 – Install the app's packages

**Box 1**
```
cd D:\focalleap\Clients\beyound-diy\beyond-diy\app
```

**Box 2** (takes 1–3 minutes)
```
npm install
```
✅ Expected: ends with `added … packages`. Warnings in yellow are normal.
❌ `ERESOLVE` errors: run `npm config get legacy-peer-deps`. It must say `true`. If not, run `npm config set legacy-peer-deps true` and repeat Box 2.

## Step 6 – Add your Supabase values

**Box 3** (makes your private settings file from the example)
```
copy .env.example .env.local
```

**Box 4** (opens it in VS Code)
```
code .env.local
```
Replace the two example values with yours from Step 4. Keep everything else the same:
```
EXPO_PUBLIC_SUPABASE_URL=https://abcdefgh.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxxxxxxx
```
Save with **Ctrl + S**. This file is never uploaded to GitHub (it's in `.gitignore`).

## Step 7 – Run it on your iPhone

**Box 5**
```
npx expo start
```
1. A QR code appears in PowerShell.
2. On your iPhone, open the **Camera** app and point it at the QR code → tap the banner → it opens in **Expo Go**.
3. The first load takes about 30 seconds.

**If it doesn't connect** (stuck loading, or "Could not connect"): press **Ctrl + C** in PowerShell, then:
```
npx expo start --tunnel
```
If it asks to install `@expo/ngrok`, type `y` and press **Enter**.

**If Expo Go says the project is incompatible with this version:** update Expo Go from the App Store, then try again. If it still fails, screenshot the message for me.

To stop the app: click PowerShell and press **Ctrl + C**.

## Step 8 – First backup to your private GitHub repo

Only do this after the app opens. Run these **one at a time** from the project folder.

**Box 6**
```
cd D:\focalleap\Clients\beyound-diy\beyond-diy
```
**Box 7** (only the first time on this laptop; use your own name and GitHub email)
```
git config --global user.name "Uthman Dantata"
```
```
git config --global user.email "you@example.com"
```
**Box 8**
```
git init
```
```
git add .
```
**Box 9** (check that no secret file is included)
```
git status
```
✅ You must **NOT** see `.env.local` in the list. If you do, stop and tell me.

**Box 10**
```
git commit -m "Part 0.1, 0.2 and 1: database, security tests and app foundation"
```
```
git branch -M main
```
```
git remote add origin https://github.com/trusth816-ctrl/BeyondDIY.git
```
```
git push -u origin main
```
A browser window may open asking you to sign in to GitHub. Do that, then come back.

❌ **`rejected … fetch first`** (the GitHub repo already has a README): run
```
git pull origin main --allow-unrelated-histories --no-edit
```
then `git push -u origin main` again.

---

## Test checklist (expected results)

Demo accounts use the password you set in `seed.sql`.

| # | Do this | Expected |
|---|---|---|
| 1 | Open the app | Welcome screen: teal **B** logo, "Beyond DIY", **Sign in**, **Create an account**, "Have an invite code…" |
| 2 | Sign in as `aoife.owner@example.com` | **Properties** tab: 2 properties. "Rooms on Demo Avenue" shows **amber "2 open"** (the radiator and the hinge) and a **Rooms** chip |
| 3 | Aoife → **Issues** tab | 3 issues: the dripping tap (**Done**, green), the radiator (**In progress**), the wardrobe hinge (**Needs approval**, amber) |
| 4 | Aoife → **Team** tab | "You – Owner" and **Niamh Quinn – Manager, 1 property** |
| 5 | Tap the person icon (top right) → **Sign out** → confirm | Back to the Welcome screen |
| 6 | Sign in as `sean.tenant@example.com` | **Hi Sean**: Demo Avenue, Room 1. Red emergency card with **Call 999** and **Gas Emergency 0800 002 001** |
| 7 | Sean → **My issues** | Only Sean's own issue (the tap). **Not** Erin's radiator or Tomas's hinge |
| 8 | Sign in as `niamh.manager@example.com` | **Your landlords**: Kerr Lettings (1 property) and Boyd Property (1 property) |
| 9 | Sign in as `declan.trade@example.com` | **Jobs**: no new requests; **My jobs**: 2 jobs. **Verify** tab: green "verified", Gas Safe, OFTEC and others green |
| 10 | Sign in as `ruairi.worker@example.com` | **Verify**: amber "Verification in progress" (he is not verified) |
| 11 | Sign in as `grainne.home@example.com` | **Hi Grainne**: 3 Fictional Gardens |
| 12 | Sign in as `beth.team@example.com` | "No properties yet" (Beyond DIY management is switched off) |
| 13 | Any signed-in tab | Round teal **help button** bottom right → opens **Help** (no help button on that screen) |
| 14 | Welcome → **Create an account** → Landlord → use **your real email** | Code arrives by email → enter it → lands on **Properties** with "No properties yet" |
| 15 | Same, choose **Landlord** and tick **HMO tools** | Account screen (person icon) says "HMO tools: on" |

**Tenant join test (uses a real email):**
1. In the Supabase SQL Editor, run this to create a code for Aoife's flat **as Aoife**:
   ```sql
   begin;
   select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000001","role":"authenticated"}', true);
   select * from public.create_tenant_invite('30000000-0000-4000-a000-000000000004');
   commit;
   ```
   Note the 8-character `code`.
2. In the app: Welcome → **Have an invite code…** → enter the code, your name, a **real email** and a password, tick both boxes → **Next**.
3. Enter the emailed code. ✅ Expected: "✓ You've joined Flat 3, 22 Sample Street", with pet choices (pets are allowed there).
4. Pick visit times and a pet, tick the privacy notice → **Join as tenant** → **Hi [name]** with the flat's address.

**Security tests (all should be blocked or behave as described):**

| # | Do this | Expected |
|---|---|---|
| S1 | Sign up with an 8-character password | "Use at least 12 characters." |
| S2 | Sign up without ticking the boxes | "Please tick both boxes to continue." (the database also refuses) |
| S3 | Sign in with the wrong password | "That email and password do not match…" and no technical error text |
| S4 | Sign in as `new.tenant@example.com` (Mairead), enter `ZZZZ-ZZZZ` six times | After 5 tries: "Too many attempts. Try again in 15 minutes." |
| S5 | Close Expo Go completely, reopen the app | Still signed in (the session is in the iPhone Keychain) |
| S6 | Turn on Airplane mode, pull down on a list | "Something went wrong" with **Try again**, no crash |
| S7 | iPhone Settings → Accessibility → Motion → **Reduce Motion** ON | Cards appear without sliding; help button doesn't bounce |
| S8 | iPhone Settings → Accessibility → Display & Text Size → **Larger Text** | Text grows and stays readable |
| S9 | Sign-up, sign-in and join screens | **No** help button on them |
| S10 | Open `app/.env.local` in VS Code | Only the URL and a key starting `sb_publishable_` |

## Regression checklist

1. `tests.sql`, `tests-part-0.2.sql` and `tests-part-1.sql` all PASS.
2. Security Advisor: no ERROR items.
3. Demo logins 2–12 above still show the right data and nothing more.

---

## What could go wrong

| Problem | Meaning | What to do |
|---|---|---|
| App shows **"Setup needed"** | `.env.local` is missing or wrong | Redo Step 6, then press **Ctrl + C** and run `npx expo start` again (Expo only reads it at start) |
| "A SECRET Supabase key was put in the app" | You pasted the secret key | Replace it with the **publishable** key |
| No confirmation email | Free-plan email limit, or it's in spam | Wait an hour or check spam. Use the demo accounts meanwhile |
| Email shows a link instead of a code | Step 3b not saved | Redo Step 3b |
| "We could not create your account" | The database refused the sign-up | Make sure Step 2 ran; screenshot it for me |
| Tenant stuck on "Join your home" | The code was wrong, used or expired | Make a new code (tenant join test, step 1) |
| `npx expo start` error about the port | Another Expo is running | Close other PowerShell windows, try again |
| Phone can't connect | Wi-Fi blocks it | Use `npx expo start --tunnel` |

## Decisions I made in this part (tell me to change any)

1. **Email codes instead of links.** Links don't open reliably in Expo Go, so the emails show a 6-digit code.
2. **Tenant code checked after the email is confirmed.** The design shows "Code accepted" on step 1. Checking it before sign-up would let anyone test codes with no attempt limit, so the tenant sees "You've joined…" straight after confirming instead.
3. **"I am 18 or over" tick box instead of date of birth,** and **no mobile number** at tenant join. This keeps to the minimum data needed (UK GDPR). Easy to add back if you want them.
4. **Worker** is an option on the "Who are you?" screen, marked "invite needed".
5. Roles without an Account tab (landlord, tenant, tradesperson, worker) reach **Account** from the person icon at the top right.
6. Buttons for later parts are shown greyed out with the part number, e.g. "Add property (coming in Part 3)".

---

## Next: Part 2 – the help assistant

Full chat screen with a **swappable scripted responder**. Emergency rules run first; it never gives gas or mains-electrics DIY advice and never claims to be a person. I'll describe it and wait for your "go".
