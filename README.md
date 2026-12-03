# CampusFix (flat version: all files at the top level)

Every file sits in one folder, so it works even when GitHub's web upload drops folders.

- Report page: `/` (index.html)
- Staff portals: `/admin.html`. Super Admin: **admin / admin123**
- Database setup: run `schema.sql` in Supabase → SQL Editor, then turn off "Confirm email"
  (Authentication → Sign In / Providers → Email).
- Connect Supabase: edit `config.js` and replace `YOUR_SUPABASE_URL` and
  `YOUR_SUPABASE_ANON_KEY` with your project's values. Until then the app runs in demo mode.

## Product-ready features (v7)

| Feature | Where |
|---|---|
| Product / sales page | `/product` (product.html) — features, pricing, FAQ, inquiry form |
| Staff approval | New staff accounts are **Waiting approval** until the Super Admin approves them (Super Admin → Staff accounts). Accounts can be disabled/enabled. |
| School settings | Super Admin → School settings: school name, overdue limit (1–7 days), require approval on/off |
| Announcements | Super Admin → School settings → Announcement (shown on the report page) |
| Notification bell | Staff dashboard top bar: new requests since last read, optional desktop/phone notifications |
| Privacy consent | Report form requires agreeing to the Data Privacy Act (RA 10173) notice |
| Data backup | Super Admin → School settings → Data backup (CSV of requests, inventory, stock movements) |

**Supabase:** re-run `schema.sql` in the SQL Editor (it is safe to run again). Section 12 adds `app_settings`, `profiles.status` and the approval rules. Existing accounts stay active.

**Inquiry e-mail:** put your team's e-mail in `config.js → SALES_EMAIL` so the product page form opens a pre-filled e-mail to you.

**Demo accounts (demo mode only):** `admin / admin123` (Super Admin), `technical`, `maintenance`, `utility` with password `staff123`. `kevin.tech` is a sample account waiting for approval.
