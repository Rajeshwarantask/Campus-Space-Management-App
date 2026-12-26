# Northstar engineering handoff

Reviewed main at `b2f300b`. This is a source audit of the existing application. The deployed Supabase schema, policies and campus data have not been verified. No application or database changes are part of this audit.

## What to preserve

The application already derives occupancy from schedules. Keep the shared availability functions, database conflict checks, and role-specific workspaces. The first engineering priority is getting the same answer for a given room and interval in Search, Plan, Book and the approval flow.

### Application map

- **Runtime.** React 19, JavaScript, Create React App 5, Lucide, CSS and Supabase JS. The root package wraps the frontend. Vercel configuration and scripts generate public client configuration. The README describes a legacy Express/MongoDB backend absent from this checkout and predates the checked-in SQL migrations.
- **Composition.** Under `frontend/src`, `index.js` loads the styles and App. `App.js` coordinates session, role, page state, academic and operational data, actions and modal handoffs. Navigation is state-driven. Student, Teacher and HOD workspaces load lazily. `components/shell` and `domain/roleCapabilities.js` govern shared destinations and access. Some admin forms, RPC calls and presentation still share App.js. Isolate new rules in domain functions and services.
- **Data access.** `services/academicService.js` pages reads, loads reference data and caches day and term schedules. `hooks/useTermTimetable.js` supports term views. Operational queries and RPCs also run directly in App and BookingWorkspace. Check cache invalidation after imports, edits and role changes before promising live updates.
- **Identity.** Supabase Auth supports password sign-in and the identifier-sign-in Edge Function. The app resolves the role through current_role(). Unverified, unassigned and suspended identities have no normal destinations. Institutional account management uses the institutional-accounts function and admin RPCs. Migrations include RLS, grants, department relationships, can_book(), a booking trigger and RPC checks. Verify each operation with actual role sessions, including denied direct writes. A menu check cannot establish database permissions.
- **Visual system.** Preserve the Warm Academic paper surfaces, aubergine text, violet accents and semantic tints in `styles/tokens.css`, shared shell, page headers, dialogs, fields, badges, toasts, focus handling and responsive styles. Test long schedules, filter panels, dialogs and keyboard focus at phone, tablet and desktop sizes. The manifest still identifies a CRA sample and the entry point registers no service worker. Installability and offline behavior remain unverified. Never present cached occupancy as current.

### From timetable to decision

1. Institutions and departments connect programmes, cohorts, years, terms, sections, enrolments, students, faculty and HOD assignment history. Academic periods define a term's time slots. Timetable entries connect weekday, term, period, section, subject, faculty and room. Admin tools support academic management and atomic timetable import.
2. The December 28 normalisation migration derives subject and period details through the security-invoker timetable_schedule view. A trigger copies intervals onto timetable entries for conflict checks. Check existing entries after a period time edit because the view reads the period while booking SQL reads stored times.
3. Rooms share inventory fields for code, name, building, floor, capacity, equipment, activity and operational status. Categories cover classrooms, laboratories and seminar halls. Sections represent student groups. The inline RoomManagement form in App.js does not include category in its save payload. Verify provisioning for labs and halls before relying on inventory totals.
4. `domain/availability.js` indexes assignments, reservations and closures. Overlapping active teaching blocks a room and marks the assigned faculty and section occupied. A gap needs matching timetable completeness before it counts as academically free. A usable room also needs operational and reservation evidence. Confirmed and checked-in reservations block time. Pending requests are separate. Unknown data must stay distinguishable from free time.
5. CampusAvailability combines schedule and reservation search with category, building, floor and other filters. Faculty results show assignment details and room when recorded. A gap indicates scheduled availability only. A booking's creator is not necessarily a participant. There is no verified source here for every faculty meeting or physical location.
6. BookingWorkspace searches by date and period range, applies policy and inventory filters, and combines search_room_availability with the timetable. App submits normal and priority bookings through reserve_booking. Exceptional requests go to booking_requests for approve_booking_request. Cancellation and check-in use separate RPCs. Closures and priority allocations can restrict otherwise empty rooms. PlanningWorkspace already evaluates alternative periods and hands selections to booking.

## Role coverage against the brief

| Role | Present in the checkout | Remaining work |
| --- | --- | --- |
| Student | Learning overview, resource and faculty search, section timetable. Booking excluded. | Summarize current teaching, scheduled room and next verified free period together. Personal notes, reminders and editable profile remain incomplete. |
| Faculty | Teaching overview, timetable, Search, Plan, category-specific booking, My bookings, cancellation and check-in paths. | Bring verified alternatives into Book when no suitable room remains. Verify reservation lifecycle and personal tools. |
| HOD | Department overview and monitor, faculty, student, section, room, reservation and planning surfaces, separate institutional view. | Department room ownership and reservation reporting are unresolved. Weekly utilization and upcoming event summaries need scoped data. |
| Institution administrator | Campus overview, analytics, academic setup/import, resources, people, approvals and closures. | Verify provisioning, scope boundaries and approval conflicts against the deployed backend. Preserve this operational role. |

Notes and reminders are marked planned in roleCapabilities. Development previews are gated in index.js. Preview fixtures and supabase/seed are development material. No evidence of a production free-room array driving the main search. Audit uses of DEFAULT_PERIODS and the Asia/Kolkata fallback against actual campus policies. Use explicit unknown states when defaults would imply unsupported availability.

## Delivery order and acceptance checks

**1. Establish a repeatable database baseline and reconcile calendar rules.** The migrations depend on pre-existing tables including rooms, bookings and timetable_entries. Obtain an authorized development schema baseline and compare installed functions, policies and grants before migrations. The local PGlite suite exercises two December 25 migrations against a fixture. It does not establish full schema reproducibility.

The search predicate in `20261226000100_reservation_window_reconciliation.sql` and reserve_booking in `20261227000100_institutional_identity_rbac.sql` check active timetable rows by room, weekday and time without checking the term date range. An active row from a previous term can block a later term. Verify the approval predicate too. Confirm calendar rules for concurrent terms and use the campus-local date across all paths. Test a past term and current term with identical Monday slots, overlapping terms, adjacent periods, an edited period, incomplete schedules, closures, confirmed events, pending requests and concurrent bookings. Require exactly one successful confirmation for competing users. Verify student denial and cross-department access with development identities.

**2. Make Search and Book answer the immediate question.** Reuse personPeriodAvailability for a selected faculty member. Show scheduled teaching, subject, period and room or an explicit unknown location. Scan later valid periods for verified free time, skipping unknown intervals without claiming they are busy. Reuse Plan's candidate evaluation for Book, retaining duration, capacity, category, block and floor. Show the earliest verified match with rooms and recheck on submission. Distinguish an RPC failure from zero matches. Test the last period and a day with no valid alternative.

**3. Establish department reporting scope.** resolveDepartmentMembership in `domain/academicStructure.js` supplies faculty and sections only. A taught class does not establish room ownership. departmentReservationMonitoring in `domain/hodWorkspace.js` returns restricted even though the identity migration defines an HOD booking read policy. Reconcile actual grants, ownership, shared spaces and permitted event fields before exposing totals. Count room-periods by category with unknown coverage shown separately. Label these as scheduled use. Validate with two departments and one shared lab.

**4. Complete personal and mobile workflows.** Add owner-scoped notes and reminders with tested RLS, then safe profile editing with protected institutional fields. Verify PWA branding, icons, install flow and stale-data handling. Keep availability and booking decisions online until freshness is guaranteed.

## Evidence and limits

Onboarding in this workspace passed 289 frontend tests across 36 suites and 10 local migration tests. The production build and development bundle smoke check used test configuration. A development warning flagged unused activeDate in PreviewApp. No real sign-in, booking, live authorization, end-to-end role session or device installation was verified. The separate institutional authorization suite requires a development project and test accounts. Use public client settings for the frontend and keep test account credentials out of the browser build.
