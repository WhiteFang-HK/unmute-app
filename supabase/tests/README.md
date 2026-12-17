# Database checks

Run the migrations in an in-memory Postgres (PGlite) and check the security rules.

```bash
cd supabase/tests
npm init -y >/dev/null && npm install @electric-sql/pglite
M=../migrations
node safety.test.mjs $M/0001_unmute_schema.sql $M/0002_comment_privacy.sql $M/0003_safety.sql $M/0004_notifications.sql
node notifications.test.mjs $M/0001_unmute_schema.sql $M/0002_comment_privacy.sql $M/0003_safety.sql $M/0004_notifications.sql
node connect-photos.test.mjs $M/0001_unmute_schema.sql $M/0002_comment_privacy.sql $M/0003_safety.sql $M/0004_notifications.sql $M/0005_connect_depth_and_photos.sql
node plot-twist-group-mods.test.mjs $M/0001_unmute_schema.sql $M/0002_comment_privacy.sql $M/0003_safety.sql $M/0004_notifications.sql $M/0005_connect_depth_and_photos.sql $M/0006_plot_twist_and_group_mods.sql
node care.test.mjs $M/0001_unmute_schema.sql $M/0002_comment_privacy.sql $M/0003_safety.sql $M/0004_notifications.sql $M/0005_connect_depth_and_photos.sql $M/0006_plot_twist_and_group_mods.sql $M/0007_full_care.sql $M/0008_care_guide_drafts.sql $M/0009_hardening.sql $M/0010_tidy_empty_chats.sql $M/0011_admin_dashboard.sql $M/0012_bootstrap_admin.sql $M/0013_security.sql
node hardening.test.mjs $M/0001_unmute_schema.sql $M/0002_comment_privacy.sql $M/0003_safety.sql $M/0004_notifications.sql $M/0005_connect_depth_and_photos.sql $M/0006_plot_twist_and_group_mods.sql $M/0007_full_care.sql $M/0008_care_guide_drafts.sql $M/0009_hardening.sql $M/0010_tidy_empty_chats.sql $M/0011_admin_dashboard.sql $M/0012_bootstrap_admin.sql $M/0013_security.sql
node admin-dashboard.test.mjs $M/0001_unmute_schema.sql $M/0002_comment_privacy.sql $M/0003_safety.sql $M/0004_notifications.sql $M/0005_connect_depth_and_photos.sql $M/0006_plot_twist_and_group_mods.sql $M/0007_full_care.sql $M/0008_care_guide_drafts.sql $M/0009_hardening.sql $M/0010_tidy_empty_chats.sql $M/0011_admin_dashboard.sql $M/0012_bootstrap_admin.sql $M/0013_security.sql
node security.test.mjs $M/0001_unmute_schema.sql $M/0002_comment_privacy.sql $M/0003_safety.sql $M/0004_notifications.sql $M/0005_connect_depth_and_photos.sql $M/0006_plot_twist_and_group_mods.sql $M/0007_full_care.sql $M/0008_care_guide_drafts.sql $M/0009_hardening.sql $M/0010_tidy_empty_chats.sql $M/0011_admin_dashboard.sql $M/0012_bootstrap_admin.sql $M/0013_security.sql
```

Each prints `N passed, 0 failed`. Add a test file for every new migration.
- `monitoring.test.mjs` (20): S9 error reports: private, scrubbed (emails, long numbers, ids), 20/hour per person, 30-day retention, staff-only Health data.
- `legal.test.mjs` (0015): Terms and Privacy notice acceptance per version, re-acceptance after a change, own-history only, removed with the account (17 checks).
- `export.test.mjs` (0016): the data download covers every section, keeps other members to display names, leaves out reports about you, unmatched likes and others' group-chat words (19 checks).
- `erasure.test.mjs` (0017): account deletion refused while photo files remain; afterwards no row anywhere points at the member; staff-only list of orphaned photo files (16 checks).
- `retention.test.mjs` (0018): the daily clean-up follows the retention schedule exactly, keeps open items, logs runs; staff-only status and Run now (23 checks).
- `notifications-privacy.test.mjs` (0019): in-app notifications keep no copies of messages, replies or request notes; they go with the sender's account; Privacy notice 1.2 (12 checks).
- `privacy-requests.test.mjs` (0020): requests from the app or by email get a 30-day deadline; staff-only list, counts and answers (audited); member notified and can read the reply; included in the data download; kept 2 years once closed (27 checks).
