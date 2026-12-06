# Beyond DIY

Mobile app for Belfast, Northern Ireland, connecting landlords, HMO operators and homeowners with verified tradespeople.

| Folder | What it is |
|---|---|
| `supabase/` | Database: schema, demo data and security tests, one set per part |
| `app/` | The Expo (React Native, TypeScript) app. All unit tests: `npm test` |
| `DECISIONS.md` | Every product, legal and security decision, with "(confirm)" items |
| `CHANGELOG.md` | What changed in each part |
| `README-PART-*.md` | Step-by-step install and test guide for each part |

**Never commit** `.env`, `.env.local` or any Supabase secret key. Only the publishable key belongs in the app.

**Database install order (fresh project):**
`schema.sql` → `seed.sql` (set the demo password first) → `schema-part-0.2.sql` → `seed-part-0.2.sql` → `schema-part-1.sql` → `schema-part-2.sql` → `schema-part-3.sql` → `schema-part-4.sql` → `schema-part-5.sql` → `schema-part-6.sql` → `schema-part-7.sql` → `schema-part-8.sql` → `schema-part-8.1.sql` → `schema-part-9.sql` → `schema-part-10.sql` → `schema-part-11a.sql` (on its own) → `schema-part-11.sql` → `schema-part-12.sql` → `schema-part-12e.sql`,
then run `tests.sql`, `tests-part-0.2.sql`, `tests-part-1.sql`, `tests-part-2.sql`, `tests-part-3.sql`, `tests-part-4.sql`, `tests-part-5.sql`, `tests-part-6.sql`, `tests-part-7.sql`, `tests-part-8.sql`, `tests-part-8.1.sql`, `tests-part-9.sql`, `tests-part-10.sql`, `tests-part-11.sql`, `tests-part-12.sql` and `tests-part-12e.sql`. Then deploy the `video-room` Edge Function (`supabase/functions/video-room/index.ts`) with the secrets `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`. Every row should say PASS.

**Real AI help chat (Part 12e):** deploy the `assistant` Edge Function (`supabase/functions/assistant/index.ts` and `prompt.ts`) and add the secret `AI_API_KEY` (from console.groq.com). Optional secrets: `AI_BASE_URL`, `AI_MODEL`, `AI_FALLBACK_MODEL`. Without it, the chat uses the fixed answers.

**Web version (for remote demo users):** in `app/`, run `npm run build:web`, then drag the `app/dist` folder onto https://app.netlify.com/drop. Add the Netlify address to Supabase → Authentication → URL Configuration.

**Super admin account (first one only):** sign up in the app as a Manager with your admin email, confirm it, then in the SQL Editor run
`update public.profiles set account_type = 'admin' where email = 'you@example.com';` and
`insert into public.staff_members (profile_id, role) select id, 'super_admin' from public.profiles where email = 'you@example.com' on conflict (profile_id) do update set role = 'super_admin', removed_at = null;`
Add everyone else from the dashboard's Staff page.

**Staff dashboard (Part 12c/12d):** a separate website in `admin-web/` (see `admin-web/README.md`). Deploy it as its own Netlify site. Staff tools are no longer in the phone app.
