# Beyond DIY Staff dashboard (Part 12c/12d)

A separate website for the Beyond DIY team. It is not part of the phone app and has its own Netlify site.

- **Who can sign in:** accounts on the staff list only (`staff_members`). Everyone else sees "Not a staff account".
- **Two-factor:** always required here (authenticator app), even before `staff_mfa_required` is switched on in the database.
- **Idle sign-out:** after 30 minutes without activity. Closing the tab also signs you out (the session is kept in this tab only).
- **Roles:**
  - Support: read-only everywhere, and can't open ID or right-to-work documents.
  - Admin: concerns, suspensions, verification, reviews, look-up.
  - Super admin: everything above, plus Plans, Offers, Settings, Staff and the Audit log.
- **Security:** the database checks the role (and two-factor once switched on) on every call. Hiding menu items is only for convenience. Opening private files or personal details asks for a reason, and the reason is logged. Pages can't be framed, aren't cached, and are blocked from search engines.

## Set up

1. Copy `.env.example` to `.env` and fill in the **project URL** and the **publishable** key (Supabase → Project Settings → API Keys). Never the secret or service_role key: the dashboard refuses to start with one.
2. `npm install`
3. `npm run build` → the site is in `dist/`.
4. Netlify → Add new site → Deploy manually → drag `dist`. This must be a **new site**, separate from the app's site.
5. Supabase → Authentication → Sign In / Providers → **Multi-Factor (TOTP)** must be enabled (it is by default).
6. Once you have signed in to the dashboard with two-factor, switch on the database requirement in the SQL Editor:
   `update public.app_settings set int_value = 1 where key = 'staff_mfa_required';`

## Develop

`npm run dev` opens it at http://localhost:5173.
