/*
 * Development-only preview harness for visual review of authenticated workspaces.
 * Renders the real shell and workspace components against fixtures from ./fixtures.js.
 * It is loaded from src/index.js only when NODE_ENV is development and the URL carries
 * ?preview=<page>; production builds never include it.
 */
import React, { useState } from 'react';
import { AppShell } from '../components/shell/AppShell';
import { buildNavigation, tabsForPage } from '../components/shell/navigation';
import Monitor from '../components/Monitor';
import BookingWorkspace from '../components/BookingWorkspace';
import CampusAvailability from '../components/CampusAvailability';
import PlanningWorkspace from '../components/PlanningWorkspace';
import Reservations from '../components/Reservations';
import AcademicManagement, { AcademicTimetableView, RoomClassificationPanel } from '../components/AcademicManagement';
import { AdminConsole, RoomManagement, UsersPermissions } from '../App';
import { bookingInterval } from '../domain/bookingWindow';
import { categoryForBookingPage } from '../domain/resourceCategories';
import {
  PREVIEW_ACCOUNT,
  PREVIEW_TIME_ZONE,
  previewAcademicData,
  previewAcademicSchema,
  previewAllocations,
  previewBookings,
  previewClosures,
  previewEntries,
  previewPolicy,
  previewPreviewResult,
  previewRequests,
  previewRooms,
  todayWeekday,
} from './fixtures';

const TIME_ZONE = PREVIEW_TIME_ZONE;
const safeTimeZone = () => TIME_ZONE;

// Mirrors the booking-window helper exported from App.js so the preview uses the same clock.
const minutesFor = (time = '00:00:00') => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};
const campusParts = (value, timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false }).formatToParts(value).reduce((acc, item) => ({ ...acc, [item.type]: item.value }), {});
const dateKey = (value) => `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
const shiftDate = (value, days) => { const result = new Date(`${value}T12:00:00Z`); result.setUTCDate(result.getUTCDate() + days); return dateKey(result); };
const campusDay = (value) => new Date(`${value}T12:00:00Z`).getUTCDay() || 7;
const nextOperatingDate = (value, operatingDays) => { let candidate = value; for (let index = 0; index < 8; index += 1) { if (operatingDays.includes(campusDay(candidate))) return candidate; candidate = shiftDate(candidate, 1); } return value; };
const getBookingWindowStatus = (mode, now, timeZone = TIME_ZONE, selectedDate, policy = {}) => {
  const local = campusParts(now, safeTimeZone(timeZone));
  const today = `${local.year}-${local.month}-${local.day}`;
  const currentMinutes = Number(local.hour) * 60 + Number(local.minute);
  const selected = selectedDate || today;
  const operatingDays = policy.operating_days || [1, 2, 3, 4, 5];
  const open = minutesFor(policy.normal_submission_open_time || '09:00');
  const close = minutesFor(policy.normal_submission_close_time || '14:00');
  const validTarget = operatingDays.includes(campusDay(selected));
  const activeDate = nextOperatingDate(today, operatingDays);
  const isActiveDate = selected === today && validTarget;
  let status = 'CLOSED';
  if (isActiveDate && currentMinutes < open) status = 'NOT OPEN';
  if (isActiveDate && currentMinutes >= open && currentMinutes < close) status = 'OPEN';
  const nextOpenDate = status === 'OPEN' ? today : nextOperatingDate(today, operatingDays);
  return { status, message: status === 'OPEN' ? `Reservations are open until ${policy.normal_submission_close_time?.slice(0, 5) || '14:00'} campus time.` : 'Reservations re-open on the next operating day at 09:00 campus time.', nextOpenDate, open, zoneLabel: 'IST' };
};

const INITIAL_PAGE = new URLSearchParams(window.location.search).get('preview') || 'overview';
const PAGE_ALIASES = { search: 'rooms', manage: 'academic' };
const toPage = (id) => PAGE_ALIASES[id] || id;

const searchAvailability = async ({ startsAt, endsAt }) => {
  const interval = bookingInterval(startsAt.slice(0, 10), startsAt.slice(11, 16), endsAt.slice(11, 16), TIME_ZONE, new Date());
  if (interval.error) return { data: [], error: null };
  return previewPreviewResult;
};
const loadSchedule = async () => ({ data: previewEntries, error: null });
const onReservationSearch = () => Promise.resolve(previewPreviewResult);

export default function PreviewApp() {
  const [page, setPage] = useState(toPage(INITIAL_PAGE));
  const [toast, setToast] = useState('');
  const navigation = buildNavigation({ isAdmin: true, role: 'admin', roleVerified: true });
  const timetableSelection = { termId: 'term-current', dayOfWeek: todayWeekday };
  const activeBookings = previewBookings.filter((booking) => booking.status !== 'cancelled');
  const announce = (message) => { setToast(message); setTimeout(() => setToast(''), 2400); };

  const navigate = (next) => setPage(toPage(next));

  return (
    <AppShell
      navigation={navigation}
      page={page}
      tabs={tabsForPage(page)}
      activeTab={page}
      counts={{ bookings: activeBookings.length }}
      onNavigate={navigate}
      onTabChange={navigate}
      account={PREVIEW_ACCOUNT}
      onSignOut={() => setToast('Preview: sign-out is disabled.')}
      toast={toast}
    >
      {(page === 'book' || page === 'book-labs' || page === 'book-halls') && (
        <BookingWorkspace
          rooms={previewRooms.filter((room) => room.category === categoryForBookingPage(page))}
          academicData={previewAcademicData}
          academicSchema={previewAcademicSchema}
          bookings={activeBookings}
          timetableEntries={previewEntries}
          closures={previewClosures}
          allocations={previewAllocations}
          role="admin"
          policy={previewPolicy}
          mode="normal"
          setMode={() => {}}
          preferredRoom={null}
          initialCategory={categoryForBookingPage(page)}
          initialDate={null}
          initialSelection={null}
          onReserve={() => announce('Preview: reservation dialog is disabled.')}
          safeTimeZone={safeTimeZone}
          getBookingWindowStatus={getBookingWindowStatus}
          searchAvailability={searchAvailability}
          loadSchedule={loadSchedule}
        />
      )}

      {page === 'overview' && (
        <Monitor
          rooms={previewRooms}
          bookings={previewBookings}
          closures={previewClosures}
          academicData={previewAcademicData}
          academicSchema={previewAcademicSchema}
          timetableSelection={timetableSelection}
          timetableLoading={false}
          entries={previewEntries}
          bookingsLoading={false}
          bookingsError=""
          closuresError=""
          timeZone={TIME_ZONE}
          onScheduleQuery={() => {}}
          onNavigate={(next) => navigate(next === 'rooms' ? 'rooms' : next)}
        />
      )}

      {page === 'analytics' && (
        <Monitor
          analytics
          rooms={previewRooms}
          bookings={previewBookings}
          closures={previewClosures}
          academicData={previewAcademicData}
          academicSchema={previewAcademicSchema}
          timetableSelection={timetableSelection}
          timetableLoading={false}
          entries={previewEntries}
          bookingsLoading={false}
          bookingsError=""
          closuresError=""
          timeZone={TIME_ZONE}
          onScheduleQuery={() => {}}
          onNavigate={(next) => navigate(next)}
        />
      )}

      {page === 'plan' && (
        <PlanningWorkspace
          rooms={previewRooms}
          bookings={activeBookings}
          closures={previewClosures}
          academicData={previewAcademicData}
          academicSchema={previewAcademicSchema}
          timeZone={TIME_ZONE}
          onReservationSearch={onReservationSearch}
          onReserve={() => announce('Preview: reservation dialog is disabled.')}
        />
      )}

      {['rooms', 'classrooms', 'labs', 'halls', 'faculty', 'students'].includes(page) && (
        <CampusAvailability
          initialContext={null}
          view={page}
          rooms={previewRooms}
          entries={previewEntries}
          bookings={activeBookings}
          closures={previewClosures}
          academicData={previewAcademicData}
          academicSchema={previewAcademicSchema}
          timetableLoading={false}
          timetableSelection={timetableSelection}
          timeZone={TIME_ZONE}
          onScheduleQuery={() => {}}
          onReservationSearch={onReservationSearch}
          onReserve={() => announce('Preview: reservation dialog is disabled.')}
          onViewChange={(next) => navigate(next)}
        />
      )}

      {page === 'bookings' && (
        <Reservations
          bookings={previewBookings}
          requests={previewRequests}
          rooms={previewRooms}
          userId="user-preview"
          loading={false}
          error=""
          requestsError=""
          timeZone={TIME_ZONE}
          onRefresh={() => announce('Preview: refresh is disabled.')}
          onCancel={() => announce('Preview: cancellation is disabled.')}
          onCheckIn={() => announce('Preview: check-in is disabled.')}
        />
      )}

      {page === 'timetable' && (
        <AcademicTimetableView
          rooms={previewRooms}
          bookings={activeBookings}
          entries={previewEntries}
          academicData={previewAcademicData}
          academicSchema={previewAcademicSchema}
          timetableSelection={timetableSelection}
          timetableLoading={false}
          initialContext={{ termId: 'term-current', dayOfWeek: todayWeekday }}
          onScheduleQuery={() => {}}
        />
      )}

      {page === 'academic' && (
        <AcademicManagement
          available={previewAcademicSchema.available}
          schemaMissing={false}
          schemaError=""
          academicData={previewAcademicData}
          rooms={previewRooms}
          entries={previewEntries}
          onRefresh={() => announce('Preview: refresh is disabled.')}
          onToast={announce}
        />
      )}

      {page === 'rooms-admin' && (
        <>
          <RoomManagement rooms={previewRooms} closures={previewClosures} onRefresh={() => {}} onToast={announce} />
          <RoomClassificationPanel rooms={previewRooms} available schemaError="" onRefresh={() => {}} />
        </>
      )}

      {page === 'users' && <UsersPermissions role="admin" onToast={announce} onRefresh={() => {}} />}

      {page === 'admin' && (
        <AdminConsole rooms={previewRooms} bookings={previewBookings} requests={previewRequests} closures={previewClosures} onRefresh={() => {}} onToast={announce} />
      )}
    </AppShell>
  );
}
