import React, { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './lib/supabase';
import { useAuth } from './hooks/useAuth';
import { LoadingScreen } from './components/ui/AppStates';
import { env } from './config/env';
import './App.css';
import { isPastInterval } from './domain/timetable';
import { campusLocalToUtc } from './domain/roomAvailability';
import { resourceAvailability } from './domain/availability';
import CampusAvailability from './components/CampusAvailability';
import ResourceBookingWorkspace from './components/BookingWorkspace';
import PlanningWorkspace from './components/PlanningWorkspace';
import Monitor from './components/Monitor';
import AcademicManagement, { AcademicTimetableView, RoomClassificationPanel } from './components/AcademicManagement';
import Reservations from './components/Reservations';
import TeacherWorkspace from './components/TeacherWorkspace';
import StudentWorkspace from './components/StudentWorkspace';
import HodWorkspace from './components/HodWorkspace';
import { resolveFacultyIdentity } from './domain/teacherWorkspace';
import { studentWorkspaceAccess } from './domain/studentWorkspace';
import { hodWorkspaceAccess, resolveDepartmentScope, resolveHodIdentity } from './domain/hodWorkspace';
import { emptyAcademicData, fetchAllRows, loadAcademicData, loadRoomsWithCategory, loadTimetableEntries } from './services/academicService';
const INVALID_DATE = 'Unavailable';
const isValidDate = (value) => value instanceof Date && !Number.isNaN(value.getTime());
const parseDate = (value) => { const date = value instanceof Date ? value : new Date(value); return isValidDate(date) ? date : null; };
const formatDate = (value, options, fallback = INVALID_DATE) => { const date = parseDate(value); return date ? new Intl.DateTimeFormat('en-US', options).format(date) : fallback; };
const DEFAULT_CAMPUS_TIMEZONE = 'Asia/Kolkata';
const safeTimeZone = (value) => { try { new Intl.DateTimeFormat('en-US', { timeZone: value || DEFAULT_CAMPUS_TIMEZONE }); return value || DEFAULT_CAMPUS_TIMEZONE; } catch { return DEFAULT_CAMPUS_TIMEZONE; } };
const campusParts = (value, timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false }).formatToParts(value).reduce((acc, item) => ({ ...acc, [item.type]: item.value }), {});
const dateKey = (value) => `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
const shiftDate = (value, days) => { const result = new Date(`${value}T12:00:00Z`); result.setUTCDate(result.getUTCDate() + days); return dateKey(result); };
const campusDay = (value) => new Date(`${value}T12:00:00Z`).getUTCDay() || 7;
const nextOperatingDate = (value, operatingDays) => { let candidate = value; for (let index = 0; index < 8; index += 1) { if (operatingDays.includes(campusDay(candidate))) return candidate; candidate = shiftDate(candidate, 1); } return value; };
const minutesFor = (time = '00:00:00') => { const [hours, minutes] = time.split(':').map(Number); return hours * 60 + minutes; };
const getBookingWindowStatus = (mode, now, timeZone = DEFAULT_CAMPUS_TIMEZONE, selectedDate, policy = {}) => { const local = campusParts(now, safeTimeZone(timeZone)); const today = `${local.year}-${local.month}-${local.day}`; const currentMinutes = Number(local.hour) * 60 + Number(local.minute); const selected = selectedDate || today; const operatingDays = policy.operating_days || [1, 2, 3, 4, 5]; const open = mode === 'normal' ? minutesFor(policy.normal_submission_open_time || '09:00') : 9 * 60; const close = mode === 'normal' ? minutesFor(policy.normal_submission_close_time || '14:00') : 16 * 60; const requestedWindowDate = mode === 'normal' ? selected : shiftDate(selected, -1); const validTarget = operatingDays.includes(campusDay(selected)); const activeDate = mode === 'normal' ? nextOperatingDate(today, operatingDays) : requestedWindowDate; const isActiveDate = requestedWindowDate === today && validTarget; let status = 'CLOSED'; if (isActiveDate && currentMinutes < open) status = 'NOT OPEN'; if (isActiveDate && currentMinutes >= open && currentMinutes < close) status = 'OPEN'; let nextOpenDate = activeDate; if (status === 'CLOSED' || !isActiveDate) { nextOpenDate = mode === 'normal' ? nextOperatingDate(currentMinutes >= close && operatingDays.includes(campusDay(today)) ? shiftDate(today, 1) : today, operatingDays) : nextOperatingDate(shiftDate(today, 1), operatingDays); if (mode === 'priority' && selected !== shiftDate(nextOpenDate, 1)) nextOpenDate = shiftDate(selected, -1); } const transition = (status === 'NOT OPEN' || (status === 'CLOSED' && nextOpenDate >= today)) ? campusLocalToUtc(nextOpenDate, `${String(Math.floor(open / 60)).padStart(2, '0')}:${String(open % 60).padStart(2, '0')}`, safeTimeZone(timeZone)) : null; const countdownMs = transition && transition > now ? transition.getTime() - now.getTime() : null; const zoneLabel = safeTimeZone(timeZone) === 'Asia/Kolkata' ? 'IST' : safeTimeZone(timeZone); const openingLabel = nextOpenDate === today ? 'today' : new Intl.DateTimeFormat('en-US', { timeZone: safeTimeZone(timeZone), weekday: 'long' }).format(transition || now); const message = status === 'OPEN' ? `Closes at ${String(Math.floor(close / 60)).padStart(2, '0')}:${String(close % 60).padStart(2, '0')} ${zoneLabel}` : status === 'NOT OPEN' ? `Opens ${openingLabel} at ${String(Math.floor(open / 60)).padStart(2, '0')}:${String(open % 60).padStart(2, '0')} ${zoneLabel}` : mode === 'priority' ? 'Priority reservations are closed for this booking day.' : `Next opening ${openingLabel} at ${String(Math.floor(open / 60)).padStart(2, '0')}:${String(open % 60).padStart(2, '0')} ${zoneLabel}`; return { status, today, selected, isTargetDay: isActiveDate, countdownMs, message, zoneLabel, open, close, nextOpenDate }; };

const nav = [
  ['overview', 'Overview', '◒'], ['book', 'Book a room', '+'], ['plan', 'Plan', '◇'], ['rooms', 'Search resources', '⌂'], ['classrooms', 'Classroom availability', '⌂'], ['labs', 'Laboratory availability', '▤'], ['faculty', 'Faculty availability', '◎'], ['students', 'Student free time', '◷'], ['bookings', 'My bookings', '▣'], ['timetable', 'Timetable', '▦'], ['analytics', 'Analytics', '◫'],
];

function App() {
  const { session, loading, signOut } = useAuth();
  const [page, setPage] = useState('overview');
  const [rooms, setRooms] = useState([]);
  const [availabilityRooms, setAvailabilityRooms] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [showBooking, setShowBooking] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [preferredBookingDate, setPreferredBookingDate] = useState(null);
  const [bookingSelection, setBookingSelection] = useState(null);
  const [bookingMode, setBookingMode] = useState('normal');
  const [toast, setToast] = useState('');
  const [authMode, setAuthMode] = useState('signin');
  const [authForm, setAuthForm] = useState({ email: '', password: '' });
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [dataError, setDataError] = useState('');
  const [bookingsLoading, setBookingsLoading] = useState(true);
  const [bookingsError, setBookingsError] = useState('');
  const [closuresError, setClosuresError] = useState('');
  const [searchContext, setSearchContext] = useState(null);
  const [role, setRole] = useState('user');
  const [roleVerified, setRoleVerified] = useState(false);
  const [requestsError, setRequestsError] = useState('');
  const [teacherSection, setTeacherSection] = useState('overview');
  const [studentSection, setStudentSection] = useState('overview');
  const [hodSection, setHodSection] = useState('overview');
  const [bookingRequests, setBookingRequests] = useState([]);
  const [closures, setClosures] = useState([]);
  const [allocations, setAllocations] = useState([]);
  const [timetableEntries, setTimetableEntries] = useState([]);
  const [timetableLoading, setTimetableLoading] = useState(false);
  const [timetableSelection, setTimetableSelection] = useState(null);
  const [timetableContext, setTimetableContext] = useState(null);
  const timetableRequest = useRef(0);
  const [academicData, setAcademicData] = useState(emptyAcademicData);
  const [academicSchema, setAcademicSchema] = useState({ available: false, schemaMissing: true, error: '', timetableError: '', academicDataError: '', roomDataError: '' });
  const [policy, setPolicy] = useState({ timezone: DEFAULT_CAMPUS_TIMEZONE, operating_days: [1, 2, 3, 4, 5], normal_submission_open_time: '09:00:00', normal_submission_close_time: '14:00:00', normal_horizon_days: 30, eligible_roles: ['event_organizer', 'admin'] });

  useEffect(() => { if (toast) { const timer = setTimeout(() => setToast(''), 3200); return () => clearTimeout(timer); } }, [toast]);

  const searchReservationAvailability = useCallback((startsAt, endsAt, filters) => supabase.rpc('search_room_availability', { p_starts_at: startsAt, p_ends_at: endsAt, p_min_capacity: filters.minCapacity, p_required_equipment: filters.equipment ? [filters.equipment] : [], p_building: filters.building, p_booking_type: 'normal' }), []);

  const queryTimetable = useCallback(async (termId, dayOfWeek) => {
    const requestId = ++timetableRequest.current;
    const selection = { termId, dayOfWeek: Number(dayOfWeek) };
    setTimetableSelection(selection);
    setTimetableLoading(true);
    setAcademicSchema((current) => ({ ...current, timetableError: '' }));
    const result = await loadTimetableEntries(selection.termId, selection.dayOfWeek);
    if (requestId !== timetableRequest.current) return;
    if (result.error) {
      setAcademicSchema((current) => ({ ...current, timetableError: 'Timetable assignments could not be loaded. Retry before using availability results.' }));
    } else {
      setTimetableEntries(result.data || []);
    }
    setTimetableLoading(false);
  }, []);

  const loadData = useCallback(async () => {
    setBookingsLoading(true);
    const [roomsResult, bookingsResult, roleResult, requestsResult, closuresResult, allocationsResult, policyResult] = await Promise.all([
      loadRoomsWithCategory(),
      fetchAllRows(supabase.from('bookings').select('id,room_id,user_id,title,purpose,starts_at,ends_at,status,confirmation_code,checked_in_at,booking_type').order('starts_at', { ascending: true }).order('id')),
      supabase.rpc('current_role'),
      fetchAllRows(supabase.from('booking_requests').select('id,user_id,room_id,title,purpose,category,starts_at,ends_at,status,decision_reason,created_at').order('created_at', { ascending: false }).order('id')),
      fetchAllRows(supabase.from('room_closures').select('id,room_id,reason,starts_at,ends_at').order('starts_at').order('id')),
      fetchAllRows(supabase.from('priority_allocations').select('id,room_id,title,starts_at,ends_at,release_at,claimed_booking_id,eligible_role').order('starts_at').order('id')),
      supabase.from('booking_policies').select('timezone,operating_days,normal_submission_open_time,normal_submission_close_time,normal_horizon_days,eligible_roles').eq('id', true).single(),
    ]);
    const academicResult = await loadAcademicData(roleResult.data === 'admin');
    const academicQueryFailure = (academicResult.failed || []).length > 0;
    const loadedAcademicData = academicResult.data || emptyAcademicData();
    setAcademicSchema({
      available: academicResult.available,
      schemaMissing: Boolean(academicResult.schemaMissing),
      error: academicResult.error || '',
      timetableError: '',
      academicDataError: academicQueryFailure ? academicResult.error : '',
      roomDataError: roomsResult.error ? 'Room records could not be loaded. Retry before using availability results.' : '',
    });
    setAcademicData(loadedAcademicData);
    const activeYear = loadedAcademicData.years.find((year) => year.status === 'active') || loadedAcademicData.years[0];
    const activeTerm = loadedAcademicData.terms.find((item) => item.academic_year_id === activeYear?.id && item.status === 'active')
      || loadedAcademicData.terms.find((item) => item.academic_year_id === activeYear?.id);
    const campusToday = campusParts(new Date(), safeTimeZone(policyResult.data?.timezone || DEFAULT_CAMPUS_TIMEZONE));
    const initialDay = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(campusToday.weekday) + 1;
    if (academicResult.available && activeTerm) await queryTimetable(activeTerm.id, initialDay);
    else {
      setTimetableEntries([]);
      setTimetableSelection(null);
      setTimetableLoading(false);
    }
    const failures = [
      ['classrooms', roomsResult.error], ['your reservations', bookingsResult.error], ['your permissions', roleResult.error],
      ['approval requests', requestsResult.error], ['room closures', closuresResult.error], ['priority allocations', allocationsResult.error],
      ['academic reference data', academicQueryFailure ? academicResult.failed[0]?.error : null], ['booking policy', policyResult.error],
    ].filter(([, error]) => error).map(([label]) => label);
    setDataError(failures.length ? `Some campus information could not be loaded (${failures.join(', ')}). Displayed data may be incomplete; retry before making decisions.` : '');
    if (!roomsResult.error) {
      setAvailabilityRooms(roomsResult.data || []);
      setRooms((roomsResult.data || []).filter((room) => room.is_active !== false && room.operational_status !== 'retired'));
    }
    if (!bookingsResult.error) setBookings(bookingsResult.data || []);
    setBookingsError(bookingsResult.error ? 'Reservation records could not be loaded. Please refresh and try again.' : '');
    setRoleVerified(!roleResult.error && Boolean(roleResult.data));
    if (!roleResult.error && roleResult.data) setRole(roleResult.data);
    setRequestsError(requestsResult.error ? 'Your approval requests could not be loaded.' : '');
    if (!requestsResult.error) setBookingRequests(requestsResult.data || []);
    if (!closuresResult.error) setClosures(closuresResult.data || []);
    setClosuresError(closuresResult.error ? 'Closure records could not be loaded.' : '');
    if (!allocationsResult.error) setAllocations(allocationsResult.data || []);
    if (!policyResult.error && policyResult.data) setPolicy(policyResult.data);
    setBookingsLoading(false);
  }, [queryTimetable]);

  useEffect(() => {
    if (!session) return;
    loadData();
  }, [session, loadData]);

  async function authenticate(event) {
    event.preventDefault(); setAuthBusy(true); setAuthError('');
    const action = authMode === 'signin' ? supabase.auth.signInWithPassword(authForm) : supabase.auth.signUp({ ...authForm, options: { emailRedirectTo: env.authRedirectUrl || window.location.origin + '/auth/callback' } });
    const { error } = await action;
    if (error) {
      const message = error.message.toLowerCase();
      if (message.includes('invalid login credentials') || message.includes('invalid email or password')) setAuthError('Invalid email or password.');
      else if (message.includes('email not confirmed')) setAuthError('Confirm your email before signing in.');
      else if (message.includes('already registered') || message.includes('already exists')) setAuthError('If this address can receive account instructions, follow the email sent to it.');
      else if (message.includes('password') || message.includes('rate limit') || message.includes('email address')) setAuthError(error.message);
      else setAuthError('Authentication could not be completed. Please try again.');
    } else if (authMode === 'signup') setAuthError('Check your inbox to confirm your account.');
    setAuthBusy(false);
  }

  const returnAfterReservation = () => { if (page === 'teacher') setTeacherSection('reservations'); else setPage('bookings'); };

  async function createBooking(form) {
    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    const timePattern = /^\d{2}:\d{2}(?::\d{2})?$/;
    if (!datePattern.test(form.date || '') || !timePattern.test(form.start || '') || !timePattern.test(form.end || '')) return setToast('Choose a valid date and time interval.');
    const campusZone = safeTimeZone(policy.timezone || DEFAULT_CAMPUS_TIMEZONE);
    const start = campusLocalToUtc(form.date, form.start, campusZone);
    const end = campusLocalToUtc(form.date, form.end, campusZone);
    if (!isValidDate(start) || !isValidDate(end)) return setToast('Choose a valid date and time interval.');
    if (end <= start) return setToast('End time must be after the start time.');
    if (isPastInterval(start)) return setToast('Choose a future campus-local date and period.');
    if (!session || !form.room) return setToast('Choose a room before confirming.');
    if (form.category === 'normal') { const local = new Intl.DateTimeFormat('en-US', { timeZone: safeTimeZone(policy.timezone), weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()); const parts = local.reduce((acc, item) => ({ ...acc, [item.type]: item.value }), {}); const day = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(parts.weekday); const minute = Number(parts.hour) * 60 + Number(parts.minute); const [oh, om] = (policy.normal_submission_open_time || '09:00').split(':').map(Number); const [ch, cm] = (policy.normal_submission_close_time || '14:00').split(':').map(Number); if (!(policy.operating_days || [1,2,3,4,5]).includes(day) || minute < oh * 60 + om || minute >= ch * 60 + cm) return setToast('Normal booking submissions are currently closed. Room information remains available.'); }
    const roomId = form.room;
    if (form.category === 'event' && (role === 'event_organizer' || role === 'admin') && bookingMode === 'priority') {
      const { data, error } = await supabase.rpc('reserve_booking', { p_room_id: roomId, p_title: form.title.trim(), p_purpose: form.purpose.trim(), p_starts_at: start.toISOString(), p_ends_at: end.toISOString(), p_booking_type: 'priority' });
      if (error || !data?.id) return setToast(error?.message === 'priority_unavailable' ? 'No eligible priority allocation covers that interval.' : error?.message === 'priority_not_eligible' ? 'Your role cannot claim priority inventory.' : 'Could not confirm the priority reservation.');
      setBookings((current) => [...current, data]); setShowBooking(false); setToast(`Priority reservation confirmed · ${data.confirmation_code}`); returnAfterReservation(); await loadData(); return;
    }
    if (form.category !== 'normal') {
      const { error } = await supabase.from('booking_requests').insert({ room_id: roomId, user_id: session.user.id, title: form.title.trim(), purpose: form.purpose.trim(), category: form.category, starts_at: start.toISOString(), ends_at: end.toISOString() });
      if (error) return setToast('Could not submit the approval request.');
      setShowBooking(false); setToast('Request submitted for admin review.'); returnAfterReservation(); await loadData(); return;
    }
    const collision = bookings.some((b) => b.room_id === roomId && ['confirmed', 'checked_in'].includes(b.status) && new Date(b.starts_at) < end && new Date(b.ends_at) > start);
    if (collision) return setToast('That room is already reserved for this window.');
    if (!session || !roomId) return setToast('Choose a room before confirming.');
    const { data, error } = await supabase.rpc('reserve_booking', { p_room_id: roomId, p_title: form.title.trim(), p_purpose: form.purpose.trim(), p_starts_at: start.toISOString(), p_ends_at: end.toISOString(), p_booking_type: 'normal' });
    if (error || !data?.id) {
      const messages = { room_conflict: 'Someone just booked this room. Try another time.', priority_protected: 'That priority window is protected until its release deadline.', room_closed: 'That room is closed for the selected window.', outside_horizon: 'Choose a date within the booking horizon.', normal_submission_closed: 'Normal booking submissions are open Monday through Friday, 9:00 AM–2:00 PM campus time.', invalid_duration: 'Choose a duration within the configured booking limits.' };
      return setToast(messages[error?.message] || 'Could not create the reservation.');
    }
    setBookings((current) => [...current, data].sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at)));
    setShowBooking(false); setToast(`Reservation confirmed · ${data.confirmation_code}`); returnAfterReservation(); await loadData();
  }

  async function cancelBooking(booking) {
    if (!window.confirm(`Cancel the reservation for ${booking.title}?`)) return;
    const { error } = await supabase.rpc('cancel_booking', { p_booking_id: booking.id });
    if (error) return setToast(error.message === 'booking_not_cancellable' ? 'This reservation can no longer be cancelled.' : 'Could not cancel this reservation.');
    setBookings((current) => current.map((b) => b.id === booking.id ? { ...b, status: 'cancelled' } : b)); setToast('Reservation cancelled.'); await loadData();
  }

  async function checkIn(code) {
    if (!code.trim()) return setToast('Enter your confirmation code.');
    const { data, error } = await supabase.rpc('check_in_booking', { p_code: code.trim() });
    if (error) { const messages = { checkin_not_authorized: 'That code does not belong to your account.', already_checked_in: 'This reservation is already checked in.', booking_not_active: 'This reservation is no longer active.', checkin_outside_window: 'Check-in opens 15 minutes before your reservation and closes when it ends.' }; return setToast(messages[error.message] || 'Check-in could not be completed.'); }
    setBookings((current) => current.map((b) => b.id === data.id ? data : b)); setToast(`Checked in successfully: ${data.confirmation_code}. This does not confirm physical occupancy.`); await loadData();
  }

  if (loading) return <LoadingScreen />;
  if (!session) return <AuthScreen mode={authMode} setMode={setAuthMode} form={authForm} setForm={setAuthForm} onSubmit={authenticate} busy={authBusy} error={authError} />;

  const activeBookings = bookings.filter((b) => b.status !== 'cancelled');
  const isAdmin = role === 'admin';
  const facultyIdentity = resolveFacultyIdentity({ userId: session.user.id, academicData, academicSchema });
  const studentAccess = studentWorkspaceAccess({ role, roleVerified, facultyStatus: facultyIdentity.status });
  // No authoritative HOD assignment source exists yet. These resolvers fail closed, so the HOD
  // Workspace stays out of navigation until a department assignment can be verified.
  const hodIdentity = resolveHodIdentity({ userId: session.user.id, role, roleVerified, academicData });
  const hodScope = resolveDepartmentScope({ identity: hodIdentity });
  const hodAccess = hodWorkspaceAccess({ role, roleVerified, identity: hodIdentity });
  const workspaceNav = [
    nav[0],
    ...(facultyIdentity.status === 'verified' ? [['teacher', 'Teacher Workspace', '◈']] : []),
    ...(studentAccess.allowed ? [['student', 'Student Workspace', '◐']] : []),
    ...(hodAccess.allowed ? [['hod', 'HOD Workspace', '◭']] : []),
    ...nav.slice(1),
  ];
  const monitorNavigate = (nextPage, context) => { if (nextPage === 'rooms') setSearchContext(context || null); if (nextPage === 'timetable') setTimetableContext(context || null); setPage(nextPage); };
  const hodOpenTimetable = (context) => { if (context?.termId) queryTimetable(context.termId, context.dayOfWeek || 1); setTimetableContext(context || null); setPage('timetable'); };
  const openAvailabilityReservation = (room, selection) => { setSelectedRoom(room); setBookingSelection(selection); setPreferredBookingDate(selection.date); setBookingMode('normal'); setPage('book'); };
  const visibleNav = isAdmin ? [...workspaceNav, ['academic', 'Academic management', '▦'], ['admin', 'Admin console', '⚙'], ['rooms-admin', 'Room management', '⌂'], ['users', 'Users & permissions', '◎']] : workspaceNav;
  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark">N</span><span>northstar</span></div>
      <div className="workspace"><span className="workspace-dot" /> <span>Campus operations</span><span className="chevron">⌄</span></div>
      <nav>{visibleNav.map(([id, label, icon]) => <button className={page === id ? 'nav-item active' : 'nav-item'} onClick={() => { if (id === 'timetable') setTimetableContext(null); if (id === 'rooms') setSearchContext(null); setPage(id); }} key={id}><span>{icon}</span>{label}{id === 'bookings' && activeBookings.length > 0 && <b>{activeBookings.length}</b>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="help-card"><span className="spark">✦</span><strong>Need a hand?</strong><p>Read the quick start guide or contact your campus admin.</p><a href="mailto:campus-admin@example.edu?subject=Northstar%20help">Contact campus admin ↗</a></div><button className="profile-button" onClick={signOut}><span className="avatar">{(session.user.email || 'U')[0].toUpperCase()}</span><span><strong>{session.user.email?.split('@')[0]}</strong><small>Sign out</small></span><span className="more">•••</span></button></div>
    </aside>
    <main className="main"><header><div><p className="eyebrow">{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</p><h1>{page === 'overview' ? 'Good morning' : visibleNav.find((n) => n[0] === page)?.[1] || (page === 'teacher' ? 'Teacher Workspace' : '')}</h1></div></header>
      {dataError && <div className="data-error" role="alert">{dataError} <button onClick={loadData}>Try again</button></div>}
      {page === 'book' && <BookingWorkspace rooms={rooms} academicData={academicData} academicSchema={academicSchema} bookings={activeBookings} timetableEntries={timetableEntries} closures={closures} allocations={allocations} role={role} policy={policy} mode={bookingMode} setMode={setBookingMode} preferredRoom={selectedRoom} initialDate={preferredBookingDate} initialSelection={bookingSelection} onReserve={(room, selection) => { setSelectedRoom(room); setBookingSelection(selection); setShowBooking(true); }} />}
      {page === 'overview' && <Monitor rooms={availabilityRooms} bookings={bookings} closures={closures} academicData={academicData} academicSchema={academicSchema} timetableSelection={timetableSelection} timetableLoading={timetableLoading} entries={timetableEntries} bookingsLoading={bookingsLoading} bookingsError={bookingsError} closuresError={closuresError} timeZone={safeTimeZone(policy.timezone)} onScheduleQuery={queryTimetable} onNavigate={monitorNavigate} />}
      {page === 'plan' && <PlanningWorkspace rooms={availabilityRooms} bookings={activeBookings} closures={closures} academicData={academicData} academicSchema={academicSchema} timeZone={safeTimeZone(policy.timezone)} onReservationSearch={searchReservationAvailability} onReserve={openAvailabilityReservation} />}

      {['rooms', 'classrooms', 'labs', 'faculty', 'students'].includes(page) && <CampusAvailability initialContext={searchContext} view={page} rooms={availabilityRooms} entries={timetableEntries} bookings={activeBookings} closures={closures} academicData={academicData} academicSchema={academicSchema} timetableLoading={timetableLoading} timetableSelection={timetableSelection} timeZone={safeTimeZone(policy.timezone)} onScheduleQuery={queryTimetable} onReservationSearch={searchReservationAvailability} onReserve={openAvailabilityReservation} onViewChange={(nextPage, context) => { if (nextPage === 'timetable') setTimetableContext(context || null); setPage(nextPage); }} />}
      {page === 'bookings' && <Reservations bookings={bookings} requests={bookingRequests} rooms={rooms} userId={session.user.id} loading={bookingsLoading} error={bookingsError} requestsError={requestsError} timeZone={safeTimeZone(policy.timezone)} onRefresh={loadData} onCancel={cancelBooking} onCheckIn={checkIn} />}
      {page === 'teacher' && <TeacherWorkspace session={session} identity={facultyIdentity} role={role} roleVerified={roleVerified} rooms={rooms} availabilityRooms={availabilityRooms} bookings={bookings} bookingRequests={bookingRequests} closures={closures} closuresError={closuresError} requestsError={requestsError} bookingsLoading={bookingsLoading} bookingsError={bookingsError} academicData={academicData} academicSchema={academicSchema} timeZone={safeTimeZone(policy.timezone)} policy={policy} timetableEntries={timetableEntries} timetableSelection={timetableSelection} timetableLoading={timetableLoading} mode={bookingMode} setMode={setBookingMode} safeTimeZone={safeTimeZone} getBookingWindowStatus={getBookingWindowStatus} section={teacherSection} onSectionChange={setTeacherSection} onScheduleQuery={queryTimetable} onReservationSearch={searchReservationAvailability} onReserve={(room, selection) => { setSelectedRoom(room); setBookingSelection(selection); setShowBooking(true); }} onCancel={cancelBooking} onCheckIn={checkIn} onRefresh={loadData} onBookingsRefresh={loadData} onNavigatePage={(nextPage, context) => { if (nextPage === 'rooms') setSearchContext(context || null); setPage(nextPage); }} onOpenSectionTimetable={(context) => { if (context?.termId) queryTimetable(context.termId, context.dayOfWeek || 1); setTimetableContext(context || null); setPage('timetable'); }} />}
      {page === 'student' && studentAccess.allowed && <StudentWorkspace session={session} rooms={rooms} availabilityRooms={availabilityRooms} bookings={bookings} closures={closures} academicData={academicData} academicSchema={academicSchema} timeZone={safeTimeZone(policy.timezone)} timetableEntries={timetableEntries} timetableSelection={timetableSelection} timetableLoading={timetableLoading} section={studentSection} onSectionChange={setStudentSection} onScheduleQuery={queryTimetable} onReservationSearch={searchReservationAvailability} onOpenSectionTimetable={(context) => { if (context?.termId) queryTimetable(context.termId, context.dayOfWeek || 1); setTimetableContext(context || null); setPage('timetable'); }} onRefresh={loadData} />}
      {page === 'hod' && hodAccess.allowed && <HodWorkspace session={session} identity={hodIdentity} departmentScope={hodScope} rooms={rooms} availabilityRooms={availabilityRooms} bookings={bookings} closures={closures} closuresError={closuresError} bookingsLoading={bookingsLoading} bookingsError={bookingsError} academicData={academicData} academicSchema={academicSchema} timeZone={safeTimeZone(policy.timezone)} timetableEntries={timetableEntries} timetableSelection={timetableSelection} timetableLoading={timetableLoading} section={hodSection} onSectionChange={setHodSection} onScheduleQuery={queryTimetable} onReservationSearch={searchReservationAvailability} onOpenTimetable={hodOpenTimetable} onNavigatePage={monitorNavigate} onRefresh={loadData} />}
      {page === 'timetable' && <AcademicTimetableView rooms={rooms} bookings={activeBookings} entries={timetableEntries} academicData={academicData} academicSchema={academicSchema} timetableSelection={timetableSelection} timetableLoading={timetableLoading} initialContext={timetableContext} onScheduleQuery={queryTimetable} />}
      {page === 'analytics' && <Monitor analytics rooms={availabilityRooms} bookings={bookings} closures={closures} academicData={academicData} academicSchema={academicSchema} timetableSelection={timetableSelection} timetableLoading={timetableLoading} entries={timetableEntries} bookingsLoading={bookingsLoading} bookingsError={bookingsError} closuresError={closuresError} timeZone={safeTimeZone(policy.timezone)} onScheduleQuery={queryTimetable} onNavigate={monitorNavigate} />}
      {page === 'academic' && isAdmin && <AcademicManagement available={academicSchema.available} schemaMissing={academicSchema.schemaMissing} schemaError={academicSchema.error} academicData={academicData} rooms={rooms} entries={timetableEntries} onRefresh={loadData} onToast={setToast} />}
      {page === 'admin' && isAdmin && <AdminConsole rooms={rooms} bookings={bookings} requests={bookingRequests} closures={closures} onRefresh={loadData} onToast={setToast} />}
      {page === 'rooms-admin' && isAdmin && <><RoomManagement rooms={rooms} closures={closures} onRefresh={loadData} onToast={setToast} /><RoomClassificationPanel rooms={rooms} available={academicSchema.available} schemaError={academicSchema.error} onRefresh={loadData} /></>}
      {page === 'users' && isAdmin && <UsersPermissions role={role} onToast={setToast} onRefresh={loadData} />}
    </main>
    {showBooking && bookingSelection && selectedRoom && <FocusedBookingModal room={selectedRoom} selection={bookingSelection} onClose={() => setShowBooking(false)} onSubmit={createBooking} />}
    {toast && <div className="toast">{toast}</div>}
  </div>;
}

function AuthScreen({ mode, setMode, form, setForm, onSubmit, busy, error }) { return <div className="auth-screen"><div className="auth-panel"><div className="brand"><span className="brand-mark">N</span><span>northstar</span></div><div className="auth-copy"><p className="eyebrow">CAMPUS OPERATIONS</p><h1>Make every room<br /><em>work harder.</em></h1><p>One calm place to find, reserve, and activate the spaces your campus depends on.</p></div><div className="auth-note"><span>↗</span><div><strong>Designed for the in-between moments</strong><p>From a last-minute tutorial to a packed week of labs.</p></div></div></div><form className="auth-form" onSubmit={onSubmit}><p className="eyebrow">WELCOME BACK</p><h2>{mode === 'signin' ? 'Sign in to Northstar' : 'Create your account'}</h2><p className="muted">{mode === 'signin' ? 'Your campus, in one view.' : 'Use your campus email to get started.'}</p><label>Email<input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@university.edu" /></label><label>Password<input type="password" minLength="6" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="••••••••" /></label>{error && <div className={error.startsWith('Check') ? 'auth-success' : 'auth-error'}>{error}</div>}<button className="primary-button full" disabled={busy}>{busy ? 'Working…' : mode === 'signin' ? 'Continue →' : 'Create account →'}</button><p className="switch-auth">{mode === 'signin' ? 'New to Northstar?' : 'Already have an account?'} <button type="button" onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}>{mode === 'signin' ? 'Create an account' : 'Sign in'}</button></p></form></div> }





/* eslint-disable-next-line no-unused-vars */
function PeriodBookingPage({ rooms, bookings, closures, allocations, role, policy, mode, setMode, onReserve }) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [selectedPeriods, setSelectedPeriods] = useState([0]);
  const [building, setBuilding] = useState('all');
  const [minCapacity, setMinCapacity] = useState('0');
  const [equipment, setEquipment] = useState('all');
  const [availability, setAvailability] = useState({});
  const [searching, setSearching] = useState(false);
  const periods = Array.from({ length: 7 }, (_, index) => ({ index, start: 9 + index, end: 10 + index, label: `Period ${index + 1}`, time: `${String(9 + index).padStart(2, '0')}:00–${String(10 + index).padStart(2, '0')}:00` }));
  const timeZone = safeTimeZone(policy.timezone);
  const horizonDays = Number.isFinite(Number(policy.normal_horizon_days)) ? Number(policy.normal_horizon_days) : 30;
  const localDate = (value) => { const dateOnly = typeof value === 'string' ? value.match(/^\d{4}-\d{2}-\d{2}/)?.[0] : null; const date = dateOnly ? new Date(`${dateOnly}T12:00:00`) : parseDate(value); return date && isValidDate(date) ? new Intl.DateTimeFormat('en-CA', { timeZone }).format(date) : ''; };
  const interval = selectedPeriods.length ? { start: `${date}T${String(9 + Math.min(...selectedPeriods)).padStart(2, '0')}:00:00`, end: `${date}T${String(10 + Math.max(...selectedPeriods)).padStart(2, '0')}:00:00` } : null;
  const campusParts = new Intl.DateTimeFormat('en-US', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()).reduce((acc, item) => ({ ...acc, [item.type]: item.value }), {});
  const today = localDate(new Date());
  const currentCampusMinutes = Number(campusParts.hour) * 60 + Number(campusParts.minute);
  const isPastPeriod = (period) => date === today && period.end * 60 <= currentCampusMinutes;
  const intervalPast = date === today && selectedPeriods.some((index) => isPastPeriod(periods[index]));
  const overlaps = (aStart, aEnd, bStart, bEnd) => new Date(aStart) < new Date(bEnd) && new Date(aEnd) > new Date(bStart);
  async function searchAvailability() {
    if (!interval || !date) return;
    const startUtc = campusLocalToUtc(date, `${String(9 + Math.min(...selectedPeriods)).padStart(2, '0')}:00`, timeZone);
    const endUtc = campusLocalToUtc(date, `${String(10 + Math.max(...selectedPeriods)).padStart(2, '0')}:00`, timeZone);
    if (!startUtc || !endUtc || endUtc <= startUtc) return setAvailability({ error: 'Choose a valid campus-local interval.' });
    setSearching(true);
    const { data, error } = await supabase.rpc('search_room_availability', { p_starts_at: startUtc.toISOString(), p_ends_at: endUtc.toISOString(), p_min_capacity: Number(minCapacity), p_required_equipment: equipment === 'all' ? [] : [equipment], p_building: building === 'all' ? null : building, p_booking_type: mode });
    setSearching(false);
    if (error) return setAvailability({ error: error.message });
    setAvailability(Object.fromEntries((data || []).map((item) => [item.room_id, item])));
  }
  const statusFor = (room) => {
    const authoritative = availability[room.id];
    if (authoritative) return [authoritative.availability_status === 'available' ? 'Available for selected period' : authoritative.reason, authoritative.availability_status === 'available'];
    if (room.is_active === false || room.operational_status === 'retired') return ['Unavailable', false];
    if (!interval) return ['Select a period', false];
    if (closures.some((item) => item.room_id === room.id && overlaps(interval.start, interval.end, item.starts_at, item.ends_at))) return ['Closed', false];
    if (bookings.some((item) => item.room_id === room.id && ['confirmed', 'checked_in'].includes(item.status) && overlaps(interval.start, interval.end, item.starts_at, item.ends_at))) return ['Reserved', false];
    const allocation = allocations.find((item) => item.room_id === room.id && !item.claimed_booking_id && new Date(item.release_at) > new Date() && overlaps(interval.start, interval.end, item.starts_at, item.ends_at));
    if (allocation && !(mode === 'priority' && role === 'event_organizer')) return ['Priority protected', false];
    if (mode === 'priority' && role !== 'event_organizer') return ['Organizer access required', false];
    return ['Available for selected period', true];
  };
  const buildings = [...new Set(rooms.map((room) => room.building))];
  const equipmentOptions = [...new Set(rooms.flatMap((room) => room.equipment || []))];
  const filtered = rooms.filter((room) => room.is_active !== false && room.operational_status !== 'retired' && (building === 'all' || room.building === building) && room.capacity >= Number(minCapacity) && (equipment === 'all' || room.equipment?.includes(equipment)));
  const eligibleRooms = Object.keys(availability).length && !availability.error ? filtered.filter((room) => statusFor(room)[1]) : filtered;
  const rankedRooms = eligibleRooms.slice().sort((left, right) => { const leftAvailable = statusFor(left)[1] ? 0 : 1; const rightAvailable = statusFor(right)[1] ? 0 : 1; if (leftAvailable !== rightAvailable) return leftAvailable - rightAvailable; const capacityDelta = Math.abs(left.capacity - Number(minCapacity)) - Math.abs(right.capacity - Number(minCapacity)); return capacityDelta || left.code.localeCompare(right.code); });
  const togglePeriod = (index) => setSelectedPeriods((current) => current.includes(index) ? current.filter((item) => item !== index) : [...current, index].sort((a, b) => a - b).every((item, position, list) => position === 0 || item === list[position - 1] + 1) ? [...current, index].sort((a, b) => a - b) : [index]);
  return <section className="page-content"><div className="page-intro"><div><p className="eyebrow">RESERVATION WORKSPACE</p><h2>Book a room.</h2><p>Select a campus-local date and consecutive academic periods before availability is calculated.</p></div><div className="booking-modes" aria-label="Booking type"><button type="button" className={mode === 'normal' ? 'booking-mode active' : 'booking-mode'} onClick={() => setMode('normal')}><strong>Normal booking</strong><span>Instant confirmation during the normal submission window.</span></button><button type="button" className={mode === 'priority' ? 'booking-mode active' : 'booking-mode'} onClick={() => setMode('priority')}><strong>Priority booking</strong><span>For eligible event organizers with a released allocation.</span></button></div></div><div className="booking-controls"><div className="date-shortcuts"><button onClick={() => setDate(today)}>Today</button><button onClick={() => { const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1); setDate(localDate(tomorrow.toISOString())); }}>Tomorrow</button><input aria-label="Reservation date" type="date" min={today} max={new Date(Date.now() + horizonDays * 86400000).toISOString().slice(0, 10)} value={date} onChange={(event) => { setDate(event.target.value); setSelectedPeriods([0]); }} /></div><strong>{date && isValidDate(new Date(`${date}T12:00:00`)) ? formatDate(new Date(`${date}T12:00:00`), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone }) : 'Select a valid date'}</strong><span className="muted">Campus hours: 9:00 AM–4:00 PM · {timeZone}</span></div><div className="period-grid">{periods.map((period) => <button key={period.index} disabled={isPastPeriod(period)} className={`${selectedPeriods.includes(period.index) ? 'selected' : ''} ${isPastPeriod(period) ? 'past' : ''}`} onClick={() => togglePeriod(period.index)}><strong>{period.label}</strong><span>{period.time}</span><small>{isPastPeriod(period) ? 'Elapsed' : selectedPeriods.includes(period.index) ? 'Selected' : 'Select'}</small></button>)}</div><div className="selected-interval">{interval ? <><strong>Selected interval</strong><span>{interval.start.slice(11, 16)}–{interval.end.slice(11, 16)} · {selectedPeriods.length} consecutive period{selectedPeriods.length === 1 ? '' : 's'}</span><button className="text-button" onClick={searchAvailability} disabled={searching || intervalPast}>{searching ? 'Checking…' : 'Check authoritative availability'}</button></> : 'Select at least one period.'}</div>{intervalPast && <p className="form-error">This interval has already elapsed in {timeZone}. Choose the next available period.</p>}{availability.error && <p className="form-error">Availability could not be checked: {availability.error}</p>}<div className="filter-row booking-filters"><select value={building} onChange={(event) => setBuilding(event.target.value)}><option value="all">All buildings</option>{buildings.map((item) => <option key={item}>{item}</option>)}</select><select value={minCapacity} onChange={(event) => setMinCapacity(event.target.value)}><option value="0">Any capacity</option><option value="20">20+ seats</option><option value="40">40+ seats</option></select><select value={equipment} onChange={(event) => setEquipment(event.target.value)}><option value="all">Any equipment</option>{equipmentOptions.map((item) => <option key={item}>{item}</option>)}</select></div><div className="room-grid all-rooms">{rankedRooms.length ? rankedRooms.map((room, index) => { const [status, canBook] = statusFor(room); return <article className="room-card room-0" key={room.id}><div className="room-card-top"><span className="room-code">{room.code}</span><span className={`available ${canBook ? '' : 'busy'}`}><i /> {status}</span></div><h3>{room.name}</h3><p>{room.building} · Floor {room.floor}</p><div className="room-meta"><span>♙ {room.capacity} seats</span><span>⌁ {room.equipment?.join(' · ') || 'Flexible space'}</span></div><p className="muted">{date} · {interval ? `${interval.start.slice(11, 16)}–${interval.end.slice(11, 16)}` : 'Choose a period'}</p><button disabled={!canBook} onClick={() => onReserve(room, { date, start: interval.start.slice(11, 16), end: interval.end.slice(11, 16) })}>{mode === 'priority' && role === 'event_organizer' ? 'Claim priority room' : 'Choose this room'} <span>→</span></button></article>; }) : <div className="empty-state"><h3>No rooms match this selection.</h3><p>Try another building, capacity, or equipment filter.</p></div>}</div></section> }

const CAMPUS_PERIODS = Array.from({ length: 7 }, (_, index) => ({ index, label: `Period ${index + 1}`, start: 9 + index, end: 10 + index, time: `${String(9 + index).padStart(2, '0')}:00–${String(10 + index).padStart(2, '0')}:00` }));

export function BookingWorkspace(props) {
  return <ResourceBookingWorkspace {...props} safeTimeZone={safeTimeZone} getBookingWindowStatus={getBookingWindowStatus} />;
}

/* eslint-disable-next-line no-unused-vars */
function LegacyBookingWorkspace({ rooms, academicData, academicSchema, bookings, timetableEntries = [], closures, allocations, role, policy, mode, setMode, preferredRoom, initialDate, onReserve }) {
  const timeZone = safeTimeZone(policy.timezone);
  const campusNow = new Date();
  const localParts = campusParts(campusNow, timeZone);
  const campusDate = `${localParts.year}-${localParts.month}-${localParts.day}`;
  const [bookingDate, setBookingDate] = useState(initialDate || campusDate);
  const [startPeriod, setStartPeriod] = useState(0);
  const [duration, setDuration] = useState(1);
  const [building, setBuilding] = useState('all');
  const [capacity, setCapacity] = useState('');
  const [equipment, setEquipment] = useState('all');
  const [availability, setAvailability] = useState(null);
  const searchRequest = useRef(0);
  const matchingTerms = (academicData.terms || []).filter((term) => bookingDate >= term.starts_on && bookingDate <= term.ends_on);
  const bookingTerm = matchingTerms.length === 1 ? matchingTerms[0] : null;
  const periods = (academicData.periods || []).filter((period) => period.term_id === bookingTerm?.id && period.is_active).slice().sort((a, b) => Number(a.period_number) - Number(b.period_number)).map((period, index) => ({ index, label: period.display_name || `Period ${period.period_number}`, start: period.starts_at, end: period.ends_at, time: `${String(period.starts_at).slice(0, 5)}–${String(period.ends_at).slice(0, 5)}` }));
  const dateValue = parseDate(`${bookingDate}T12:00:00`);
  const dateLabel = dateValue ? formatDate(dateValue, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone }) : 'Choose a booking day';
  const selectedPeriods = periods.slice(startPeriod, startPeriod + duration);
  const startTime = selectedPeriods[0]?.start || '';
  const endTime = selectedPeriods[selectedPeriods.length - 1]?.end || '';
  const targetStart = campusLocalToUtc(bookingDate, startTime, timeZone);
  const targetEnd = campusLocalToUtc(bookingDate, endTime, timeZone);
  const windowState = getBookingWindowStatus(mode, new Date(), timeZone, bookingDate, policy);
  const isOpen = windowState.status === 'OPEN' && (mode === 'normal' ? role !== 'blocked' : role === 'event_organizer' || role === 'admin');
  const buildings = [...new Set(rooms.map((room) => room.building))];
  const equipmentOptions = [...new Set(rooms.flatMap((room) => room.equipment || []))];
  const runSearch = async () => {
    const requestId = ++searchRequest.current;
    setAvailability(null);
    if (!isOpen) return;
    if (!bookingTerm || !academicSchema.available || academicSchema.academicDataError || !targetStart || !targetEnd || targetEnd <= targetStart || selectedPeriods.length !== duration) {
      setAvailability({ error: 'An applicable term, academic data and canonical periods are required to establish availability.', rooms: [] });
      return;
    }
    const [reservationResult, timetableResult] = await Promise.all([
      supabase.rpc('search_room_availability', { p_starts_at: targetStart.toISOString(), p_ends_at: targetEnd.toISOString(), p_min_capacity: Number(capacity) || 0, p_required_equipment: equipment === 'all' ? [] : [equipment], p_building: building === 'all' ? null : building, p_booking_type: mode }),
      loadTimetableEntries(bookingTerm.id, campusDay(bookingDate)),
    ]);
    if (requestId !== searchRequest.current) return;
    if (reservationResult.error || timetableResult.error) {
      setAvailability({ error: 'Reservation or timetable data could not be loaded.', rooms: [] });
      return;
    }
    const evaluated = (reservationResult.data || []).map((item) => {
      const room = rooms.find((candidate) => candidate.id === item.room_id);
      const result = resourceAvailability({ room, start: startTime, end: endTime, entries: timetableResult.data || [], completeness: academicData.completeness || [], termId: bookingTerm.id, reservationResult: item });
      return { ...item, result };
    });
    setAvailability({ error: null, rooms: evaluated.filter((item) => item.result.suitable), unknown: evaluated.some((item) => item.result.status === 'unknown'), contradictory: evaluated.some((item) => item.result.contradictions.length) });
  };
  // Search is tied to this filter snapshot; cleanup prevents stale responses.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { runSearch(); return () => { searchRequest.current += 1; }; }, [mode, bookingDate, startPeriod, duration, building, capacity, equipment, isOpen, academicData, academicSchema, rooms]);
  const availabilityFailed = Boolean(availability?.error);
  const eligible = availabilityFailed ? [] : (availability?.rooms || []).slice().sort((left, right) => preferredRoom?.id === left.room_id ? -1 : preferredRoom?.id === right.room_id ? 1 : 0);
  const maxDuration = periods.length - startPeriod;
  return <section className="page-content"><div className="booking-heading"><div><h2>{mode === 'normal' ? 'Normal booking' : 'Priority booking'}</h2><p>{mode === 'normal' ? 'Same-day room reservations.' : 'Next-day reservations for eligible event organizers.'}</p><div className="booking-window-badge" role="status" aria-live="polite"><span className={`status-dot ${windowState.status.toLowerCase().replace(' ', '-')}`} /><strong>{windowState.status === 'OPEN' ? 'Open' : windowState.status}</strong><span>· {windowState.message}</span></div></div><div className="booking-tabs" role="tablist"><button className={mode === 'normal' ? 'active' : ''} onClick={() => setMode('normal')} role="tab" aria-selected={mode === 'normal'}>Normal</button><button className={mode === 'priority' ? 'active' : ''} onClick={() => setMode('priority')} role="tab" aria-selected={mode === 'priority'}>Priority</button></div></div>{availabilityFailed ? <div className="availability-error" role="alert"><strong>Could not load room availability.</strong><span>{availability.error}</span><button type="button" onClick={runSearch}>Retry</button></div> : null}{mode === 'priority' && role !== 'event_organizer' && role !== 'admin' && <p className="booking-notice">Priority booking is limited to authorized event organizers.</p>}{!isOpen ? <div className="window-closed"><p>{mode === 'priority' && role !== 'event_organizer' && role !== 'admin' ? 'Priority reservations require an authorized event organizer or admin role.' : mode === 'priority' && windowState.nextOpenDate ? `Next priority opening: ${windowState.nextOpenDate} at ${String(Math.floor(windowState.open / 60)).padStart(2, '0')}:${String(windowState.open % 60).padStart(2, '0')} ${windowState.zoneLabel}.` : windowState.status === 'NOT OPEN' ? 'Return when the booking window opens.' : 'Select a booking day with an active reservation window.'}</p></div> : <><div className="booking-search"><label>Booking day<input type="date" value={bookingDate} min={mode === 'normal' ? campusDate : campusDate} onChange={(event) => setBookingDate(event.target.value)} /></label><label>Starting period<select value={startPeriod} onChange={(event) => setStartPeriod(Number(event.target.value))}>{periods.map((period) => <option key={period.index} value={period.index}>{period.label} · {period.time}</option>)}</select></label><label>Consecutive periods<select value={duration} onChange={(event) => setDuration(Number(event.target.value))}>{[1, 2, 3].filter((value) => value <= maxDuration).map((value) => <option key={value} value={value}>{value} period{value === 1 ? '' : 's'}</option>)}</select></label><label>Minimum capacity <span className="optional">Optional</span><input type="number" min="1" placeholder="Any" value={capacity} onChange={(event) => setCapacity(event.target.value)} /></label><label>Equipment <span className="optional">Optional</span><select value={equipment} onChange={(event) => setEquipment(event.target.value)}><option value="all">Any equipment</option>{equipmentOptions.map((item) => <option key={item}>{item}</option>)}</select></label><label>Building <span className="optional">Optional</span><select value={building} onChange={(event) => setBuilding(event.target.value)}><option value="all">All buildings</option>{buildings.map((item) => <option key={item}>{item}</option>)}</select></label></div><div className="selection-summary"><strong>{dateLabel}</strong><span>{periods[startPeriod]?.label} through {periods[startPeriod + duration - 1]?.label} · {startTime}–{endTime}</span></div>{availability?.error && <div className="form-error">Availability could not be checked. Adjust the request and try again.</div>}{availability?.unknown && <p className="booking-notice" role="status">Some rooms have unknown availability because their timetable or reservation evidence is incomplete; they are not counted as eligible.</p>}{availability?.contradictory && <p className="booking-notice" role="alert">The reservation search and other availability evidence disagree for one or more rooms. Those rooms are not counted as eligible.</p>}<div className="eligible-heading"><div><p className="eyebrow">ELIGIBLE ROOMS</p><h3>{eligible.length} room{eligible.length === 1 ? '' : 's'} qualify for the full block</h3></div><span className="muted">Timetable and reservation search · final confirmation requires server validation</span></div><div className="room-grid all-rooms">{eligible.length ? eligible.map((item, index) => <article className="room-card" key={item.room_id}><div className="room-card-top"><span className="room-code">{item.code}</span><span className="available"><i /> Operational</span></div><h3>{item.name}</h3><p>{item.building} · Floor {item.floor}</p><div className="room-meta"><span>♙ {item.capacity} seats</span><span>⌁ {item.equipment?.join(' · ') || 'Flexible space'}</span></div><button disabled={mode === 'priority' && role !== 'event_organizer' && role !== 'admin'} onClick={() => onReserve({ id: item.room_id, ...item }, { date: bookingDate, start: startTime, end: endTime, duration, startPeriod, mode })}>Reserve this room <span>→</span></button></article>) : <div className="empty-state"><h3>No eligible rooms for this block.</h3><p>Adjust the starting period, duration, capacity, equipment, or building filters.</p></div>}</div></>}</section>;
}

function RoomCard({ room, onReserve, onInspect, index, bookings = [], period }) { const periodBooking = bookings.find((booking) => { if (booking.room_id !== room.id || !['confirmed', 'checked_in'].includes(booking.status)) return false; const start = new Date(booking.starts_at); const end = new Date(booking.ends_at); return start.getHours() <= period.start && end.getHours() >= period.end; }); const unavailable = room.is_active === false || room.operational_status === 'retired'; const open = !unavailable && !periodBooking; return <article className={`room-card compact-room room-${index}`}><button type="button" className="room-card-main" onClick={() => onInspect(room)}><div className="room-card-top"><div><span className="room-code">{room.code}</span><h3>{room.name}</h3></div><span className={open ? 'room-state' : 'room-state busy'}><i /> {unavailable ? 'Unavailable' : open ? 'Free' : 'Occupied'}</span></div><p>{room.building} · Floor {room.floor} · {room.capacity} seats</p><small>{room.equipment?.slice(0, 2).join(' · ') || 'No equipment listed'}</small>{periodBooking && <div className="room-occupancy"><strong>{periodBooking.title || 'Scheduled class'}</strong><span>{periodBooking.purpose || 'Occupied during this period.'}</span></div>}</button>{open && <button className="room-book-action" onClick={() => onReserve(room)}>Book this room →</button>}</article> }
/* eslint-disable-next-line no-unused-vars */
function Rooms({ rooms, bookings, onReserve, onNavigate }) { const [period, setPeriod] = useState(''); const [inspectedRoom, setInspectedRoom] = useState(null); const [building, setBuilding] = useState('all'); const [floor, setFloor] = useState(''); const [equipment, setEquipment] = useState('all'); const buildings = [...new Set(rooms.map((room) => room.building).filter(Boolean))]; const floors = [...new Set(rooms.map((room) => room.floor).filter((value) => value !== null && value !== undefined))].sort((a, b) => a - b); const equipmentOptions = [...new Set(rooms.flatMap((room) => room.equipment || []))].sort(); const selectedPeriod = CAMPUS_PERIODS.find((item) => item.index === Number(period)) || null; const visibleRooms = rooms.filter((room) => room.is_active !== false && room.operational_status !== 'retired' && (!building || building === 'all' || room.building === building) && (!floor || String(room.floor) === floor) && (equipment === 'all' || (room.equipment || []).includes(equipment))); return <section className="page-content"><div className="page-intro discovery-intro"><div><p className="eyebrow">ROOM DIRECTORY</p><h2>Find a room.</h2><p>Use any combination of timetable period, block, floor, or equipment. Results include free and occupied rooms.</p></div></div><div className="room-search-controls timetable-room-filters"><label>Period<select aria-label="Filter by period" value={period} onChange={(event) => setPeriod(event.target.value)}><option value="">Any period</option>{CAMPUS_PERIODS.map((item) => <option key={item.index} value={item.index}>{item.label} · {item.time}</option>)}</select></label><label>Block<select aria-label="Filter by block" value={building} onChange={(event) => setBuilding(event.target.value)}><option value="all">All blocks</option>{buildings.map((item) => <option key={item} value={item}>{item}</option>)}</select></label><label>Floor<select aria-label="Filter by floor" value={floor} onChange={(event) => setFloor(event.target.value)}><option value="">All floors</option>{floors.map((item) => <option key={item} value={item}>Floor {item}</option>)}</select></label><label>Equipment<select aria-label="Filter by equipment" value={equipment} onChange={(event) => setEquipment(event.target.value)}><option value="all">Any equipment</option>{equipmentOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label></div><div className="room-grid all-rooms">{visibleRooms.length ? visibleRooms.map((room, i) => <RoomCard room={room} period={selectedPeriod || CAMPUS_PERIODS[0]} bookings={bookings} key={room.id} index={i % 4} onReserve={onReserve} onInspect={setInspectedRoom} />) : <div className="empty-state"><h3>No rooms match those filters.</h3><p>Clear one filter to broaden the results.</p></div>}</div>{inspectedRoom && <div className="room-detail-panel"><div><p className="eyebrow">ROOM DETAILS</p><h3>{inspectedRoom.code} · {inspectedRoom.name}</h3><p>{inspectedRoom.building} · Floor {inspectedRoom.floor} · {inspectedRoom.capacity} seats</p></div><button type="button" className="close-button" onClick={() => setInspectedRoom(null)}>×</button><div className="room-detail-content">{(() => { const booking = bookings.find((item) => item.room_id === inspectedRoom.id && ['confirmed', 'checked_in'].includes(item.status) && new Date(item.starts_at).getHours() <= (selectedPeriod || CAMPUS_PERIODS[0]).start && new Date(item.ends_at).getHours() >= (selectedPeriod || CAMPUS_PERIODS[0]).end); return booking ? <><strong>{booking.title || 'Scheduled class'}</strong><span>{booking.purpose || 'Occupied during the selected period.'}</span><small>Booking details are shown from the current timetable data.</small></> : <><strong>Free during {(selectedPeriod || CAMPUS_PERIODS[0]).label}</strong><span>No active reservation was found for this room and period.</span></>; })()}</div></div>}<div className="tip-banner"><div><strong>Need to reserve a free room?</strong><p>Open Book a room to choose the date and submit an availability-checked reservation.</p></div><button onClick={() => onNavigate('book')}>Book a room →</button></div></section> }
/* eslint-disable-next-line no-unused-vars */
function Timetable({ rooms, bookings, entries = [] }) { const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']; const periods = [...new Map(entries.map((entry) => [entry.period, entry])).values()].sort((a, b) => Number(a.period) - Number(b.period)); return <section className="page-content"><div className="page-intro"><div><p className="eyebrow">CONFLICT-AWARE PLANNING</p><h2>Weekly timetable.</h2><p>Recurring teaching commitments from the campus timetable.</p></div><span className="pill mint">LIVE DATA</span></div>{periods.length ? <div className="timetable"><div className="time-head">Period · time</div>{days.map((day) => <div className="day-head" key={day}>{day}</div>)}{periods.map((period) => <React.Fragment key={period.period}><div className="time-cell">Period {period.period}<br />{String(period.starts_at).slice(0, 5)}–{String(period.ends_at).slice(0, 5)}</div>{days.map((day, dayIndex) => { const entry = entries.find((item) => Number(item.day_of_week) === dayIndex + 1 && Number(item.period) === Number(period.period)); const room = entry && rooms.find((item) => item.id === entry.room_id); return <div className={entry ? 'slot occupied' : 'slot'} key={`${day}-${period.period}`}><small>{entry ? `${entry.subject} · ${room?.code || 'Room'}` : 'No class recorded'}</small></div>; })}</React.Fragment>)}</div> : <div className="empty-state"><h3>No timetable entries are available.</h3><p>Empty periods are not evidence that a room is free. Use Find a room to check live availability.</p></div>}<div className="utilization-card"><div className="card-heading"><div><p className="eyebrow">YOUR RESERVATIONS</p><h3>Personal booking schedule</h3></div></div>{bookings.length ? bookings.map((booking) => <ScheduleRow key={booking.id} booking={booking} room={rooms.find((room) => room.id === booking.room_id)} />) : <p className="muted">You have no reservation records to show.</p>}</div><div className="logic-note"><span>⌁</span><div><strong>How conflicts are prevented</strong><p>Availability and reservations are validated by Supabase; this timetable is a view of recurring teaching entries only.</p></div></div></section> }

function ScheduleRow({ booking, room }) { return <div className="schedule-row"><span className="schedule-time">{new Date(booking.starts_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span><span className="schedule-line" /><div><strong>{booking.title}</strong><p>{room?.code} · {room?.name}</p></div><span className={`status ${booking.status}`}>{booking.status.replace('_', ' ')}</span></div> }

function AdminConsole({ rooms, bookings, requests, closures, onRefresh, onToast }) { const [reason, setReason] = useState(''); const [closure, setClosure] = useState({ room_id: rooms[0]?.id || '', starts_at: '', ends_at: '' }); const pending = requests.filter((request) => request.status === 'pending'); async function decide(request, status) { const { error } = await supabase.rpc('approve_booking_request', { p_request_id: request.id, p_decision: status, p_reason: reason.trim() || null }); if (error) { const messages = { room_conflict: 'Approval rejected: the room window is no longer available.', room_closed: 'Approval rejected: the room is closed during that window.', timetable_conflict: 'Approval rejected: a class is scheduled in that room.', room_unavailable: 'Approval rejected: the room is not operational.', invalid_window: 'Approval rejected: the requested time has passed or is invalid.', request_already_decided: 'This request was already decided.' }; return onToast(messages[error.message] || 'Could not update this request.'); } onToast(`Request ${status}.`); setReason(''); onRefresh(); } async function addClosure(event) { event.preventDefault(); if (!closure.room_id || !closure.starts_at || !closure.ends_at) return onToast('Select a room, start, and end time.'); if (new Date(closure.ends_at) <= new Date(closure.starts_at)) return onToast('Closure end must be after the start.'); const user = (await supabase.auth.getUser()).data.user; const { error } = await supabase.from('room_closures').insert({ room_id: closure.room_id, starts_at: new Date(closure.starts_at).toISOString(), ends_at: new Date(closure.ends_at).toISOString(), reason: reason.trim() || 'Temporary closure', created_by: user?.id }); if (error) return onToast('Could not close that room window.'); onToast('Room closure added.'); setReason(''); onRefresh(); } return <section className="page-content"><div className="page-intro"><div><p className="eyebrow">ADMIN CONSOLE</p><h2>Keep campus moving.</h2><p>Review exceptional access, protect room windows, and leave an accountable trail.</p></div><span className="pill mint">ROLE · ADMIN</span></div><div className="metric-grid"><div className="metric-card"><span>Pending requests</span><strong>{pending.length}</strong><small>Need a decision</small></div><div className="metric-card"><span>Active bookings</span><strong>{bookings.filter((b) => ['confirmed', 'checked_in'].includes(b.status)).length}</strong><small>Across all spaces</small></div><div className="metric-card"><span>Room closures</span><strong>{closures.length}</strong><small>Scheduled windows</small></div></div><div className="admin-grid"><div className="utilization-card"><div className="card-heading"><div><p className="eyebrow">APPROVAL QUEUE</p><h3>Exceptional requests</h3></div></div>{pending.length ? pending.map((request) => <article className="admin-request" key={request.id}><div><strong>{request.title}</strong><p>{request.category} · {rooms.find((room) => room.id === request.room_id)?.code || 'Room'} · {new Date(request.starts_at).toLocaleString()}</p><small>{request.purpose}</small></div><div className="admin-actions"><button className="text-button" onClick={() => decide(request, 'approved')}>Approve</button><button className="cancel-button" onClick={() => decide(request, 'rejected')}>Reject</button></div></article>) : <div className="empty-row"><div><strong>Queue is clear.</strong><p>No exceptional requests need review.</p></div></div>}</div><form className="utilization-card" onSubmit={addClosure}><div className="card-heading"><div><p className="eyebrow">ROOM OPERATIONS</p><h3>Close a room window</h3></div></div><label>Room<select value={closure.room_id} onChange={(e) => setClosure({ ...closure, room_id: e.target.value })}>{rooms.map((room) => <option key={room.id} value={room.id}>{room.code} · {room.name}</option>)}</select></label><label>Reason<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Maintenance or event setup" /></label><div className="form-grid"><label>Starts<input type="datetime-local" required value={closure.starts_at} onChange={(e) => setClosure({ ...closure, starts_at: e.target.value })} /></label><label>Ends<input type="datetime-local" required value={closure.ends_at} onChange={(e) => setClosure({ ...closure, ends_at: e.target.value })} /></label></div><button className="primary-button full">Add closure</button></form></div></section> }

function RoomManagement({ rooms, closures, onRefresh, onToast }) { const [form, setForm] = useState({ code: '', name: '', building: '', floor: '', capacity: '', equipment: '' }); const [editing, setEditing] = useState(null); async function saveRoom(event) { event.preventDefault(); const code = form.code.trim(); const name = form.name.trim(); const building = form.building.trim(); const floor = Number(form.floor); const capacity = Number(form.capacity); if (!code || !name || !building || !Number.isInteger(floor) || floor < 0 || !Number.isInteger(capacity) || capacity <= 0) return onToast('Enter a room code, name, building, non-negative floor, and positive capacity.'); const payload = { code, name, building, floor, capacity, equipment: form.equipment.split(',').map((item) => item.trim()).filter(Boolean) }; const query = editing ? supabase.from('rooms').update(payload).eq('id', editing) : supabase.from('rooms').insert(payload); const { error } = await query; if (error) return onToast('Room could not be saved.'); onToast(editing ? 'Room updated.' : 'Room added.'); setEditing(null); setForm({ code: '', name: '', building: '', floor: '', capacity: '', equipment: '' }); onRefresh(); } async function toggleRoom(room) { const { error } = await supabase.from('rooms').update({ is_active: room.is_active === false }).eq('id', room.id); if (error) return onToast('Room status could not be changed.'); onToast(room.is_active === false ? 'Room reactivated.' : 'Room deactivated.'); onRefresh(); } async function removeClosure(id) { const { error } = await supabase.from('room_closures').delete().eq('id', id); if (error) return onToast('Closure could not be removed.'); onToast('Closure removed.'); onRefresh(); } return <section className="page-content"><div className="page-intro"><div><p className="eyebrow">ADMIN INVENTORY</p><h2>Room management.</h2><p>Add, edit, deactivate, and protect spaces without conflating inventory with reservations.</p></div><span className="pill mint">LIVE DATA</span></div><div className="admin-grid"><form className="utilization-card" onSubmit={saveRoom}><div className="card-heading"><div><p className="eyebrow">ROOM INVENTORY</p><h3>{editing ? 'Edit room' : 'Add room'}</h3></div></div><div className="form-grid"><label>Code<input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></label><label>Name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label><label>Building<input required value={form.building} onChange={(e) => setForm({ ...form, building: e.target.value })} /></label><label>Floor<input type="number" min="0" required value={form.floor} onChange={(e) => setForm({ ...form, floor: e.target.value })} /></label><label>Capacity<input type="number" min="1" required value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} /></label><label>Equipment<input value={form.equipment} onChange={(e) => setForm({ ...form, equipment: e.target.value })} placeholder="Projector, Whiteboard" /></label></div><button className="primary-button full">{editing ? 'Save changes' : 'Add room'}</button>{editing && <button type="button" className="text-button full" onClick={() => { setEditing(null); setForm({ code: '', name: '', building: '', floor: '', capacity: '', equipment: '' }); }}>Cancel edit</button>}</form><div className="utilization-card"><div className="card-heading"><div><p className="eyebrow">ROOMS</p><h3>{rooms.length} spaces</h3></div></div>{rooms.map((room) => <div className="admin-request" key={room.id}><div><strong>{room.code} · {room.name}</strong><p>{room.building} · {room.capacity} seats · {room.is_active === false ? 'Inactive' : room.operational_status || 'Available'}</p></div><div className="admin-actions"><button className="text-button" onClick={() => { setEditing(room.id); setForm({ code: room.code, name: room.name, building: room.building, floor: room.floor, capacity: room.capacity, equipment: (room.equipment || []).join(', ') }); }}>Edit</button><button className="cancel-button" onClick={() => toggleRoom(room)}>{room.is_active === false ? 'Reactivate' : 'Deactivate'}</button></div></div>)}</div></div><div className="utilization-card"><div className="card-heading"><div><p className="eyebrow">CLOSURES</p><h3>Scheduled room closures</h3></div></div>{closures.length ? closures.map((closure) => <div className="admin-request" key={closure.id}><div><strong>{rooms.find((room) => room.id === closure.room_id)?.code || 'Room'}</strong><p>{closure.reason} · {new Date(closure.starts_at).toLocaleString()} – {new Date(closure.ends_at).toLocaleString()}</p></div><button className="cancel-button" onClick={() => removeClosure(closure.id)}>Remove</button></div>) : <p className="muted">No scheduled closures.</p>}</div></section> }

function UsersPermissions({ role, onToast, onRefresh }) { const [userId, setUserId] = useState(''); const [nextRole, setNextRole] = useState('user'); async function assignRole(event) { event.preventDefault(); if (!userId.trim()) return onToast('Enter an existing Auth user ID.'); const user = (await supabase.auth.getUser()).data.user; const { error } = await supabase.from('user_roles').upsert({ user_id: userId.trim(), role: nextRole, granted_by: user?.id }, { onConflict: 'user_id' }); if (error) return onToast('Role change rejected by database policy.'); const { error: auditError } = await supabase.from('admin_audit_events').insert({ actor_id: user?.id, action: 'assign_role', entity_type: 'user_role', entity_id: userId.trim(), details: { role: nextRole } }); onToast(auditError ? `Role assigned: ${nextRole}, but the audit event could not be recorded.` : `Role assigned: ${nextRole}.`); setUserId(''); onRefresh(); } return <section className="page-content"><div className="page-intro"><div><p className="eyebrow">IDENTITY & ACCESS</p><h2>Users & permissions.</h2><p>Roles are stored in Supabase and protected by RLS; editable metadata and email domains never grant access.</p></div><span className="pill mint">CURRENT · {role}</span></div><div className="admin-grid"><div className="utilization-card"><div className="card-heading"><div><p className="eyebrow">ROLE MODEL</p><h3>Explicit permissions</h3></div></div>{[['user', 'Normal bookings and personal cancellations'], ['event_organizer', 'Eligible priority allocations and event requests'], ['admin', 'Operational decisions and role management']].map(([name, description]) => <div className="empty-row" key={name}><div><strong>{name}</strong><p>{description}</p></div></div>)}</div><form className="utilization-card" onSubmit={assignRole}><div className="card-heading"><div><p className="eyebrow">AUTHORIZED ASSIGNMENT</p><h3>Assign an existing account</h3></div></div><p className="muted">Only an administrator approved by the database policy can write this record. Use the Supabase Auth user UUID; no account is created here.</p><label>User ID<input required value={userId} onChange={(e) => setUserId(e.target.value)} placeholder="Existing Auth UUID" /></label><label>Role<select value={nextRole} onChange={(e) => setNextRole(e.target.value)}><option value="user">User</option><option value="event_organizer">Event organizer</option><option value="admin">Administrator</option></select></label><button className="primary-button full">Assign role</button></form></div></section> }

/* eslint-disable-next-line no-unused-vars */
function BookingModal({ rooms, selectedRoom, selection, initialCategory = 'normal', onClose, onSubmit }) { const [form, setForm] = useState({ room: selectedRoom?.id || rooms[0]?.id, title: '', purpose: '', category: initialCategory, date: selection?.date || new Date().toISOString().slice(0, 10), start: selection?.start || '09:00', end: selection?.end || '10:00' }); const room = rooms.find((r) => r.id === form.room); return <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><form className="booking-modal" onSubmit={(e) => { e.preventDefault(); onSubmit(form); }}><div className="modal-heading"><div><p className="eyebrow">NEW RESERVATION</p><h2>Make space for it.</h2></div><button type="button" className="close-button" onClick={onClose}>×</button></div><label>Room<select value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })}>{rooms.map((r) => <option key={r.id} value={r.id}>{r.code} · {r.name}</option>)}</select><small>{room?.capacity} seats · {room?.equipment?.join(' · ')}</small></label><label>Request type<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}><option value="normal">Normal booking</option><option value="special">Special access request</option><option value="event">Event request</option><option value="emergency">Emergency request</option></select></label><label>What is this for?<input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Design review" /></label><label>Purpose<textarea required rows="2" value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} placeholder="Give your teammates a little context..." /></label><div className="form-grid"><label>Date<input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label><label>Starts<input type="time" required value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></label><label>Ends<input type="time" required value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} /></label></div><div className="modal-footer"><span>We’ll check conflicts before confirming.</span><button className="primary-button">Confirm reservation →</button></div></form></div> }

export function FocusedBookingModal({ room, selection, onClose, onSubmit }) {
  const [form, setForm] = useState({ title: '', purpose: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const startLabel = `${selection.start}–${selection.end}`;
  const durationLabel = selection.duration ? `${selection.duration} period${selection.duration === 1 ? '' : 's'}` : 'Custom interval';
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><form className="booking-modal focused-modal" onSubmit={async (event) => { event.preventDefault(); if (submitting) return; if (!form.title.trim() || !form.purpose.trim()) return setError('Add a title and purpose before confirming.'); setSubmitting(true); try { await onSubmit({ ...form, room: room.id, date: selection.date, start: selection.start, end: selection.end, category: selection.mode === 'priority' ? 'event' : 'normal' }); } catch { setError('Could not confirm the reservation. Please try again.'); } finally { setSubmitting(false); } }}><div className="modal-heading"><div><p className="eyebrow">CONFIRM RESERVATION</p><h2>{room.code} · {room.name}</h2></div><button type="button" className="close-button" onClick={onClose}>×</button></div><div className="confirmation-grid"><div><span>Booking day</span><strong>{selection.date}</strong></div><div><span>Schedule</span><strong>{startLabel}</strong><small>Duration: {durationLabel}</small></div></div><p className="muted">{room.building} · Floor {room.floor} · {room.capacity} seats · {room.equipment?.join(' · ') || 'Flexible space'}</p><label>What is this for?<input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. Design review" /></label><label>Purpose / reason<textarea required rows="3" value={form.purpose} onChange={(event) => setForm({ ...form, purpose: event.target.value })} placeholder="Give your teammates context..." /></label>{error && <div className="form-error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Back</button><button className="primary-button" type="submit" disabled={submitting}>{submitting ? 'Confirming with the database…' : `Confirm ${selection.mode === 'priority' ? 'priority' : 'normal'} booking →`}</button></div></form></div>;
}

export { campusLocalToUtc, getBookingWindowStatus, isValidDate, safeTimeZone };
export default App;
