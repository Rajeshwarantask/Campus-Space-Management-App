# Northstar product requirements and audit baseline

## Purpose and evidence

Northstar is a centralized campus resource intelligence and operations platform. It combines the institutional timetable with resource inventory, operational restrictions and reservations to help people discover, understand, plan and manage campus resources. This document is the product baseline for subsequent work; the historical implementation is evidence, not the specification.

Audit scope: the React entry point, active navigation and views, Supabase services and auth, domain helpers, checked-in migrations, tests, legacy React components and Express/Mongo backend, and deployment manifests. Findings below distinguish **repository evidence** from **live database verification**. On this audit, the connected Supabase project reported healthy, but table, SQL and migration-history inspection failed with database password authentication errors. Therefore deployed schema, function bodies, grants, policies, data completeness and migration status are **unverified**. Historical README/PROJECT_CONTEXT descriptions may describe an earlier state and are not proof of current deployment.

## Product operations

### Book

- Provide distinct classroom and laboratory booking experiences using a consistent underlying resource model. Discover eligible resources and submit reservations through the authoritative database boundary.
- Offer a moving campus-local booking window: today, tomorrow and the following available booking days advance as the calendar changes. The precise number of following days, operating-day/holiday rules, submission hours, eligibility and behavior on a date rollover are **open decisions**; do not infer them from old priority modes or a hard-coded horizon.
- Maintain ordinary reservation lifecycle, permissions, concurrency-safe conflict checking and appropriate cancellation/check-in. Search is informational; only a successful server-side reservation commits a room.
- Do not add priority or exceptional booking categories unless their business need is explicitly established. Existing priority/approval features remain untouched for this audit, pending a safe product and data migration decision.

### Search

**Specific resource lookup**
- Allow a known block/building, floor and room to be selected or identified. Show identity, location, category, capacity and relevant equipment when recorded.
- Show current or selected-time academic occupancy and, where applicable and authorized, subject, faculty, section and interval; also show operational status, relevant reservation information and their sources. Clearly distinguish free, occupied, unknown and operationally unavailable. Protect sensitive reservation and schedule details according to server-side permissions.
- Unknown, incomplete, failed, inaccessible or out-of-scope timetable data must never be represented as free.

**Open discovery**
- Find rooms and laboratories by date, period or duration, location, capacity, equipment and category; show actual eligible and ineligible results with reasons and meaningful details, not a static room list.
- Support discovery of available faculty and sections for selected periods and dates, using the same timetable and appropriate scope completeness; distinguish scheduled availability from physical presence.
- Surface timetable assignments and relevant reservations or closures where authorized. A result must explain uncertainty, missing data, conflicts and the evidence/time interval used. Search should not require prior knowledge of a specific room or person.

### Plan

The Plan workspace evaluates a single campus-local date and a canonical period range or custom interval, a classroom or laboratory category, room count, per-room capacity, equipment, preferred building and optional faculty and section constraints. It combines the shared timetable and completeness scopes, room inventory and operational state, visible closures and reservations, and the existing reservation search. It shows independent evidence and uncertainty, counts distinct suitable rooms, and checks a bounded set of actual same-duration academic periods and other buildings for alternatives. A plan is advisory and non-persistent: it does not hold or allocate rooms. A selected room and exact interval are passed to the existing booking workspace; only `reserve_booking` can confirm a reservation. No lifecycle or approval state is introduced.

Open decisions: persistent plans and lifecycle, multiple resource categories in one request, date ranges, more than one faculty or section, booking multiple rooms atomically, equipment combinations, holiday and exception calendars, visibility/completeness of closure and reservation data, and the booking policy horizon. Alternative period suggestions are limited to single configured periods with the same duration; they are not an optimizer. Live schema, RPC semantics, RLS and authenticated end-to-end behavior remain unverified until database access is restored.

### Monitor

- **Academic occupancy** means an active recurring timetable assignment overlapping the selected campus-local date and period; it is scheduled activity, not attendance or physical presence. Monitor counts visible assignment rows tied to filtered rooms and distinct recorded room, faculty and section IDs. It uses the shared availability engine for per-room academic status; a missing assignment is free only with a complete/published institutional scope. Historical dates show the current recurring schedule, not a stored historical snapshot. Holidays and exceptions are not established.
- **Reservation activity** counts visible booking records overlapping the same selected interval by their actual recorded status. Active means `confirmed` or `checked_in`; current and upcoming are relative to the present instant, and cancelled records are not active. These figures are restricted by the caller's RLS visibility and are not physical occupancy, campus-wide totals, or utilization. Check-in alone does not verify presence.
- **Operational status** uses room `is_active`, recorded operational status and visible overlapping closure rows, independently of academic and reservation activity. Inactive or restricted rooms remain in inventory. Visible closure counts are not proof of full closure coverage.
- **Data reliability** exposes timetable institutional and section completeness, unknown room academic status, unavailable sources and loading states. Missing, inaccessible, stale or failed data is not interpreted as a zero or free result. Inventory and table-query pagination is implemented with stable ordered pages; counts still describe only successfully returned records visible under caller RLS. Reservation-search RPC result coverage and consistent snapshots across changing rows remain unverified.
- **Physical occupancy** is unsupported: no authoritative sensor or verified attendance feed has been established. Do not manufacture present/free states from timetable, bookings or check-ins.
- Supported metrics are the counts described above, category and operational distributions, and visible closure counts scoped to selected rooms and time. The default full-day selection is the half-open campus-local interval [00:00:00, 24:00:00); period and custom selections use exact boundaries. No utilization ratio, historical occupancy, campus-wide reservation trends, holiday-aware schedule or verified closure completeness is claimed. Such metrics require verified source coverage, historical events or snapshots and a documented numerator, denominator and authorization policy. Monitor supports custom interval and reservation-status filters. Campus-wide authorization/coverage, historical schedules, exceptions, verified operational coverage, and resource/person cross-navigation across all filters remain unresolved.

## Shared data and correctness principles

1. One institutional timetable is the shared academic source for all views. Do not introduce competing per-screen or per-resource timetable datasets.
2. Room inventory supplies identity, building/floor, category, capacity, equipment and operational state. Reservations supply committed room intervals and lifecycle; closures/restrictions supply temporary unavailability. Academic years, terms, periods, sections, subjects and faculty describe timetable context. Other data sources and ownership are open decisions.
3. **Academic availability** concerns teaching assignments within an applicable, sufficiently complete timetable scope. **Operational availability** concerns resource status and closures. **Reservation availability** concerns existing reservations, restrictions and booking policy. These are separate signals; an overall bookable state needs all required signals and server approval.
4. Absence of a timetable row, a failed query, a missing term, incomplete scope or missing permissions is not proof of availability. Explicitly propagate unknown and data-quality information.
5. Define calendar applicability, holiday/exception handling, term and timezone semantics centrally; use consistent half-open intervals for conflict checks. Ensure a selected date is in the applicable term. Resolve timestamps in the campus policy timezone, not the browser timezone.
6. Database-side authorization, interval validation and concurrency-safe conflict prevention are authoritative. Client validation can improve feedback but must not be a second inconsistent source of policy. Preserve intended authorization and RLS across all entry points, including approval and retry paths.
7. Searches and monitoring must respect privacy and role permissions without interpreting inaccessible data as absent. Avoid exposing another user's confirmation code or personal reservation details.
8. Use one shared resource model for classrooms and laboratories where appropriate; do not create parallel implementations without a verified reason.

## Users and responsibilities

The current UI authenticates users with Supabase Auth and reads `current_role`; it uses a default `user` role, checks `admin` for management screens, checks `event_organizer` for the existing priority flow, and checks `blocked` in booking UI. These are observed implementation values, not a new role specification; actual live role constraints and permissions could not be verified. Authenticated users can access the current discovery and reservation interfaces subject to database policy. Admin-facing UI manages academic records, room categories/inventory, closures, roles and requests. Whether ordinary confirmation-code check-in, event-organizer permissions, blocked accounts, priority allocations and exceptional approvals remain product requirements is an **open decision**. Do not infer separate student or faculty login roles solely from their schedules.

## Existing architecture and database responsibilities

- `frontend/src/index.js` mounts a Create React App SPA, `frontend/src/App.js`. Navigation is component state, not separate route-backed applications. `frontend/src/hooks/useAuth.js`, `frontend/src/lib/supabase.js`, and `frontend/src/config/env.js` provide Supabase authentication/configuration.
- `App.js` orchestrates rooms, bookings, timetable selection, policy, closures, allocations and admin views; it calls `search_room_availability`, `reserve_booking`, `cancel_booking`, `check_in_booking`, `current_role` and `approve_booking_request`, plus table APIs. `frontend/src/services/academicService.js` loads academic references and term/day timetable rows. `campusService.js` wraps some booking calls but is not used by the active `App.js` entry; consolidate deliberately.
- `frontend/src/components/CampusAvailability.js`, `AcademicManagement.js`, `TimetableImport.js`, and `frontend/src/domain/{academic,academicImport,roomAvailability,timetable}.js` provide real-data discovery, management, import and domain foundations. Academic views are conditional on schema availability. The SPA falls back to a reduced room query if the category schema is absent.
- Checked-in `supabase/migrations/20261123000100_booking_access_hardening.sql` defines owner/admin booking reads, a server-side owner cancellation function and an admin approval function, and changes booking/search/check-in functions to security definer. The next two November migrations revoke direct booking insert/update grants and restrict approval execution; `20261124000100_booking_authorization_reassertion.sql` repeats insertion hardening. Their prerequisites and applied status are unverified.
- `20261124000200_academic_timetable_data_model.sql` adds academic years/terms, sections, subjects, faculty profiles, canonical periods, completeness scopes and room category; extends the existing `timetable_entries`, adds academic reference constraints, timetable room/faculty/section overlap exclusions and RLS policies. Some legacy-reference constraints are `NOT VALID`; existing rows need validation/backfill before assuming complete coverage. `20261124000300_atomic_timetable_import.sql` adds an admin-checked batch import. `20261124000400_timetable_availability_read_access.sql` grants authenticated timetable reads and exposes a faculty directory view. Do not assume any migration is deployed without checking migration history.
- Existing base definitions of `rooms`, `bookings`, `timetable_entries`, booking policies and several RPCs are referenced but not fully created in the checked-in migrations. Verify the live definitions, privileges, RLS, indexes, exclusion constraints and function bodies before changing or relying on them. In particular, the checked-in approval function checks weekly `timetable_entries` by room/day/time without filtering term or active status; evaluate term applicability, overnight intervals and concurrency across all privileged booking paths before changing behavior.
- `backend/server.js`, `backend/routes/`, and `backend/models/` form an older Express/Mongo API. Legacy UI under `frontend/src/components/classsection/`, `TimetableEditor.jsx`, `timetableUtils.js`, `ClassroomContext.js`, and `WebSocketClient.js` targets that API; these are not imported by the active SPA entry. Preserve until external deployment and usage are checked; do not create a second timetable source.
- `vercel.json` builds and serves the React SPA; root `package.json` delegates to `frontend/`, which has its own npm lockfile. Supabase Auth/Postgres and frontend environment configuration are deployment dependencies. The optional legacy backend needs its own Mongo deployment and is not the current SPA data path.

## Availability implementation update

The frontend availability domain returns separate academic, reservation-search and operational evidence, with an overall `free`, `occupied`, `unknown` or `operationally_unavailable` result. Room and faculty vacancy require institutional completeness; sections require their own scope. Reservation search is not proof of physical occupancy or final authorization, and an unavailable RPC result without a verified cause remains unknown. Booking submission remains database-authoritative. Active Search, Plan, Booking and Monitor interfaces consume the shared availability domain and canonical interval helpers. Table reads for inventory, academic references, timetable rows, reservations, closures, requests and allocations now use stable 500-row pagination; a failed page is surfaced as unavailable rather than exposing a partial result as complete. The RPC result page behavior, live schema, function semantics, RLS, closure coverage and calendar exceptions remain unverified because database inspection timed out. Frontend consistency does not establish full campus authorization or source coverage.

## Controlled feature audit

The classifications below are recommendations for subsequent prompts, not claims that upgrades, consolidations or removals have already been performed.

### KEEP AND IMPROVE

| Feature / evidence | Reason and dependencies |
| --- | --- |
| Supabase Auth and session handling: `hooks/useAuth.js`, `lib/supabase.js`, `App.js` | Useful existing identity foundation; verify live Auth configuration and authorization policies. |
| Reservation lifecycle: `App.js` `createBooking`, `Bookings`, `cancelBooking`, `checkIn`; `campusService.js`; booking RPCs and `bookings` | Preserve ordinary reservation, cancellation and non-QR check-in where required. Verify live owner checks, interval rules, exclusion constraint and protected read behavior. |
| Academic management and atomic import: `AcademicManagement.js`, `TimetableImport.js`, `domain/academicImport.js`, academic migrations | Useful shared timetable administration and conflict constraints; depends on actual migration status, permissions and real academic data. |
| Room inventory and closures: `RoomManagement`, `AdminConsole`, `rooms`, `room_closures` | Common resource and operational data foundation. Verify server-side privileges and category completeness. |

### UPGRADE

| Feature / evidence | Gap / dependency |
| --- | --- |
| Classroom/lab/faculty/section discovery: `CampusAvailability.js`, `roomAvailability.js`, `timetable.js`, `academicService.js` | Useful term/day/period filters and separated status signals, but faculty/section views require a selected person/section instead of broad discovery, and coverage relies on correct completeness and live RPC results. Add reliable open discovery and richer evidence without inventing data. |
| Known-room lookup: `App.js` `Rooms`, `RoomCard` | Filters exist, but status is derived from loaded bookings and fixed periods rather than the complete institutional schedule and operational restrictions. Add accurate time-specific details and unknown state. |
| Booking: `App.js` `BookingWorkspace`, `BookingModal`, `getBookingWindowStatus` and reservation RPCs | Active workspace uses seven hard-coded periods and normal/priority windows rather than the requested rolling category experiences and canonical periods. Date rollover, policy and server-side validation need coordinated redesign; do not simply modify the client. |
| Timetable: `AcademicTimetableView`, `academicService.js`, `timetable_entries` | A term/day query and configured periods exist; verify applicable date, complete schedules, publication, changes/exceptions and reservation conflicts across views. |
| Overview/analytics: `App.js` `Overview`, `Analytics` | Booking-based counts and display labels cannot represent full academic occupancy; analytics bar widths are presentation formulas, not measured utilization. RLS may limit visible bookings. Replace with explicitly scoped data-derived metrics in a later prompt. |
| Authorization and privacy: booking/auth/admin functions and RLS | Checked-in hardening is promising, but live state and all protected paths cannot be verified. Examine role assignment, check-in, cross-user disclosure, concurrent approval/reservation, and policy consistency before changes. |

### CONSOLIDATE

| Overlap | Target / dependencies |
| --- | --- |
| `App.js` `Rooms`, `BookingWorkspace`, unused `BookingPage`/`PeriodBookingPage`, `CampusAvailability.js` | A shared search/availability layer and consistent resource details; eliminate unsafe booking-only free indicators only after replacement behavior is covered. |
| `campusLocalToUtc` in `App.js` and `domain/roomAvailability.js`; overlap/period helpers in `domain/timetable.js` and `roomAvailability.js` | One validated timezone, interval, academic calendar and canonical-period implementation; database remains authoritative for booking. |
| Inline Supabase calls in `App.js` versus `services/campusService.js` and `academicService.js` | Explicit shared data adapters and consistent loading/errors, preserving RLS and RPC contracts. |
| Legacy React/Mongo timetable and current Supabase timetable | Retire the disconnected legacy path only after deployment/data dependencies are checked. Keep the Supabase institutional timetable as the common academic source. |

### REMOVE / EXCLUDE

- **QR-based booking and check-in are excluded.** Case-insensitive source search of `frontend/` and `supabase/migrations/` found no QR generator, scanner, camera workflow, QR-specific component, migration or dependency. Historical mentions in `README.md` and `PROJECT_CONTEXT.md` are documentation, not an active QR workflow. `check_in_booking(text)` and confirmation-code check-in are not QR-specific and were not removed. Live database QR objects remain unverified due to the database inspection failure.
- Removed the unreferenced in-file `Overview`, `Analytics`, and superseded `BookingPage` functions from `frontend/src/App.js`; active navigation already routes Overview and Analytics to Monitor and booking to `ResourceBookingWorkspace`. `ScheduleRow` remains because a retained legacy timetable view still calls it. The duplicate `PeriodBookingPage`, legacy `LegacyBookingWorkspace`, old Timetable/Rooms views, Dashboard/classsection components, and Express/Mongo backend were retained because deleting broader disconnected paths requires an explicit retirement/data-dependency decision. No database object or dependency was removed.

### NOT YET IMPLEMENTED / NOT VERIFIED

- The active Search workspace supports room/lab discovery and known-room filters, plus faculty/section period views; broader open faculty/section discovery, authorization scope, and fully consistent detailed evidence remain unverified.
- Booking and planning use canonical period/custom intervals and campus-local conversion. The booking window remains deliberately conservative and its deployed policy, calendar/holiday rules, and distinct authorization behavior are unverified.
- The shared frontend availability layer combines timetable completeness, term/date applicability, operational restrictions, reservations and uncertainty across active Search, Plan and Booking flows; Monitor uses the same domain for academic resource status and separate scoped metrics.
- Live planning/closure/reservation coverage and campus authorization are unverified. Monitor has no historical snapshot or defensible utilization denominator and does not claim either.
- A verified deployed schema, end-to-end authorization/conflict tests, migration reconciliation/backfill and a full calendar for exceptions or holidays. Their final data model and product scope remain open.

## Highest-priority gaps and open decisions

1. Restore read-only inspection of the connected database; compare live objects, grants/RLS, function bodies and migration history to checked-in SQL. Establish a safe staging/testing process; **do not apply pending migrations to production as part of this audit**.
2. Establish an authoritative academic calendar, applicable timetable/completeness semantics and a shared availability contract, including how closures, reservations and inaccessible data affect results. Audit every booking and approval path against that contract.
3. Align the booking-window policy with the product: define the number of future operating days, holidays, opening hours, rollover, timezones, role eligibility and existing reservation handling. Preserve server-side enforcement and transactional conflict protection.
4. Replace misleading booking-only free/occupancy and reservation-derived utilization displays with evidence-backed, scoped results; define permissions for subject/faculty/section and reservation details.
5. Decide the future of priority allocations, special requests, ordinary check-in, legacy Mongo routes and existing historical data; do not drop or migrate them until impacts are understood.
6. Decide how institutional timetable publication, amendments, holidays and substitutions are managed, what constitutes completeness for each scope, and how existing unlinked timetable rows are backfilled and validated.

## Constraints for subsequent work

Evolve the existing React/Supabase app rather than replace it without evidence. Preserve useful behavior, existing users and reservations, and ordinary authorization and conflict safeguards. Avoid duplicate timetable tables, speculative planning functionality, fabricated analytics, production migrations, destructive data operations and client-only enforcement. Validate with domain/component tests, build checks, browser flows and authorized/unauthorized database integration tests when a suitable non-production environment and credentials are available.
