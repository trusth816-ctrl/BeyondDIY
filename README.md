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
`schema.sql` → `seed.sql` (set the demo password first) → `schema-part-0.2.sql` → `seed-part-0.2.sql` → `schema-part-1.sql` → `schema-part-2.sql` → `schema-part-3.sql` → `schema-part-4.sql` → `schema-part-5.sql` → `schema-part-6.sql` → `schema-part-7.sql` → `schema-part-8.sql` → `schema-part-8.1.sql` → `schema-part-9.sql` → `schema-part-10.sql`,
then run `tests.sql`, `tests-part-0.2.sql`, `tests-part-1.sql`, `tests-part-2.sql`, `tests-part-3.sql`, `tests-part-4.sql`, `tests-part-5.sql`, `tests-part-6.sql`, `tests-part-7.sql`, `tests-part-8.sql`, `tests-part-8.1.sql`, `tests-part-9.sql` and `tests-part-10.sql`. Then deploy the `video-room` Edge Function (`supabase/functions/video-room/index.ts`) with the secrets `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`. Every row should say PASS.

**Web version (for remote demo users):** in `app/`, run `npm run build:web`, then drag the `app/dist` folder onto https://app.netlify.com/drop. Add the Netlify address to Supabase → Authentication → URL Configuration.
