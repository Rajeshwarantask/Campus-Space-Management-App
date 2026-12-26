import React, { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './lib/supabase';
import { useAuth } from './hooks/useAuth';
import { LoadingScreen } from './components/ui/AppStates';
import { AuthScreen } from './components/AuthScreen';
import { AppShell } from './components/shell/AppShell';
import { buildNavigation, tabsForPage } from './components/shell/navigation';
import { Button, Dialog, Field, PageHead } from './components/ui';
import { CircleAlert } from 'lucide-react';
import { isPastInterval } from './domain/timetable';
import { campusLocalToUtc } from './domain/roomAvailability';
import CampusAvailability from './components/CampusAvailability';
import ResourceBookingWorkspace from './components/BookingWorkspace';
import PlanningWorkspace from './components/PlanningWorkspace';
import Monitor from './components/Monitor';
import AcademicManagement, { AcademicTimetableView, RoomClassificationPanel } from './components/AcademicManagement';
import Reservations from './components/Reservations';
import TeacherWorkspace from './components/TeacherWorkspace';
import StudentWorkspace from './components/StudentWorkspace';
import HodWorkspace from './components/HodWorkspace';
import AccountRestricted from './components/AccountRestricted';
import AdminOverview from './components/admin/AdminOverview';
import PeopleManagement from './components/people/PeopleManagement';
import { bookingEligibility, resolveFacultyIdentity } from './domain/teacherWorkspace';
import { studentWorkspaceAccess } from './domain/studentWorkspace';
import { hodWorkspaceAccess, resolveDepartmentScope, resolveHodIdentity } from './domain/hodWorkspace';
import { resolveDepartmentMembership } from './domain/academicStructure';
import { activeDestination, canAccessPage, destinationTarget, resolveRoleProfile } from './domain/roleCapabilities';
import { categoryForBookingPage } from './domain/resourceCategories';
import { emptyAcademicData, fetchAllRows, loadAcademicData, loadOwnFacultyProfile, loadRoomsWithCategory, loadTimetableEntries } from './services/academicService';
const isValidDate = (value) => value instanceof Date && !Number.isNaN(value.getTime());
const DEFAULT_CAMPUS_TIMEZONE = 'Asia/Kolkata';
const safeTimeZone = (value) => { try { new Intl.DateTimeFormat('en-US', { timeZone: value || DEFAULT_CAMPUS_TIMEZONE }); return value || DEFAULT_CAMPUS_TIMEZONE; } catch { return DEFAULT_CAMPUS_TIMEZONE; } };
const campusParts = (value, timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false }).formatToParts(value).reduce((acc, item) => ({ ...acc, [item.type]: item.value }), {});
const dateKey = (value) => `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
const shiftDate = (value, days) => { const result = new Date(`${value}T12:00:00Z`); result.setUTCDate(result.getUTCDate() + days); return dateKey(result); };
const campusDay = (value) => new Date(`${value}T12:00:00Z`).getUTCDay() || 7;
const nextOperatingDate = (value, operatingDays) => { let candidate = value; for (let index = 0; index < 8; index += 1) { if (operatingDays.includes(campusDay(candidate))) return candidate; candidate = shiftDate(candidate, 1); } return value; };
const minutesFor = (time = '00:00:00') => { const [hours, minutes] = time.split(':').map(Number); return hours * 60 + minutes; };
const getBookingWindowStatus = (mode, now, timeZone = DEFAULT_CAMPUS_TIMEZONE, selectedDate, policy = {}) => { const local = campusParts(now, safeTimeZone(timeZone)); const today = `${local.year}-${local.month}-${local.day}`; const currentMinutes = Number(local.hour) * 60 + Number(local.minute); const selected = selectedDate || today; const operatingDays = policy.operating_days || [1, 2, 3, 4, 5]; const open = mode === 'normal' ? minutesFor(policy.normal_submission_open_time || '09:00') : 9 * 60; const close = mode === 'normal' ? minutesFor(policy.normal_submission_close_time || '14:00') : 16 * 60; const requestedWindowDate = mode === 'normal' ? selected : shiftDate(selected, -1); const validTarget = operatingDays.includes(campusDay(selected)); const activeDate = mode === 'normal' ? nextOperatingDate(today, operatingDays) : requestedWindowDate; const isActiveDate = requestedWindowDate === today && validTarget; let status = 'CLOSED'; if (isActiveDate && currentMinutes < open) status = 'NOT OPEN'; if (isActiveDate && currentMinutes >= open && currentMinutes < close) status = 'OPEN'; let nextOpenDate = activeDate; if (status === 'CLOSED' || !isActiveDate) { nextOpenDate = mode === 'normal' ? nextOperatingDate(currentMinutes >= close && operatingDays.includes(campusDay(today)) ? shiftDate(today, 1) : today, operatingDays) : nextOperatingDate(shiftDate(today, 1), operatingDays); if (mode === 'priority' && selected !== shiftDate(nextOpenDate, 1)) nextOpenDate = shiftDate(selected, -1); } const transition = (status === 'NOT OPEN' || (status === 'CLOSED' && nextOpenDate >= today)) ? campusLocalToUtc(nextOpenDate, `${String(Math.floor(open / 60)).padStart(2, '0')}:${String(open % 60).padStart(2, '0')}`, safeTimeZone(timeZone)) : null; const countdownMs = transition && transition > now ? transition.getTime() - now.getTime() : null; const zoneLabel = safeTimeZone(timeZone) === 'Asia/Kolkata' ? 'IST' : safeTimeZone(timeZone); const openingLabel = nextOpenDate === today ? 'today' : new Intl.DateTimeFormat('en-US', { timeZone: safeTimeZone(timeZone), weekday: 'long' }).format(transition || now); const message = status === 'OPEN' ? `Closes at ${String(Math.floor(close / 60)).padStart(2, '0')}:${String(close % 60).padStart(2, '0')} ${zoneLabel}` : status === 'NOT OPEN' ? `Opens ${openingLabel} at ${String(Math.floor(open / 60)).padStart(2, '0')}:${String(open % 60).padStart(2, '0')} ${zoneLabel}` : mode === 'priority' ? 'Priority reservations are closed for this booking day.' : `Next opening ${openingLabel} at ${String(Math.floor(open / 60)).padStart(2, '0')}:${String(open % 60).padStart(2, '0')} ${zoneLabel}`; return { status, today, selected, isTargetDay: isActiveDate, countdownMs, message, zoneLabel, open, close, nextOpenDate }; };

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
  const [authMode, setAuthMode] = useState('student');
  const [authForm, setAuthForm] = useState({ identifier: '', departmentCode: '', email: '', password: '' });
  const [loginDepartments, setLoginDepartments] = useState([]);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [roleResolved, setRoleResolved] = useState(false);
  const [ownStaffProfile, setOwnStaffProfile] = useState(null);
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
    const resolvedRole = roleResult.error ? null : roleResult.data;
    const managesPeople = resolvedRole === 'admin' || resolvedRole === 'hod';
    const academicResult = await loadAcademicData(managesPeople, session?.user?.id || null, managesPeople);
    if (resolvedRole === 'faculty' && session?.user?.id) {
      const ownProfile = await loadOwnFacultyProfile(session.user.id);
      setOwnStaffProfile(ownProfile.data || null);
    } else {
      setOwnStaffProfile(null);
    }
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
    setRoleResolved(true);
    setRequestsError(requestsResult.error ? 'Your approval requests could not be loaded.' : '');
    if (!requestsResult.error) setBookingRequests(requestsResult.data || []);
    if (!closuresResult.error) setClosures(closuresResult.data || []);
    setClosuresError(closuresResult.error ? 'Closure records could not be loaded.' : '');
    if (!allocationsResult.error) setAllocations(allocationsResult.data || []);
    if (!policyResult.error && policyResult.data) setPolicy(policyResult.data);
    setBookingsLoading(false);
  }, [queryTimetable, session?.user?.id]);

  useEffect(() => {
    if (!session) return;
    loadData();
  }, [session, loadData]);

  // A different signed-in account must never inherit the previous account's workspace page or
  // role workspace tab (for example a student page left open before a teacher signs in).
  useEffect(() => {
    setPage('overview');
    setTeacherSection('overview');
    setStudentSection('overview');
    setHodSection('overview');
    setShowBooking(false);
    setTimetableContext(null);
    setSearchContext(null);
    setRoleResolved(false);
    setRoleVerified(false);
    setRole('unassigned');
    setOwnStaffProfile(null);
    setBookings([]);
    setBookingRequests([]);
    if (!session) {
      setAuthForm({ identifier: '', departmentCode: '', email: '', password: '' });
      setAuthError('');
      setAuthMode('student');
    }
  }, [session]);

  useEffect(() => {
    if (session) return undefined;
    let active = true;
    supabase.rpc('public_login_departments').then(({ data, error }) => {
      if (active && !error && Array.isArray(data)) setLoginDepartments(data);
    }).catch(() => {});
    return () => { active = false; };
  }, [session]);

  async function authenticate(event) {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError('');
    if (authMode === 'administrator') {
      const { error } = await supabase.auth.signInWithPassword({ email: authForm.email.trim(), password: authForm.password });
      if (error) {
        const message = error.message.toLowerCase();
        if (message.includes('invalid login credentials') || message.includes('invalid email or password')) setAuthError('Invalid email or password.');
        else if (message.includes('email not confirmed')) setAuthError('This institutional account is not confirmed yet. Contact your administrator.');
        else if (message.includes('rate limit')) setAuthError('Too many attempts. Try again in a few minutes.');
        else setAuthError('Authentication could not be completed. Please try again.');
      }
    } else {
      const body = {
        mode: authMode === 'student' ? 'student' : 'faculty',
        identifier: authForm.identifier.trim(),
        departmentCode: authMode === 'student' ? authForm.departmentCode : undefined,
        password: authForm.password,
      };
      const { data, error } = await supabase.functions.invoke('identifier-sign-in', { body });
      if (error || !data?.access_token) {
        let code = '';
        try { code = (await error?.context?.json())?.error || ''; } catch { code = ''; }
        if (code === 'Choose your department.') setAuthError('Choose your department.');
        else if (code.startsWith('Too many sign-in attempts')) setAuthError('Too many sign-in attempts. Try again in a few minutes.');
        else setAuthError('Invalid identifier or password.');
      } else {
        const { error: sessionError } = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
        if (sessionError) setAuthError('Authentication could not be completed. Please try again.');
      }
    }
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
    const roomId = form.room;
    if (form.category === 'event' && role === 'admin' && bookingMode === 'priority') {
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
      const messages = { room_conflict: 'Someone just booked this room. Try another time.', priority_protected: 'That priority window is protected until its release deadline.', room_closed: 'That room is closed for the selected window.', outside_horizon: 'Choose a date within the booking horizon.', outside_operating_days: 'Reservations are only accepted on campus operating days.', outside_academic_hours: 'Choose periods inside the campus academic day.', timetable_conflict: 'A class is scheduled in that room during the selected periods.', invalid_duration: 'Choose a duration within the configured booking limits.', booking_not_authorized: 'Your account is not permitted to submit reservations.' };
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
  if (!session) return <AuthScreen mode={authMode} setMode={(next) => { setAuthMode(next); setAuthError(''); }} form={authForm} setForm={setAuthForm} departments={loginDepartments} onSubmit={authenticate} busy={authBusy} error={authError} />;
  if (!roleResolved) return <LoadingScreen />;

  const activeBookings = bookings.filter((b) => b.status !== 'cancelled');
  const isAdmin = role === 'admin';
  const facultyIdentity = resolveFacultyIdentity({ userId: session.user.id, academicData, academicSchema });
  const studentAccess = studentWorkspaceAccess({ role, roleVerified, facultyStatus: facultyIdentity.status });
  // HOD identity stays fail-closed: an authoritative assignment row and its department record are
  // both required. When the structure tables are not deployed the assignment list is simply empty.
  const hodIdentity = resolveHodIdentity({
    userId: session.user.id,
    role,
    roleVerified,
    academicData,
    departmentAssignments: academicData.departmentAssignments || [],
    departments: academicData.departments || [],
  });
  const hodScope = resolveDepartmentScope({
    identity: hodIdentity,
    departmentMembership: resolveDepartmentMembership({
      departmentId: hodIdentity.departmentId,
      facultyProfiles: academicData.facultyProfiles || [],
      sections: academicData.sections || [],
    }),
  });
  const hodAccess = hodWorkspaceAccess({ role, roleVerified, identity: hodIdentity });
  const booking = bookingEligibility({ role, roleVerified });
  // The single authoritative role from current_role() decides navigation and capabilities.
  const roleProfile = resolveRoleProfile({ role, roleVerified, bookingAllowed: booking.allowed });
  const navigation = buildNavigation({ profile: roleProfile });
  if (roleProfile.restricted) {
    const restrictedName = session.user.user_metadata?.display_name || '';
    return (
      <AccountRestricted
        role={role}
        name={restrictedName}
        email={session.user.email}
        reason={roleProfile.restrictedReason}
        onSignOut={signOut}
      />
    );
  }
  // The role's own overview becomes the landing surface; shared destinations lead into it.
  const roleLanding = roleProfile.overviewTarget;
  const landing = page === 'overview' && roleLanding.page !== 'overview';
  const currentPage = landing ? roleLanding.page : page;
  const currentTeacherSection = landing && roleLanding.page === 'teacher' ? 'overview' : teacherSection;
  const currentStudentSection = landing && roleLanding.page === 'student' ? 'overview' : studentSection;
  const currentHodSection = landing && roleLanding.page === 'hod' ? 'overview' : hodSection;
  const currentSection = currentPage === 'teacher' ? currentTeacherSection
    : currentPage === 'student' ? currentStudentSection
      : currentPage === 'hod' ? currentHodSection : '';
  const activeNav = activeDestination(roleProfile, currentPage, currentSection);
  // Choosing an internal workspace tab while the role overview is the landing surface promotes
  // the workspace page to the stored page so later tab changes are not overridden by the landing.
  const changeTeacherSection = (next) => { setTeacherSection(next); if (landing && roleLanding.page === 'teacher') setPage('teacher'); };
  const changeStudentSection = (next) => { setStudentSection(next); if (landing && roleLanding.page === 'student') setPage('student'); };
  const changeHodSection = (next) => { setHodSection(next); if (landing && roleLanding.page === 'hod') setPage('hod'); };
  const openDestination = (destinationId) => {
    if (destinationId === 'teacher') {
      if (facultyIdentity.status !== 'verified') return;
      setTeacherSection('overview');
      setPage('teacher');
      return;
    }
    if (destinationId === 'student') {
      if (!studentAccess.allowed) return;
      setStudentSection('overview');
      setPage('student');
      return;
    }
    if (destinationId === 'hod') {
      if (!hodAccess.allowed) return;
      setHodSection('overview');
      setPage('hod');
      return;
    }
    const target = destinationTarget(roleProfile, destinationId);
    if (!target) return;
    if (destinationId === 'timetable') setTimetableContext(null);
    if (destinationId === 'search') setSearchContext(null);
    if (target.section) {
      if (target.page === 'teacher') setTeacherSection(target.section);
      if (target.page === 'student') setStudentSection(target.section);
      if (target.page === 'hod') setHodSection(target.section);
    }
    setPage(target.page);
  };
  const openTab = (tabId) => {
    if (tabId === 'timetable') setTimetableContext(null);
    if (['rooms', 'classrooms', 'labs', 'halls', 'faculty', 'students'].includes(tabId)) setSearchContext(null);
    setPage(tabId);
  };
  // Category tabs narrow the bookable inventory; if a campus has not classified its rooms yet
  // the tab still opens with the full inventory rather than an empty result.
  const roomsInCategory = (category) => {
    const matching = rooms.filter((room) => room.category === category);
    return matching.length ? matching : rooms;
  };
  const monitorNavigate = (nextPage, context) => { if (nextPage === 'rooms') setSearchContext(context || null); if (nextPage === 'timetable') setTimetableContext(context || null); setPage(nextPage); };
  const hodOpenTimetable = (context) => { if (context?.termId) queryTimetable(context.termId, context.dayOfWeek || 1); setTimetableContext(context || null); setPage('timetable'); };
  const openAvailabilityReservation = (room, selection) => { setSelectedRoom(room); setBookingSelection(selection); setPreferredBookingDate(selection.date); setBookingMode('normal'); setPage('book'); };
  const directoryFaculty = (academicData.facultyProfiles || []).find((person) => person.id === session.user.id);
  const accountName = roleProfile.id === 'admin'
    ? (session.user.user_metadata?.display_name || 'Institution Administrator')
    : roleProfile.id === 'student'
      ? (academicData.studentProfile?.display_name || 'Student')
      : (ownStaffProfile?.display_name || facultyIdentity.displayName || hodIdentity.displayName || 'Faculty member');
  const accountIdentifier = roleProfile.id === 'student'
    ? (academicData.studentProfile?.registration_number || '')
    : roleProfile.id === 'admin'
      ? ''
      : (ownStaffProfile?.staff_identifier || directoryFaculty?.staff_identifier || '');

  return (
    <AppShell
      navigation={navigation}
      page={currentPage}
      activeNav={activeNav}
      counts={{ bookings: activeBookings.length }}
      tabs={tabsForPage(currentPage)}
      activeTab={currentPage}
      onNavigate={openDestination}
      onTabChange={openTab}
      account={{ name: accountName, identifier: accountIdentifier, email: session.user.email || '', role: roleProfile.id }}
      onSignOut={signOut}
      alert={dataError}
      onRetry={loadData}
      toast={toast}
    >
      {(currentPage === 'book' || currentPage === 'book-labs' || currentPage === 'book-halls') && canAccessPage(roleProfile, currentPage) && <BookingWorkspace rooms={roomsInCategory(categoryForBookingPage(currentPage))} academicData={academicData} academicSchema={academicSchema} bookings={activeBookings} timetableEntries={timetableEntries} closures={closures} allocations={allocations} role={role} policy={policy} mode={bookingMode} setMode={setBookingMode} preferredRoom={selectedRoom} initialCategory={categoryForBookingPage(currentPage)} initialDate={preferredBookingDate} initialSelection={bookingSelection} onReserve={(room, selection) => { setSelectedRoom(room); setBookingSelection(selection); setShowBooking(true); }} />}
      {currentPage === 'overview' && roleProfile.id === 'admin' && <AdminOverview academicData={academicData} academicSchema={academicSchema} rooms={rooms} bookings={bookings} requests={bookingRequests} onNavigate={monitorNavigate} />}
      {currentPage === 'overview' && roleProfile.id !== 'admin' && <Monitor rooms={availabilityRooms} bookings={bookings} closures={closures} academicData={academicData} academicSchema={academicSchema} timetableSelection={timetableSelection} timetableLoading={timetableLoading} entries={timetableEntries} bookingsLoading={bookingsLoading} bookingsError={bookingsError} closuresError={closuresError} timeZone={safeTimeZone(policy.timezone)} onScheduleQuery={queryTimetable} onNavigate={monitorNavigate} />}
      {currentPage === 'plan' && canAccessPage(roleProfile, currentPage) && <PlanningWorkspace rooms={availabilityRooms} bookings={activeBookings} closures={closures} academicData={academicData} academicSchema={academicSchema} timeZone={safeTimeZone(policy.timezone)} onReservationSearch={searchReservationAvailability} onReserve={openAvailabilityReservation} />}

      {['rooms', 'classrooms', 'labs', 'halls', 'faculty', 'students'].includes(currentPage) && canAccessPage(roleProfile, currentPage) && <CampusAvailability initialContext={searchContext} view={currentPage} rooms={availabilityRooms} entries={timetableEntries} bookings={activeBookings} closures={closures} academicData={academicData} academicSchema={academicSchema} timetableLoading={timetableLoading} timetableSelection={timetableSelection} timeZone={safeTimeZone(policy.timezone)} onScheduleQuery={queryTimetable} onReservationSearch={searchReservationAvailability} onReserve={openAvailabilityReservation} onViewChange={(nextPage, context) => { if (nextPage === 'timetable') setTimetableContext(context || null); setPage(nextPage); }} />}
      {currentPage === 'bookings' && canAccessPage(roleProfile, currentPage) && <Reservations bookings={bookings} requests={bookingRequests} rooms={rooms} userId={session.user.id} loading={bookingsLoading} error={bookingsError} requestsError={requestsError} timeZone={safeTimeZone(policy.timezone)} onRefresh={loadData} onCancel={cancelBooking} onCheckIn={checkIn} />}
      {currentPage === 'teacher' && canAccessPage(roleProfile, 'teacher') && <TeacherWorkspace session={session} identity={facultyIdentity} role={role} roleVerified={roleVerified} rooms={rooms} availabilityRooms={availabilityRooms} bookings={bookings} bookingRequests={bookingRequests} closures={closures} closuresError={closuresError} requestsError={requestsError} bookingsLoading={bookingsLoading} bookingsError={bookingsError} academicData={academicData} academicSchema={academicSchema} timeZone={safeTimeZone(policy.timezone)} policy={policy} timetableEntries={timetableEntries} timetableSelection={timetableSelection} timetableLoading={timetableLoading} mode={bookingMode} setMode={setBookingMode} safeTimeZone={safeTimeZone} getBookingWindowStatus={getBookingWindowStatus} section={currentTeacherSection} onSectionChange={changeTeacherSection} onScheduleQuery={queryTimetable} onReservationSearch={searchReservationAvailability} onReserve={(room, selection) => { setSelectedRoom(room); setBookingSelection(selection); setShowBooking(true); }} onCancel={cancelBooking} onCheckIn={checkIn} onRefresh={loadData} onBookingsRefresh={loadData} onNavigatePage={(nextPage, context) => { if (nextPage === 'rooms') setSearchContext(context || null); setPage(nextPage); }} onOpenSectionTimetable={(context) => { if (context?.termId) queryTimetable(context.termId, context.dayOfWeek || 1); setTimetableContext(context || null); setPage('timetable'); }} />}
      {currentPage === 'student' && studentAccess.allowed && <StudentWorkspace session={session} rooms={rooms} availabilityRooms={availabilityRooms} bookings={bookings} closures={closures} academicData={academicData} academicSchema={academicSchema} timeZone={safeTimeZone(policy.timezone)} timetableEntries={timetableEntries} timetableSelection={timetableSelection} timetableLoading={timetableLoading} section={currentStudentSection} onSectionChange={changeStudentSection} onScheduleQuery={queryTimetable} onReservationSearch={searchReservationAvailability} onOpenSectionTimetable={(context) => { if (context?.termId) queryTimetable(context.termId, context.dayOfWeek || 1); setTimetableContext(context || null); setPage('timetable'); }} onRefresh={loadData} />}
      {currentPage === 'hod' && canAccessPage(roleProfile, 'hod') && <HodWorkspace session={session} identity={hodIdentity} departmentScope={hodScope} rooms={rooms} availabilityRooms={availabilityRooms} bookings={bookings} closures={closures} closuresError={closuresError} bookingsLoading={bookingsLoading} bookingsError={bookingsError} academicData={academicData} academicSchema={academicSchema} timeZone={safeTimeZone(policy.timezone)} timetableEntries={timetableEntries} timetableSelection={timetableSelection} timetableLoading={timetableLoading} section={currentHodSection} onSectionChange={changeHodSection} onScheduleQuery={queryTimetable} onReservationSearch={searchReservationAvailability} onOpenTimetable={hodOpenTimetable} onNavigatePage={monitorNavigate} onRefresh={loadData} onToast={setToast} />}
      {currentPage === 'timetable' && canAccessPage(roleProfile, currentPage) && <AcademicTimetableView rooms={rooms} bookings={activeBookings} entries={timetableEntries} academicData={academicData} academicSchema={academicSchema} timetableSelection={timetableSelection} timetableLoading={timetableLoading} initialContext={timetableContext} onScheduleQuery={queryTimetable} />}
      {currentPage === 'analytics' && canAccessPage(roleProfile, currentPage) && <Monitor analytics rooms={availabilityRooms} bookings={bookings} closures={closures} academicData={academicData} academicSchema={academicSchema} timetableSelection={timetableSelection} timetableLoading={timetableLoading} entries={timetableEntries} bookingsLoading={bookingsLoading} bookingsError={bookingsError} closuresError={closuresError} timeZone={safeTimeZone(policy.timezone)} onScheduleQuery={queryTimetable} onNavigate={monitorNavigate} />}
      {currentPage === 'academic' && isAdmin && <AcademicManagement available={academicSchema.available} schemaMissing={academicSchema.schemaMissing} schemaError={academicSchema.error} academicData={academicData} rooms={rooms} entries={timetableEntries} onRefresh={loadData} onToast={setToast} />}
      {currentPage === 'admin' && isAdmin && <AdminConsole rooms={rooms} bookings={bookings} requests={bookingRequests} closures={closures} onRefresh={loadData} onToast={setToast} />}
      {currentPage === 'rooms-admin' && isAdmin && <><RoomManagement rooms={rooms} closures={closures} onRefresh={loadData} onToast={setToast} /><RoomClassificationPanel rooms={rooms} available={academicSchema.available} schemaError={academicSchema.error} onRefresh={loadData} /></>}
      {currentPage === 'users' && isAdmin && <PeopleManagement academicData={academicData} academicSchema={academicSchema} onToast={setToast} onRefresh={loadData} />}
      {showBooking && bookingSelection && selectedRoom && <FocusedBookingModal room={selectedRoom} selection={bookingSelection} onClose={() => setShowBooking(false)} onSubmit={createBooking} />}
    </AppShell>
  );
}

export function BookingWorkspace(props) {
  return <ResourceBookingWorkspace {...props} safeTimeZone={safeTimeZone} getBookingWindowStatus={getBookingWindowStatus} />;
}

export function AdminConsole({ rooms, bookings, requests, closures, onRefresh, onToast }) { const [reason, setReason] = useState(''); const [closure, setClosure] = useState({ room_id: rooms[0]?.id || '', starts_at: '', ends_at: '' }); const pending = requests.filter((request) => request.status === 'pending'); async function decide(request, status) { const { error } = await supabase.rpc('approve_booking_request', { p_request_id: request.id, p_decision: status, p_reason: reason.trim() || null }); if (error) { const messages = { room_conflict: 'Approval rejected: the room window is no longer available.', room_closed: 'Approval rejected: the room is closed during that window.', timetable_conflict: 'Approval rejected: a class is scheduled in that room.', room_unavailable: 'Approval rejected: the room is not operational.', invalid_window: 'Approval rejected: the requested time has passed or is invalid.', request_already_decided: 'This request was already decided.' }; return onToast(messages[error.message] || 'Could not update this request.'); } onToast(`Request ${status}.`); setReason(''); onRefresh(); } async function addClosure(event) { event.preventDefault(); if (!closure.room_id || !closure.starts_at || !closure.ends_at) return onToast('Select a room, start, and end time.'); if (new Date(closure.ends_at) <= new Date(closure.starts_at)) return onToast('Closure end must be after the start.'); const user = (await supabase.auth.getUser()).data.user; const { error } = await supabase.from('room_closures').insert({ room_id: closure.room_id, starts_at: new Date(closure.starts_at).toISOString(), ends_at: new Date(closure.ends_at).toISOString(), reason: reason.trim() || 'Temporary closure', created_by: user?.id }); if (error) return onToast('Could not close that room window.'); onToast('Room closure added.'); setReason(''); onRefresh(); } return <section className="page-content"><PageHead title="Permissions" actions={<span className="pill mint">Admin</span>} /><div className="metric-grid"><div className="metric-card"><span>Pending requests</span><strong>{pending.length}</strong><small>Need a decision</small></div><div className="metric-card"><span>Active bookings</span><strong>{bookings.filter((b) => ['confirmed', 'checked_in'].includes(b.status)).length}</strong><small>Across all spaces</small></div><div className="metric-card"><span>Room closures</span><strong>{closures.length}</strong><small>Scheduled windows</small></div></div><div className="admin-grid"><div className="utilization-card"><div className="card-heading"><div><p className="eyebrow">APPROVAL QUEUE</p><h3>Exceptional requests</h3></div></div>{pending.length ? pending.map((request) => <article className="admin-request" key={request.id}><div><strong>{request.title}</strong><p>{request.category} · {rooms.find((room) => room.id === request.room_id)?.code || 'Room'} · {new Date(request.starts_at).toLocaleString()}</p><small>{request.purpose}</small></div><div className="admin-actions"><button className="text-button" onClick={() => decide(request, 'approved')}>Approve</button><button className="cancel-button" onClick={() => decide(request, 'rejected')}>Reject</button></div></article>) : <div className="empty-row"><div><strong>Queue is clear.</strong><p>No exceptional requests need review.</p></div></div>}</div><form className="utilization-card" onSubmit={addClosure}><div className="card-heading"><div><p className="eyebrow">ROOM OPERATIONS</p><h3>Close a room window</h3></div></div><label>Room<select value={closure.room_id} onChange={(e) => setClosure({ ...closure, room_id: e.target.value })}>{rooms.map((room) => <option key={room.id} value={room.id}>{room.code} · {room.name}</option>)}</select></label><label>Reason<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Maintenance or event setup" /></label><div className="form-grid"><label>Starts<input type="datetime-local" required value={closure.starts_at} onChange={(e) => setClosure({ ...closure, starts_at: e.target.value })} /></label><label>Ends<input type="datetime-local" required value={closure.ends_at} onChange={(e) => setClosure({ ...closure, ends_at: e.target.value })} /></label></div><button className="primary-button full">Add closure</button></form></div></section> }

export function RoomManagement({ rooms, closures, onRefresh, onToast }) { const [form, setForm] = useState({ code: '', name: '', building: '', floor: '', capacity: '', equipment: '' }); const [editing, setEditing] = useState(null); async function saveRoom(event) { event.preventDefault(); const code = form.code.trim(); const name = form.name.trim(); const building = form.building.trim(); const floor = Number(form.floor); const capacity = Number(form.capacity); if (!code || !name || !building || !Number.isInteger(floor) || floor < 0 || !Number.isInteger(capacity) || capacity <= 0) return onToast('Enter a room code, name, building, non-negative floor, and positive capacity.'); const payload = { code, name, building, floor, capacity, equipment: form.equipment.split(',').map((item) => item.trim()).filter(Boolean) }; const query = editing ? supabase.from('rooms').update(payload).eq('id', editing) : supabase.from('rooms').insert(payload); const { error } = await query; if (error) return onToast('Room could not be saved.'); onToast(editing ? 'Room updated.' : 'Room added.'); setEditing(null); setForm({ code: '', name: '', building: '', floor: '', capacity: '', equipment: '' }); onRefresh(); } async function toggleRoom(room) { const { error } = await supabase.from('rooms').update({ is_active: room.is_active === false }).eq('id', room.id); if (error) return onToast('Room status could not be changed.'); onToast(room.is_active === false ? 'Room reactivated.' : 'Room deactivated.'); onRefresh(); } async function removeClosure(id) { const { error } = await supabase.from('room_closures').delete().eq('id', id); if (error) return onToast('Closure could not be removed.'); onToast('Closure removed.'); onRefresh(); } return <section className="page-content"><PageHead title="Resources" actions={<span className="pill mint">Live data</span>} /><div className="admin-grid"><form className="utilization-card" onSubmit={saveRoom}><div className="card-heading"><div><p className="eyebrow">ROOM INVENTORY</p><h3>{editing ? 'Edit room' : 'Add room'}</h3></div></div><div className="form-grid"><label>Code<input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></label><label>Name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label><label>Building<input required value={form.building} onChange={(e) => setForm({ ...form, building: e.target.value })} /></label><label>Floor<input type="number" min="0" required value={form.floor} onChange={(e) => setForm({ ...form, floor: e.target.value })} /></label><label>Capacity<input type="number" min="1" required value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} /></label><label>Equipment<input value={form.equipment} onChange={(e) => setForm({ ...form, equipment: e.target.value })} placeholder="Projector, Whiteboard" /></label></div><button className="primary-button full">{editing ? 'Save changes' : 'Add room'}</button>{editing && <button type="button" className="text-button full" onClick={() => { setEditing(null); setForm({ code: '', name: '', building: '', floor: '', capacity: '', equipment: '' }); }}>Cancel edit</button>}</form><div className="utilization-card"><div className="card-heading"><div><p className="eyebrow">ROOMS</p><h3>{rooms.length} spaces</h3></div></div>{rooms.map((room) => <div className="admin-request" key={room.id}><div><strong>{room.code} · {room.name}</strong><p>{room.building} · {room.capacity} seats · {room.is_active === false ? 'Inactive' : room.operational_status || 'Available'}</p></div><div className="admin-actions"><button className="text-button" onClick={() => { setEditing(room.id); setForm({ code: room.code, name: room.name, building: room.building, floor: room.floor, capacity: room.capacity, equipment: (room.equipment || []).join(', ') }); }}>Edit</button><button className="cancel-button" onClick={() => toggleRoom(room)}>{room.is_active === false ? 'Reactivate' : 'Deactivate'}</button></div></div>)}</div></div><div className="utilization-card"><div className="card-heading"><div><p className="eyebrow">CLOSURES</p><h3>Scheduled room closures</h3></div></div>{closures.length ? closures.map((closure) => <div className="admin-request" key={closure.id}><div><strong>{rooms.find((room) => room.id === closure.room_id)?.code || 'Room'}</strong><p>{closure.reason} · {new Date(closure.starts_at).toLocaleString()} – {new Date(closure.ends_at).toLocaleString()}</p></div><button className="cancel-button" onClick={() => removeClosure(closure.id)}>Remove</button></div>) : <p className="muted">No scheduled closures.</p>}</div></section> }

// Compatibility export for the standalone preview harness: the legacy free-form role assignment
// console is retired. People management now lives in the role-aware People workspace.
export function UsersPermissions({ onToast, onRefresh }) {
  return <PeopleManagement academicData={{}} academicSchema={{ available: false, error: 'Institutional records are not loaded in this preview.' }} onToast={onToast} onRefresh={onRefresh} />;
}

export function FocusedBookingModal({ room, selection, onClose, onSubmit }) {
  const [form, setForm] = useState({ title: '', purpose: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const startLabel = `${selection.start}–${selection.end}`;
  const durationLabel = selection.duration ? `${selection.duration} period${selection.duration === 1 ? '' : 's'}` : 'Custom interval';
  const bookingType = selection.mode === 'priority' ? 'priority' : 'normal';

  async function submit(event) {
    event.preventDefault();
    if (submitting) return;
    if (!form.title.trim() || !form.purpose.trim()) return setError('Add a title and purpose before confirming.');
    setSubmitting(true);
    try {
      await onSubmit({ ...form, room: room.id, date: selection.date, start: selection.start, end: selection.end, category: selection.mode === 'priority' ? 'event' : 'normal' });
    } catch {
      setError('Could not confirm the reservation. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      eyebrow="Confirm reservation"
      title={`${room.code} · ${room.name}`}
      description={`${room.building} · Floor ${room.floor} · ${room.capacity} seats · ${room.equipment?.join(' · ') || 'Flexible space'}`}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Back</Button>
          <Button type="submit" loading={submitting}>
            {submitting ? 'Confirming with the database…' : `Confirm ${bookingType} booking`}
          </Button>
        </>
      }
    >
      <dl className="dialog-summary">
        <div>
          <dt>Booking day</dt>
          <dd>{selection.date}</dd>
        </div>
        <div>
          <dt>Schedule</dt>
          <dd>
            {startLabel}
            <small>Duration: {durationLabel}</small>
          </dd>
        </div>
      </dl>
      <Field id="reservation-title" label="What is this for?">
        <input className="input" required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. Design review" />
      </Field>
      <Field id="reservation-purpose" label="Purpose / reason">
        <textarea className="textarea" required rows="3" value={form.purpose} onChange={(event) => setForm({ ...form, purpose: event.target.value })} placeholder="Give your teammates context..." />
      </Field>
      {error && (
        <p className="form-error" role="alert">
          <CircleAlert size={16} aria-hidden="true" />
          {error}
        </p>
      )}
    </Dialog>
  );
}

export { campusLocalToUtc, getBookingWindowStatus, isValidDate, safeTimeZone };
export default App;
