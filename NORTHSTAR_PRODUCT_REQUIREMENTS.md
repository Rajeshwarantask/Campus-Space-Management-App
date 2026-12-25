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

---

# Product evolution — Stage 1: academic structure and role-based product architecture

This section revises the product architecture above. Northstar is evolving from a collection of campus resource pages into a centralized campus intelligence and academic operations platform. The existing Warm Academic visual identity, shell, workspaces and authorization boundaries are preserved.

## A. Verified repository and database position (2026-12-25)

- `main` is at `873de73` (merge of Phase 3 Stage 3 UX simplification) and contains the Teacher, Student and HOD workspaces, design system and shared availability engine.
- A read-only PostgREST probe of the connected Supabase project on 2026-12-25 returned `PGRST205` for every academic table (`academic_years`, `academic_terms`, `academic_sections`, `academic_subjects`, `faculty_profiles`, `academic_periods`, `timetable_completeness`, `faculty_directory`) and `42703` for `rooms.category` and `timetable_entries.term_id`. The checked-in academic migration (`20261124000200`) is therefore **not deployed**, and academic management remains unavailable in the live app exactly as the source fallbacks describe.
- Legacy `rooms`, `bookings`, `booking_policies`, `booking_requests`, `room_closures`, `priority_allocations`, `user_roles` and `current_role()` are present. Parameterised RPC bodies were not invoked or verified from this environment.
- No migration was applied to the connected project. All new SQL below is additive and was exercised only against local PGlite stub prerequisites.

## B. Institutional academic structure

The target model is:

**Institution → Departments → Academic programmes → Admission cohorts → Years of study → Academic sections → Students.**

Rules:

1. Academic years and terms remain calendar records. They are separate from a student's year of study (progress through a programme).
2. Departments, programmes, admission cohorts, years and sections are configurable records. No count is fixed: a department can run any number of sections per year, and a programme supplies its own duration (for example 2, 3, 4, 5, 6 or more years).
3. Academic sections are **student groups**, never physical classrooms. A section carries its academic programme, admission cohort, year of study, term, section identifier, assigned students (via enrolment), assigned subjects/faculty (via timetable entries) and scheduled rooms (via timetable entries).
4. Faculty can teach multiple sections. Classrooms, laboratories and seminar halls are shared campus resources; a section never owns a room.
5. Existing `academic_sections` rows remain valid with null organisation links until an administrator assigns them. Nothing is inferred from names, codes or free text.

### Data model prepared (additive migrations)

`supabase/migrations/20261225000100_institutional_academic_structure.sql` adds:

| Object | Purpose / integrity |
| --- | --- |
| `institutions` | Root record (code, name, active). |
| `departments` | Belongs to an institution; normalised code/name unique per institution. |
| `academic_programmes` | Belongs to a department; `duration_years >= 1` (configured, not fixed); normalised code/name unique per department. |
| `admission_cohorts` | Belongs to a programme; label unique per programme; optional admission academic year. |
| `academic_sections.department_id / programme_id / cohort_id` | Composite foreign keys enforce programme→department and cohort→programme coherence; check constraint requires a department when a programme is set and a programme when a cohort is set. |
| `academic_sections.year_of_study` | Old `1..10` check replaced with `>= 1`; trigger caps it at the programme's configured duration; shortening a programme below an existing section year raises `programme_duration_excludes_existing_sections`. |
| `academic_subjects.department_id`, `faculty_profiles.department_id` | Optional authoritative department links; the legacy free-text `department` column is retained and never promoted to an access-control field. |
| `faculty_directory` view | Re-created to append `department_id` so HOD membership can be derived from stored data. |
| `department_hod_assignments` | Authoritative HOD → department link (auth user + department), at most one active HOD per department and one active department per HOD. Read own assignment (or admin), admin-managed. |
| `student_profiles`, `section_enrollments` | Optional student identity (auth user, registration number, admission cohort) and per-term section enrolment with one active section per student per term and cohort consistency. Self-read only, admin-managed. |

`supabase/migrations/20261225000200_seminar_hall_resource_category.sql` extends `rooms.category` to `classroom | laboratory | seminar_hall` (or null). No room rows are created and no reservation RPC is changed.

RLS follows the existing model: directory tables (`institutions`, `departments`, `academic_programmes`, `admission_cohorts`) are authenticated-read/admin-managed; `department_hod_assignments`, `student_profiles` and `section_enrollments` are self-read/admin-managed; `anon` has no access.

### Academic implementation status

| Layer | Status |
| --- | --- |
| Source model/domain (`domain/academicStructure.js`, `domain/resourceCategories.js`) | Implemented with tests. |
| Additive migrations | Prepared; **not applied** to the connected database. |
| Local migration tests | Implemented with PGlite (`supabase/tests`, 10 tests) against prerequisite stubs. They validate the new SQL, not earlier migrations or the live project. |
| Academic service loaders (`services/academicService.js`) | Extended to load institutions/departments/programmes/cohorts/HOD assignments with graceful fallback when the columns/tables are absent. When the academic schema itself is missing, behaviour is unchanged (migration-required message). |
| Manage → Academics → Structure | New `AcademicStructurePanel` adds institution/department/programme/cohort records and links sections; it shows a migration-required state until the tables exist. All writes rely on the admin RLS policy. |
| HOD identity wiring | `App.js` passes departments and HOD assignments to the existing fail-closed resolvers and derives section/faculty membership from `department_id`. Without the migration the lists are empty and HOD stays closed. |

## C. Role-specific product architecture

A central capability registry (`frontend/src/domain/roleCapabilities.js`) maps verified identity inputs to a role profile, its capabilities, primary destinations and existing target surfaces. Roles are resolved only from verified inputs already present: `current_role`, verified faculty profile, verified student access, verified HOD assignment. Precedence: Administrator → HOD → Teacher → Student → Campus member. Unverified or blocked accounts fall back to the restricted member profile and never gain Manage or Department.

| Role | Primary navigation (implemented) | Overview landing (implemented now) | Target additions (later stages) |
| --- | --- | --- | --- |
| Student | Overview, Search, Timetable | Student Workspace overview (section classes, next class, timetable evidence). No Book, Plan, Manage or resource-booking permission by default. Search/Timetable open the read-only student areas. | Today's classes with authoritative section, free periods, ongoing/upcoming class, labs, personal reminders. |
| Teacher | Overview, Book, Search, Timetable, Plan | Teacher Workspace overview (teaching schedule, assignments, booking eligibility). Booking remains subject to verified role eligibility and the existing gates. | Lab sessions, free periods, personal reservations, reminders. |
| HOD | Overview, Book (only when booking eligibility holds), Search, Timetable, Plan, Department | HOD Workspace overview; Department opens the department monitor with the existing HOD tabs (Faculty, Sections, Resources, Reservations, Planning, Institution read-only). Read-only institution-wide overview stays inside the HOD workspace. | Department faculty/students/years/sections, seminar halls, reservation activity and academic activity using `department_id` membership. |
| Institution Administrator | Overview, Book, Search, Timetable, Plan, Manage | Shared Monitor campus overview; Manage holds Academics (incl. Structure), Resources, People, Permissions. | Manage grouped as Departments, Academics, Resources, People, Permissions. |
| Campus member (fallback, e.g. event organizer) | Overview, Book, Search, Timetable, Plan | Shared Monitor overview. | — |

- **Notes** is declared in the capability registry as a planned capability for Student, Teacher, HOD and Administrator, but its destination is not rendered until the feature exists. No placeholder page or button was added.
- Verified role workspaces that are not the primary role (for example a teacher who is also an administrator, or an HOD who is also verified faculty) remain reachable under a secondary **Role workspaces** group. Primary-role duplication is removed.
- Existing authorization is not weakened. All booking/submission paths still pass through verified eligibility and `reserve_booking`; Manage remains admin-only; HOD requires an authoritative assignment; the DB remains the enforcement boundary.

## D. Notes and Reminders architecture (documented; next implementation stage)

No Notes UI is added in this stage. Target requirements and data contract:

- **Ownership/privacy:** every note and reminder is private to one authenticated user (`user_id = auth.uid()`). RLS on all operations; no sharing by default.
- **Notes:** `id`, `user_id`, optional `title`, `body`, `pinned_at` (nullable timestamp so pinned ordering is stable), `created_at`, `updated_at`. Create/edit/delete/pin by owner.
- **Reminders:** `id`, `user_id`, optional `note_id`, `title`, `remind_at timestamptz`, `status` (`pending | completed | snoozed`), `completed_at`, `snooze_until`, `created_at`, `updated_at`. Supports mark completed, snooze, upcoming/completed views and Overview summaries.
- **Persistence distinctions:** local device persistence (browser storage) is device-only and is not a substitute for cross-device account persistence; authenticated cross-device persistence requires the owner-scoped database tables above; background notification delivery requires an out-of-app mechanism (service worker with push subscription plus a server-side scheduler/queue). Until that mechanism exists Northstar must only claim in-app reminders while the app is open, and must never claim delivery when the app is closed.
- **Overview:** only upcoming, pending reminders are summarised; counts must come from the user's own rows (RLS), and failed reads must show unavailable rather than zero.
- **Accessibility:** reminder pop-ups must use a dialog/status role with keyboard dismissal and focus restoration, consistent with `Dialog` and toast primitives.

## E. Shared resource categories and reservation operations audit

- `rooms.category` previously allowed only `classroom` and `laboratory`. Seminar halls are now a first-class category using the same `rooms` inventory, `search_room_availability`, `reserve_booking`, `cancel_booking`, `check_in_booking` and availability engine. No parallel booking engine or table exists.
- Frontend surfaces updated to use `domain/resourceCategories.js`: Book tabs and category selector (Classrooms / Laboratories / Seminar halls / My reservations), Search views and filters (Explore / Classrooms / Laboratories / Seminar halls / Faculty / Sections), Plan space type, Monitor and HOD category filters and inventory tiles, Reservations filter, timetable room classification (an active seminar hall can host scheduled classes). Capacity, equipment, building, floor and operational status reuse existing fields.
- **Existing reservation operations:** `BookingWorkspace` calls `search_room_availability` and submits through `reserve_booking`; `Reservations` lists owned bookings and requests with status, filters, details, owner-initiated `cancel_booking` and confirmation-code `check_in_booking`. Admin approval and priority allocation paths remain untouched. No direct insert/update reservation mutation and no rescheduling was added. The `reserve_booking` contract is unchanged.
- **Known backend dependencies:** provider-backed cancellation/check-in details remain defined by the (unverified) live function bodies; no new RPC was introduced. Seminar halls in the live database require both the academic migration (for `rooms.category`) and an administrator classifying rooms as `seminar_hall`.

## F. Implementation roadmap for later stages

1. **Stage 2 — Notes and Reminders:** additive tables + RLS, notes/reminders workspace, Overview reminder summaries, in-app pop-ups; explicitly state no closed-app delivery unless a delivery mechanism is built.
2. **Stage 3 — Role Overviews:** replace/adjust the current workspace overviews to the target items (ongoing/upcoming classes, free periods, lab sessions, personal reservations, reminders) using authoritative section/faculty assignments.
3. **Stage 4 — Authoritative identity & memberships:** provision `student_profiles`/`section_enrollments` and `faculty_profiles.department_id`/`department_hod_assignments`; replace the current "not linked" student identity; connect the authoritative section to Student Overview and Timetable.
4. **Stage 5 — Book & My bookings completion:** align My bookings tabs, status/history, and any cancellation improvements only where the backend already supports them; keep `reserve_booking` authoritative; rescheduling remains out of scope until a transactional, authorised RPC exists.
5. **Stage 6 — Unified Search:** contextual navigation across classrooms, laboratories, seminar halls, faculty, sections, available resource discovery and free-period discovery with academic completeness evidence and no physical-presence inference.
6. **Stage 7 — HOD Department breadth:** extend department metrics to faculty/students/sections/years/seminar halls and reservation activity from authoritative `department_id` membership; keep institution-wide views read-only.
7. **Stage 8 — Administrator Manage:** group existing and future operations as Departments, Academics, Resources, People, Permissions; add missing CRUD for structure records (edit/deactivate) and controlled identity assignment with audit events.
8. **Deployment gate:** review and apply the academic migrations in a non-production environment, run the SQL tests against a full schema copy, then reconcile the live migration history. Do not apply to production as part of development.

## G. Deferred items and dependencies

- Academic migrations remain undeployed; live academic management, seminar-hall classification and HOD assignment provisioning stay unavailable until deployment.
- No student identity/enrolment data exists; Student Overview continues to show "not linked" with read-only section inspection.
- Notes/Reminders delivery is architecture-only; notifications while the app is closed are not claimed.
- Existing live RPC/RLS behaviour remains unverified from this environment; no destructive data operations were performed.
