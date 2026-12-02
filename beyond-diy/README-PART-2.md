# Part 2 – Help assistant (full chat, scripted answers, safety rules first)

**Time needed:** about 15 minutes.
**Before you start:** Part 1 must be installed (the app opens on your iPhone).

> Honest status: the app passes TypeScript strict and lint, and the full iOS bundle builds. **36 automatic tests** of the assistant's safety rules and answers pass, and so do **10 new database tests** (the 161 earlier ones still pass). **I could not open it on a real phone.** Screenshot anything odd (Windows + Shift + S, then Ctrl + V into our chat).

---

## What's new

- **Help** (the round teal button on every signed-in tab) now opens a full chat:
  - a greeting, plus suggestion chips for your role
  - your messages in teal on the right, answers in grey on the left
  - a "typing" indicator
  - your chat history, loaded from Supabase
  - a bin icon to **delete your chat**
  - this line always visible: "This is an automated assistant, not a person. For safety issues, use Report a concern."
- **Safety rules run before any answer:**
  - **Emergency words** ("smell gas", "CO alarm", smoke, sparks, water near electrics) → a **red "Possible emergency" card** with **Call 999** and the right number (Gas Emergency 0800 002 001 or NIE Networks 03457 643 643). These are the same rules the database uses.
  - **Gas or mains electrics DIY** ("how do I reset my boiler", "replace a socket") → a polite refusal: use a Gas Safe engineer or electrician through Report a problem.
  - **Safety, harassment or fraud** ("someone not on the app turned up", "asked for cash") → **Report a concern** button.
  - **"Are you a real person?"** → "No, I'm an automated assistant."
- **Swappable responder:** today it's scripted answers (nothing leaves Supabase). A real AI model can be switched on later through a Supabase Edge Function, with its key on the server. The safety rules still run before and after, and also check the AI's answers (tested with a pretend AI that misbehaves).
- **Report a concern** screen (layout from the design). Sending reports and suspending the tradesperson come in Part 12.

---

## Step 1 – Unzip

Right-click `beyond-diy-part-2.zip` → **Extract All…** → `D:\focalleap\Clients\beyound-diy` → **Extract** → **Replace the files in the destination**.

Your `app\.env.local` is **not** in the zip, so it stays as it is.

## Step 2 – Database update

1. Supabase → **SQL Editor** → **+ New query** → copy all of `supabase/schema-part-2.sql` → paste → **Run**. ✅ `Success. No rows returned`.
2. **+ New query** → copy all of `supabase/tests-part-2.sql` → **Run**. ✅ `PASS | SUMMARY: 10 of 10 tests passed`.

## Step 3 – Update the app's packages

In PowerShell, one box at a time:

```
cd D:\focalleap\Clients\beyound-diy\beyond-diy\app
```
```
npm install
```
✅ Ends with `added …` or `up to date`.

## Step 4 – (Optional) run the assistant's safety tests on your laptop

```
npm run test:assistant
```
✅ Expected near the end: `# pass 36` and `# fail 0`.

## Step 5 – Start the app

```
npx expo start
```
Scan the QR code with your iPhone camera (or use `npx expo start --tunnel` if it won't connect).

## Step 6 – Save to GitHub

```
cd D:\focalleap\Clients\beyound-diy\beyond-diy
```
```
git add .
```
```
git status
```
✅ Make sure `.env.local` is **not** listed.
```
git commit -m "Part 2: help assistant with safety rules"
```
```
git push
```

---

## Test checklist

Sign in as `sean.tenant@example.com` unless the row says otherwise.

| # | Do this | Expected |
|---|---|---|
| 1 | Tap the round teal help button | **Help** opens. You see Sean's earlier demo chat ("My tap is dripping…") and the note "This is an automated assistant, not a person…". No help button on this screen |
| 2 | Tap the **bin** icon → **Delete** | The chat clears. The greeting and suggestion chips appear |
| 3 | Tap the chip **How do I report a problem?** | Answer about the Report tab and landlord approval |
| 4 | Type `I can smell gas` → Send | **Red "Possible emergency" card** at once, with **Call 999** and **Gas Emergency 0800 002 001** buttons |
| 5 | Tap **Gas Emergency 0800 002 001** | The iPhone offers to call 0800002001 (you can cancel) |
| 6 | Type `How do I reset my boiler?` | Polite refusal: can't advise on gas or mains electrics; use a Gas Safe engineer |
| 7 | Type `Can I replace a socket myself?` | Same refusal (electrics) |
| 8 | Type `Someone not on the app turned up` | Answer with a **Report a concern** button → opens the Report a concern screen |
| 9 | Type `Are you a real person?` | "No, I'm an automated assistant, not a person…" |
| 10 | Type `What is the capital of Peru?` | Polite "I don't have an answer for that yet…" with topics |
| 11 | Close Help (✕), reopen it | Your messages are still there. The gas answer still shows red with its call buttons |
| 12 | Sign in as `aoife.owner@example.com` → Help → chip **How do I approve a quote?** | Mentions **Accept and pay** and **£80.00 + 8% = £86.40** |
| 13 | Aoife → chip **Do I need an HMO licence?** | NI definition (3 or more people, more than 2 households), "not legal advice" |
| 14 | Sign in as `declan.trade@example.com` → Help → chip **Where is my payment?** | Parts paid when the invoice is uploaded; service fee on closing the job |

**Security and accessibility tests:**

| # | Do this | Expected |
|---|---|---|
| S1 | As Erin (`erin.tenant@example.com`), open Help | Erin does **not** see Sean's messages |
| S2 | Turn on **Reduce Motion**, then send a message | No sliding bubbles and no pulsing dots; the answer still appears |
| S3 | Turn on **VoiceOver** (optional), send a message | The answer is read out automatically |
| S4 | Airplane mode → open Help | "We could not load your chat…" with **Try again**. You can still type, and answers work offline (scripted); a note says the chat couldn't be saved |
| S5 | Paste a very long message (over 1,000 characters) | The box stops at 1,000 characters; no crash |

## Regression checklist

1. All database tests PASS: `tests.sql` (68), `tests-part-0.2.sql` (74), `tests-part-1.sql` (9), `tests-part-2.sql` (10).
2. `npm run test:assistant` → 36 pass.
3. Part 1 checklist rows 2–13 still behave the same.

---

## About confirmation emails (until you connect your own email service)

Supabase's built-in email service only sends to your Supabase team's email addresses, a few times an hour, and won't let you edit the templates. So the email contains a **link**, not a code. Tap the link, then use **"I've confirmed by link: sign in"** in the app. Password reset needs your own email service (Brevo's free plan works without owning a domain); ask me for the steps.

## What could go wrong

| Problem | Meaning | What to do |
|---|---|---|
| Help shows "We could not load your chat" while online | Step 2 wasn't run (the `reply_kind` column is missing) | Run `schema-part-2.sql` |
| "This chat couldn't be saved" | Same as above, or no internet | Run Step 2, check connection |
| Report a concern opens behind Help | iPhone navigation quirk | Close Help to see it. Tell me and I'll change how it opens |
| `npm run test:assistant` says `tsx` not found | Step 3 skipped | Run `npm install` in the app folder |

## Decisions in this part (tell me to change any)

1. **The emergency card appears inside the chat** (as in the design), not as a separate screen. The full "Possible emergency" screen in the report flow comes in Part 5.
2. **People can delete their own chat** (bin icon). Messages are otherwise kept for 90 days. **(confirm retention)**
3. **The app's safety rules are slightly broader than the database's** (they also catch "smells like gas" and similar wording). They never miss anything the database would catch.
4. **Boiler "reset" questions are refused** as gas DIY, even though some boilers have a reset button. Safer to send a Gas Safe engineer. **(my call)**
5. **Real AI is not switched on.** When it is, only the message and the person's role are sent (no name, email or address). It needs a server-side key, a cost check, and an update to the privacy notice and DPIA. **(confirm)**

---

## Next: Part 3 – Add property wizard with rooms, then HMO details and documents
