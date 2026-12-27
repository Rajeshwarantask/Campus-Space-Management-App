# Northstar resource rollout

Apply `supabase/migrations/20261229000100_resource_intelligence.sql` to a development copy of the existing Supabase project before enabling database-backed features. Until the room assignment column is present, the frontend uses the previous availability API and hides migration-dependent tools. This migration assumes the previous migrations through timetable normalisation and the original booking schema. Compare the deployed RPC definitions with the checked-in versions before replacing them. Keep a backup. The local fixtures do not recreate the full Supabase project.

## Configure campus records

1. Confirm the booking policy timezone, operating days, hours, duration and horizon. Check academic terms, period times and imported assignments. Mark institutional coverage complete or published only after verifying the source timetable. The new booking and approval checks require complete institutional coverage for every term covering that date. Outside term dates or with incomplete coverage, a gap cannot confirm a vacancy.
2. In Manage → Resources, classify rooms and assign each department-owned space. Leave shared rooms unassigned. The weekly HOD report counts assigned inventory. Its events list instead follows the booking creator's faculty department, including bookings in shared spaces.
3. Confirm department HOD assignments, faculty directory links and student enrolments. Search reports scheduled teaching and the next verified free period on the selected day, within the selected term. A free period does not establish physical location. A room reservation does not establish who attends a meeting.
4. Verify the client uses the project's public URL and publishable or anon key. For PWA installation serve the app at the HTTPS site root. Private records and availability always require a connection. Reminders are in-app and use device-local due times. Profile edits affect private details only.

## Concurrent booking protection

Apply `20270102000100_guard_booking_overlap.sql` in staging after the earlier migrations. Verify that `bookings_no_overlap` excludes overlapping intervals for the same room when status is confirmed or checked_in. The migration preserves an existing exclusion constraint of that name. Adding a missing constraint requires an exclusive table lock and fails if active bookings already overlap. Review conflicts before rollout.

Run `npm ci --prefix supabase/tests`, then `npm run test:concurrency --prefix supabase/tests` as a non-root user with PostgreSQL and btree_gist installed. Set `PG_BIN` to the directory containing initdb and pg_ctl if needed. The test starts a temporary local cluster with simulated identities and checks lock waits across independent connections.

## Verification

- Run `npm test --prefix supabase/tests` for local SQL fixtures and `CI=true npm test --prefix frontend -- --watchAll=false --runInBand` for React and domain tests.
- On a development project with test identities, run the existing institutional authorization suite. Verify owner-only notes across two accounts, student denial of booking and administration, and a second department's exclusion from HOD reports.
- Check two concurrent attempts at the same room and interval. Expect one confirmation and one room_conflict. Check a pending event, a conflicting approval, a cancellation and a closure. Verify the UI shows only confirmed results.
- Install on a target device, reload offline and confirm the offline message appears. Reconnect and verify a fresh online schedule.
