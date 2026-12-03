// =====================================================================
//  CampusFix configuration
//  Paste your Supabase project URL and anon (public) key below, OR set the
//  SUPABASE_URL / SUPABASE_ANON_KEY environment variables on Vercel —
//  the build step (scripts/build-config.mjs) rewrites this file for you.
//
//  While these still contain "YOUR_", the app runs in DEMO MODE:
//  everything is stored in this browser only (great for testing the UI).
// =====================================================================
export const CONFIG = {
  SUPABASE_URL: "https://uugqbubvlirzxviksbdw.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_dIrarJCjlwCySbmOEwQEyg_kV1tuGdv",
  // usernames are turned into "<username>@<AUTH_EMAIL_DOMAIN>" for Supabase Auth.
  // Must match public.super_admin_email() in supabase/schema.sql
  AUTH_EMAIL_DOMAIN: "campus-cmms.app",
  // E-mail that receives inquiries from the product page (/product).
  SALES_EMAIL: "", // e.g. "yourteam@gmail.com"
  SCHOOL_NAME: "ACLC College of Mandaue",
  // Address printed inside item QR codes. Leave "" to use the current website address.
  // Set it to your Vercel URL (e.g. "https://campusfix.vercel.app") so QR codes printed
  // from the installed mobile app still open the website when scanned by any phone camera.
  PUBLIC_SITE_URL: "https://campusfix-aclc.vercel.app",
};
