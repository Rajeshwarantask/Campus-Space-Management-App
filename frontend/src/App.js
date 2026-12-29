import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './lib/supabase';
import { useAuth } from './hooks/useAuth';
import { LoadingScreen } from './components/ui/AppStates';
import { AuthScreen } from './components/AuthScreen';
import PersonalTools from './components/PersonalTools';
import { AppShell } from './components/shell/AppShell';
import { buildNavigation, tabsForPage } from './components/shell/navigation';
import { Button, Dialog, Field } from './components/ui';
import { CircleAlert } from 'lucide-react';
import { isPastInterval } from './domain/timetable';
import { campusLocalToUtc } from './domain/roomAvailability';
import { DEFAULT_CAMPUS_TIMEZONE, campusDate, getBookingWindowStatus, isValidDate, safeTimeZone, weekdayForDate } from './domain/bookingWindow';
import Meetings, { useMeetings } from './components/Meetings';
import DailyOverview, { PersonalPreview } from './components/DailyOverview';
import CampusAvailability from './components/CampusAvailability';
import ResourceBookingWorkspace from './components/BookingWorkspace';
import Monitor from './components/Monitor';
import Reservations from './components/Reservations';
import RoomDirectory from './components/RoomDirectory';
import AccountRestricted from './components/AccountRestricted';
import { bookingEligibility, resolveFacultyIdentity } from './domain/teacherWorkspace';
import { studentWorkspaceAccess } from './domain/studentWorkspace';
import { hodWorkspaceAccess, resolveDepartmentScope, resolveHodIdentity } from './domain/hodWorkspace';
import { resolveDepartmentMembership } from './domain/academicStructure';
import { activeDestination, canAccessPage, destinationTarget, resolveRoleProfile } from './domain/roleCapabilities';
import { categoryForBookingPage } from './domain/resourceCategories';
import { emptyAcademicData, fetchAllRows, loadAcademicData, loadOwnFacultyProfile, loadRoomsWithCategory, loadTimetableEntries, resetAcademicCache } from './services/academicService';

// Role workspaces and administration screens are split into their own chunks so that, for
// example, a student opening Overview does not download academic management, timetable import
// or department administration code.
const AcademicManagement = lazy(() => import('./components/AcademicManagement'));
const AcademicTimetableView = lazy(() => import('./components/AcademicManagement').then((module) => ({ default: module.AcademicTimetableView })));
const RoomClassificationPanel = lazy(() => import('./components/AcademicManagement').then((module) => ({ default: module.RoomClassificationPanel })));
const TeacherWorkspace = lazy(() => import('./components/TeacherWorkspace'));
const StudentWorkspace = lazy(() => import('./components/StudentWorkspace'));
const HodWorkspace = lazy(() => import('./components/HodWorkspace'));
const AdminOverview = lazy(() => import('./components/admin/AdminOverview'));
const PeopleManagement = lazy(() => import('./components/people/PeopleManagement'));

function App() {
  const { session, loading, signOut } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!session) return <AuthScreen />;

  // Supabase may reissue the same user's session when the tab regains focus.
  // Only a different account should mount a new workspace.
  return <AccountWorkspace key={session.user.id} session={session} signOut={signOut} />;
}

function AccountWorkspace({ session, signOut: endSession }) {
  function signOut() {
    if (window.confirm('Sign out of Northstar?')) return endSession();
  }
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
  const calendar = useMeetings(academicSchema.resourceFeatures && ['meetings', 'overview', 'teacher', 'student', 'hod'].includes(page));
  const [policy, setPolicy] = useState({ timezone: DEFAULT_CAMPUS_TIMEZONE, operating_days: [1, 2, 3, 4, 5], normal_submission_open_time: '09:00:00', normal_submission_close_time: '14:00:00', normal_horizon_days: 30, eligible_roles: ['event_organizer', 'admin'] });

  useEffect(() => { if (toast) { const timer = setTimeout(() => setToast(''), 3200); return () => clearTimeout(timer); } }, [toast]);

  const loadWeek = useCallback(start => supabase.rpc('department_week', { p_start: start }), []);
  const discoverRooms = useCallback((start, end) => supabase.rpc('room_snapshot', {
    p_starts_at: start, p_ends_at: end,
  }), []);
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

  // Reservations, approval requests, closures and priority allocations change on every booking
  // action. Reference data (rooms, roles, policy, academic configuration) is reloaded only on a
  // full refresh so that creating or cancelling a reservation does not re-download static data.
  const refreshOperationalData = useCallback(async () => {
    setBookingsLoading(true);
    const [bookingsResult, requestsResult, closuresResult, allocationsResult] = await Promise.all([
      fetchAllRows(supabase.from('bookings').select('id,room_id,user_id,title,purpose,starts_at,ends_at,status,confirmation_code,checked_in_at,booking_type').order('starts_at', { ascending: true }).order('id')),
      fetchAllRows(supabase.from('booking_requests').select('id,user_id,room_id,title,purpose,category,starts_at,ends_at,status,decision_reason,created_at').order('created_at', { ascending: false }).order('id')),
      fetchAllRows(supabase.from('room_closures').select('id,room_id,reason,starts_at,ends_at').order('starts_at').order('id')),
      fetchAllRows(supabase.from('priority_allocations').select('id,room_id,title,starts_at,ends_at,release_at,claimed_booking_id,eligible_role').order('starts_at').order('id')),
    ]);
    if (!bookingsResult.error) setBookings(bookingsResult.data || []);
    setBookingsError(bookingsResult.error ? 'Reservation records could not be loaded. Please refresh and try again.' : '');
    setRequestsError(requestsResult.error ? 'Your approval requests could not be loaded.' : '');
    if (!requestsResult.error) setBookingRequests(requestsResult.data || []);
    if (!closuresResult.error) setClosures(closuresResult.data || []);
    setClosuresError(closuresResult.error ? 'Closure records could not be loaded.' : '');
    if (!allocationsResult.error) setAllocations(allocationsResult.data || []);
    setBookingsLoading(false);
    return { bookingsResult, requestsResult, closuresResult, allocationsResult };
  }, []);

  const loadData = useCallback(async () => {
    const roleResult = await supabase.rpc('current_role');
    const resolvedRole = roleResult.error ? null : roleResult.data;
    if (!['student', 'faculty', 'hod', 'admin'].includes(resolvedRole)) {
      setRole(resolvedRole || 'unassigned');
      setRoleVerified(Boolean(resolvedRole));
      setRoleResolved(true);
      return;
    }
    const [roomsResult, policyResult, operational] = await Promise.all([
      loadRoomsWithCategory(),
      supabase.from('booking_policies').select('timezone,operating_days,normal_submission_open_time,normal_submission_close_time,normal_horizon_days,eligible_roles').eq('id', true).single(),
      refreshOperationalData(),
    ]);
    const { bookingsResult, requestsResult, closuresResult, allocationsResult } = operational;
    const managesPeople = resolvedRole === 'admin' || resolvedRole === 'hod';
    const academicResult = await loadAcademicData(managesPeople, session?.user?.id || null, managesPeople);
    if (resolvedRole === 'faculty' && session?.user?.id) {
      const ownProfile = await loadOwnFacultyProfile(session.user.id);
      setOwnStaffProfile(ownProfile.data || null);
    } else {
      setOwnStaffProfile(null);
    }
    const academicQueryFailure = (academicResult.failed || []).length > 0;
    const source = academicResult.data || emptyAcademicData();
    const userId = session.user.id;
    const heads = (source.departmentAssignments || []).filter(row => row.is_active);
    const department = resolvedRole === 'hod' ? resolveHodIdentity({
      userId, role: resolvedRole, roleVerified: true, academicData: source,
      departmentAssignments: heads, departments: source.departments,
    }).departmentId : null;
    const loadedAcademicData = {
      ...source,
      sections: resolvedRole === 'student' ? (source.sections || []).filter(section =>
        source.studentProfile?.id === userId && section.is_active && source.studentEnrollments?.some(row =>
          row.student_id === userId && row.is_active && row.term_id === section.term_id && row.section_id === section.id)
      ) : resolvedRole === 'hod' ? (source.sections || []).filter(section =>
        Boolean(department) && section.department_id === department
      ) : source.sections,
      facultyProfiles: (source.facultyProfiles || []).filter(person =>
        resolvedRole === 'admin' || (resolvedRole === 'faculty' && person.id === userId) ||
        (resolvedRole === 'hod' && (person.id === userId || (department && person.department_id === department &&
          !heads.some(head => head.hod_user_id === person.id)))))
    };
    setAcademicSchema({
      available: academicResult.available,
      resourceFeatures: Boolean(roomsResult.resourceFeatures),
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
    const initialDay = weekdayForDate(campusDate(new Date(), safeTimeZone(policyResult.data?.timezone || DEFAULT_CAMPUS_TIMEZONE)));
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
    setRoleVerified(!roleResult.error && Boolean(roleResult.data));
    if (!roleResult.error && roleResult.data) setRole(roleResult.data);
    setRoleResolved(true);
    if (!policyResult.error && policyResult.data) setPolicy(policyResult.data);
  }, [queryTimetable, refreshOperationalData, session?.user?.id]);

  useEffect(() => {
    resetAcademicCache();
    loadData();
    return () => { resetAcademicCache(); };
  }, [loadData]);

  const returnAfterReservation = () => setPage('bookings');

  async function createBooking(form) {
    if (!canBook || !eligibleRooms.some(room => room.id === form.room)) {
      return setToast('This account cannot book the selected room.');
    }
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
      setBookings((current) => [...current, data]); setShowBooking(false); setToast(`Priority reservation confirmed · ${data.confirmation_code}`); returnAfterReservation(); await refreshOperationalData(); return;
    }
    if (form.category !== 'normal') {
      const { error } = await supabase.from('booking_requests').insert({ room_id: roomId, user_id: session.user.id, title: form.title.trim(), purpose: form.purpose.trim(), category: form.category, starts_at: start.toISOString(), ends_at: end.toISOString() });
      if (error) return setToast('Could not submit the approval request.');
      setShowBooking(false); setToast('Request submitted for admin review.'); returnAfterReservation(); await refreshOperationalData(); return;
    }
    const collision = bookings.some((b) => b.room_id === roomId && ['confirmed', 'checked_in'].includes(b.status) && new Date(b.starts_at) < end && new Date(b.ends_at) > start);
    if (collision) return setToast('That room is already reserved for this window.');
    if (!session || !roomId) return setToast('Choose a room before confirming.');
    const { data, error } = await supabase.rpc('reserve_booking', { p_room_id: roomId, p_title: form.title.trim(), p_purpose: form.purpose.trim(), p_starts_at: start.toISOString(), p_ends_at: end.toISOString(), p_booking_type: 'normal' });
    if (error || !data?.id) {
      const messages = { incomplete_timetable: 'The timetable is incomplete. Availability cannot be verified.', room_conflict: 'Someone just booked this room. Try another time.', priority_protected: 'That priority window is protected until its release deadline.', room_closed: 'That room is closed for the selected window.', outside_horizon: 'Choose a date within the booking horizon.', outside_operating_days: 'Reservations are only accepted on campus operating days.', outside_academic_hours: 'Choose periods inside the campus academic day.', timetable_conflict: 'A class is scheduled in that room during the selected periods.', invalid_duration: 'Choose a duration within the configured booking limits.', booking_not_authorized: 'Your account is not permitted to submit reservations.' };
      return setToast(messages[error?.message] || 'Could not create the reservation.');
    }
    setBookings((current) => [...current, data].sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at)));
    setShowBooking(false); setToast(`Reservation confirmed · ${data.confirmation_code}`); returnAfterReservation(); await refreshOperationalData();
  }

  async function cancelBooking(booking) {
    if (!window.confirm(`Cancel the reservation for ${booking.title}?`)) return;
    const { error } = await supabase.rpc('cancel_booking', { p_booking_id: booking.id });
    if (error) return setToast(error.message === 'booking_not_cancellable' ? 'This reservation can no longer be cancelled.' : 'Could not cancel this reservation.');
    setBookings((current) => current.map((b) => b.id === booking.id ? { ...b, status: 'cancelled' } : b)); setToast('Reservation cancelled.'); await refreshOperationalData();
  }

  async function checkIn(code) {
    if (!code.trim()) return setToast('Enter your confirmation code.');
    if (!window.confirm(`Check in for booking ${code.trim()}?`)) return;
    const { data, error } = await supabase.rpc('check_in_booking', { p_code: code.trim() });
    if (error) { const messages = { checkin_not_authorized: 'That code does not belong to your account.', already_checked_in: 'This reservation is already checked in.', booking_not_active: 'This reservation is no longer active.', checkin_outside_window: 'Check-in opens 15 minutes before your reservation and closes when it ends.' }; return setToast(messages[error.message] || 'Check-in could not be completed.'); }
    setBookings((current) => current.map((b) => b.id === data.id ? data : b)); setToast(`Checked in successfully: ${data.confirmation_code}. This does not confirm physical occupancy.`); await refreshOperationalData();
  }

  // Keep booking search inputs stable across session and unrelated UI updates.
  const activeBookings = useMemo(() => bookings.filter(b => b.status !== 'cancelled'), [bookings]);


  if (!roleResolved) return <LoadingScreen />;

  if (roleVerified && role === 'unassigned' && session.user.email_confirmed_at && session.user.email) {
    return <RoomDirectory key={session.user.id} email={session.user.email} onSignOut={signOut} onRefresh={loadData} />;
  }

  const resourceFeatures = academicSchema.resourceFeatures;
  const roomSearch = resourceFeatures ? discoverRooms : searchReservationAvailability;
  const isAdmin = role === 'admin';
  const facultyIdentity = resolveFacultyIdentity({ userId: session.user.id, academicData, academicSchema });
  const directoryFaculty = (academicData.facultyProfiles || []).find((person) => person.id === session.user.id);
  const facultyDepartmentId = facultyIdentity.status === 'verified'
    ? (ownStaffProfile?.department_id || directoryFaculty?.department_id) : null;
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
    departmentMembership: { roomIds: availabilityRooms.filter(room => room.department_id && room.department_id === hodIdentity.departmentId).map(room => room.id), ...resolveDepartmentMembership({
      departmentId: hodIdentity.departmentId,
      facultyProfiles: academicData.facultyProfiles || [],
      sections: academicData.sections || [],
    }) },
  });
  const hodAccess = hodWorkspaceAccess({ role, roleVerified, identity: hodIdentity });
  const booking = bookingEligibility({ role, roleVerified });
  const departmentId = role === 'hod' ? hodIdentity.departmentId : facultyDepartmentId;
  const canBook = booking.allowed && (role === 'admin' || Boolean(departmentId));
  const scopedRooms = ['hod', 'faculty'].includes(role)
    ? availabilityRooms.filter(room => !room.department_id || room.department_id === departmentId)
    : availabilityRooms;
  const eligibleRooms = ['hod', 'faculty'].includes(role)
    ? rooms.filter(room => !room.department_id || room.department_id === departmentId)
    : rooms;
  const matchingRooms = eligibleRooms.filter(room => room.category === categoryForBookingPage(page));
  const bookingRooms = matchingRooms.length ? matchingRooms : eligibleRooms;
  // The single authoritative role from current_role() decides navigation and capabilities.
  const roleProfile = resolveRoleProfile({ role, roleVerified, bookingAllowed: canBook });
  const canViewSearchPage = page => canAccessPage(roleProfile, page) &&
    !(roleProfile.id === 'hod' && !hodAccess.allowed && ['faculty', 'students'].includes(page)) &&
    !(roleProfile.id === 'faculty' && !facultyDepartmentId && page === 'students');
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
  const personalPages = ['meetings', 'note', 'reminder', 'profile'];
  const personal = resourceFeatures && personalPages.includes(currentPage);
  const activeNav = personal ? currentPage : activeDestination(roleProfile, currentPage, currentSection);
  // Choosing an internal workspace tab while the role overview is the landing surface promotes
  // the workspace page to the stored page so later tab changes are not overridden by the landing.
  const changeTeacherSection = (next) => { setTeacherSection(next); if (landing && roleLanding.page === 'teacher') setPage('teacher'); };
  const changeStudentSection = (next) => { setStudentSection(next); if (landing && roleLanding.page === 'student') setPage('student'); };
  const changeHodSection = (next) => { setHodSection(next); if (landing && roleLanding.page === 'hod') setPage('hod'); };
  const openDestination = (destinationId) => {
    if (resourceFeatures && personalPages.includes(destinationId)) {
      setPage(destinationId);
      return;
    }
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
    if (!canViewSearchPage(tabId)) return;
    if (tabId === 'timetable') setTimetableContext(null);
    if (['rooms', 'classrooms', 'labs', 'halls', 'faculty', 'students'].includes(tabId)) setSearchContext(null);
    setPage(tabId);
  };
  const monitorNavigate = (nextPage, context) => { if (nextPage === 'rooms') setSearchContext(context || null); if (nextPage === 'timetable') setTimetableContext(context || null); setPage(nextPage); };
  const hodOpenTimetable = (context) => { if (context?.termId) queryTimetable(context.termId, context.dayOfWeek || 1); setTimetableContext(context || null); setPage('timetable'); };
  const openAvailabilityReservation = (room, selection) => { setSelectedRoom(room); setBookingSelection(selection); setPreferredBookingDate(selection.date); setBookingMode('normal'); setPage(room.category === 'laboratory' ? 'book-labs' : room.category === 'seminar_hall' ? 'book-halls' : 'book'); };
  const institutionalName = roleProfile.id === 'admin' ? ''
    : roleProfile.id === 'student' ? academicData.studentProfile?.display_name
      : ownStaffProfile?.display_name || facultyIdentity.displayName || hodIdentity.displayName;
  const fallbackName = roleProfile.id === 'admin' ? 'Institution Administrator'
    : roleProfile.id === 'student' ? 'Student' : 'Faculty member';
  const accountIdentifier = roleProfile.id === 'student'
    ? (academicData.studentProfile?.registration_number || '')
    : roleProfile.id === 'admin'
      ? ''
      : (ownStaffProfile?.staff_identifier || directoryFaculty?.staff_identifier || '');

  const displayName = session.user.user_metadata?.display_name;
  const profileName = (typeof displayName === 'string' && displayName.trim()) || institutionalName || '';
  const account = {
    id: resourceFeatures ? session.user.id : undefined,
    name: profileName || fallbackName,
    profileName,
    identifier: accountIdentifier, email: session.user.email || '', role: roleProfile.id,
    departmentId: ownStaffProfile?.department_id || directoryFaculty?.department_id,
  };
  const timetableDepartmentId = roleProfile.id === 'hod' ? hodIdentity.departmentId || null
    : roleProfile.id === 'faculty' ? facultyDepartmentId : undefined;
  const searchAcademicData = roleProfile.id === 'faculty' && currentPage === 'students'
    ? { ...academicData, sections: (academicData.sections || []).filter(section =>
      facultyDepartmentId && section.department_id === facultyDepartmentId) }
    : academicData;
  return (
    <AppShell
      campusZone={safeTimeZone(policy.timezone)}
      navigation={navigation}
      page={currentPage}
      activeNav={activeNav}
      counts={{ bookings: activeBookings.length }}
      tabs={tabsForPage(currentPage).filter(tab => canViewSearchPage(tab.id))}
      activeTab={currentPage}
      onNavigate={openDestination}
      onTabChange={openTab}
      account={account}
      onSignOut={signOut}
      alert={dataError}
      onRetry={loadData}
      toast={toast}
    >
      {personal && currentPage === 'meetings' && <Meetings canCreate={canBook} role={roleProfile.id} timeZone={safeTimeZone(policy.timezone)} calendar={calendar} />}
      {personal && currentPage !== 'meetings' && <PersonalTools timeZone={safeTimeZone(policy.timezone)} onSignOut={signOut} key={currentPage} kind={currentPage} account={account}
        academicData={academicData} academicSchema={academicSchema} />}
      {currentSection === 'overview' && ['student', 'teacher'].includes(currentPage) &&
        <DailyOverview meetings={calendar.rows} operatingDays={policy.operating_days} academic={academicData} student={currentPage === 'student'} userId={session.user.id}
          facultyId={facultyIdentity.status === 'verified' ? facultyIdentity.facultyId : null}
          rooms={availabilityRooms} bookings={bookings} bookingsReady={!bookingsLoading && !bookingsError}
          timeZone={safeTimeZone(policy.timezone)} />}
      {resourceFeatures && !['admin', 'hod'].includes(roleProfile.id) && (currentSection === 'overview' || currentPage === 'overview') &&
        <PersonalPreview key={session.user.id} userId={session.user.id} open={openDestination} />}
      <Suspense fallback={<section className="page-content" role="status" aria-live="polite">Loading workspace…</section>}>
      {(currentPage === 'book' || currentPage === 'book-labs' || currentPage === 'book-halls') && canAccessPage(roleProfile, currentPage) && <BookingWorkspace key={currentPage} rooms={bookingRooms} academicData={academicData} academicSchema={academicSchema} bookings={activeBookings} timetableEntries={timetableEntries} closures={closures} allocations={allocations} role={role} policy={policy} mode={bookingMode} setMode={setBookingMode} preferredRoom={selectedRoom} initialCategory={categoryForBookingPage(currentPage)} initialDate={preferredBookingDate} initialSelection={bookingSelection} onReserve={(room, selection) => { setSelectedRoom(room); setBookingSelection(selection); setShowBooking(true); }} />}
      {currentPage === 'overview' && roleProfile.id === 'admin' && <AdminOverview upcomingMeetingCount={Array.isArray(calendar.rows) ? calendar.rows.filter(m => Date.parse(m.ends_at) > Date.now()).length : null}
        personalPreview={resourceFeatures && <PersonalPreview key={session.user.id} userId={session.user.id} open={openDestination} />}
        onMeetings={resourceFeatures ? () => openDestination('meetings') : undefined} bookingsError={bookingsError} requestsError={requestsError} academicData={academicData} academicSchema={academicSchema} rooms={rooms} bookings={bookings} requests={bookingRequests} onNavigate={monitorNavigate} />}
      {currentPage === 'overview' && roleProfile.id !== 'admin' && <Monitor rooms={availabilityRooms} bookings={bookings} closures={closures} academicData={academicData} academicSchema={academicSchema} timetableSelection={timetableSelection} timetableLoading={timetableLoading} entries={timetableEntries} bookingsLoading={bookingsLoading} bookingsError={bookingsError} closuresError={closuresError} timeZone={safeTimeZone(policy.timezone)} onScheduleQuery={queryTimetable} onNavigate={monitorNavigate} />}

      {['rooms', 'classrooms', 'labs', 'halls', 'faculty', 'students'].includes(currentPage) && canViewSearchPage(currentPage) && <CampusAvailability initialContext={searchContext} view={currentPage} rooms={scopedRooms} entries={timetableEntries} bookings={activeBookings} closures={closures} academicData={searchAcademicData} academicSchema={academicSchema} timetableLoading={timetableLoading} timetableSelection={timetableSelection} timeZone={safeTimeZone(policy.timezone)} onScheduleQuery={queryTimetable} onReservationSearch={roomSearch} onReserve={canBook ? openAvailabilityReservation : undefined} onViewChange={roleProfile.id !== 'student' ? (nextPage, context) => { if (nextPage === 'timetable') setTimetableContext(context || null); setPage(nextPage); } : undefined} />}
      {currentPage === 'bookings' && canAccessPage(roleProfile, currentPage) && <Reservations bookings={bookings} requests={bookingRequests} rooms={rooms} userId={session.user.id} loading={bookingsLoading} error={bookingsError} requestsError={requestsError} timeZone={safeTimeZone(policy.timezone)} onRefresh={refreshOperationalData} onCancel={cancelBooking} onCheckIn={checkIn} />}
      {currentPage === 'teacher' && canAccessPage(roleProfile, 'teacher') && <TeacherWorkspace session={session} identity={facultyIdentity} role={role} roleVerified={roleVerified} rooms={rooms} availabilityRooms={availabilityRooms} bookings={bookings} bookingRequests={bookingRequests} closures={closures} closuresError={closuresError} requestsError={requestsError} bookingsLoading={bookingsLoading} bookingsError={bookingsError} academicData={academicData} academicSchema={academicSchema} timeZone={safeTimeZone(policy.timezone)} policy={policy} timetableEntries={timetableEntries} timetableSelection={timetableSelection} timetableLoading={timetableLoading} mode={bookingMode} setMode={setBookingMode} safeTimeZone={safeTimeZone} getBookingWindowStatus={getBookingWindowStatus} section={currentTeacherSection} onSectionChange={changeTeacherSection} onScheduleQuery={queryTimetable} onReservationSearch={roomSearch} onReserve={(room, selection) => { setSelectedRoom(room); setBookingSelection(selection); setShowBooking(true); }} onCancel={cancelBooking} onCheckIn={checkIn} onRefresh={loadData} onBookingsRefresh={refreshOperationalData} onNavigatePage={(nextPage, context) => { if (nextPage === 'rooms') setSearchContext(context || null); setPage(nextPage); }} onOpenSectionTimetable={(context) => { if (context?.termId) queryTimetable(context.termId, context.dayOfWeek || 1); setTimetableContext(context || null); setPage('timetable'); }} />}
      {currentPage === 'student' && studentAccess.allowed && <StudentWorkspace session={session} rooms={rooms} availabilityRooms={availabilityRooms} bookings={bookings} closures={closures} academicData={academicData} academicSchema={academicSchema} timeZone={safeTimeZone(policy.timezone)} timetableEntries={timetableEntries} timetableSelection={timetableSelection} timetableLoading={timetableLoading} section={currentStudentSection} onSectionChange={changeStudentSection} onSearchRooms={context => monitorNavigate('rooms', context)} onScheduleQuery={queryTimetable} onReservationSearch={roomSearch} onRefresh={loadData} />}
      {currentPage === 'hod' && canAccessPage(roleProfile, 'hod') && <HodWorkspace personalPreview={resourceFeatures && <PersonalPreview key={session.user.id} userId={session.user.id} open={openDestination} />} operatingDays={policy.operating_days} loadWeek={resourceFeatures ? loadWeek : undefined} session={session} identity={hodIdentity} departmentScope={hodScope} rooms={rooms} availabilityRooms={availabilityRooms} bookings={bookings} closures={closures} closuresError={closuresError} bookingsLoading={bookingsLoading} bookingsError={bookingsError} academicData={academicData} academicSchema={academicSchema} timeZone={safeTimeZone(policy.timezone)} timetableEntries={timetableEntries} timetableSelection={timetableSelection} timetableLoading={timetableLoading} section={currentHodSection} onSectionChange={changeHodSection} onScheduleQuery={queryTimetable} onReservationSearch={roomSearch} onOpenTimetable={hodOpenTimetable} onNavigatePage={monitorNavigate} onRefresh={loadData} onToast={setToast} />}
      {currentPage === 'timetable' && roleProfile.id !== 'student' && canAccessPage(roleProfile, currentPage) && <AcademicTimetableView departmentId={timetableDepartmentId} rooms={rooms}
        bookings={activeBookings.filter(booking => booking.user_id === session.user.id)} entries={timetableEntries} academicData={academicData} academicSchema={academicSchema} timetableSelection={timetableSelection} timetableLoading={timetableLoading} initialContext={timetableContext} onScheduleQuery={queryTimetable} />}
      {currentPage === 'analytics' && canAccessPage(roleProfile, currentPage) && <Monitor analytics rooms={availabilityRooms} bookings={bookings} closures={closures} academicData={academicData} academicSchema={academicSchema} timetableSelection={timetableSelection} timetableLoading={timetableLoading} entries={timetableEntries} bookingsLoading={bookingsLoading} bookingsError={bookingsError} closuresError={closuresError} timeZone={safeTimeZone(policy.timezone)} onScheduleQuery={queryTimetable} onNavigate={monitorNavigate} />}
      {currentPage === 'academic' && isAdmin && <AcademicManagement available={academicSchema.available} schemaMissing={academicSchema.schemaMissing} schemaError={academicSchema.error} academicData={academicData} rooms={rooms} entries={timetableEntries} onRefresh={loadData} onToast={setToast} />}
      {currentPage === 'admin' && isAdmin && <AdminConsole timeZone={safeTimeZone(policy.timezone)} rooms={rooms} bookings={bookings} requests={bookingRequests} closures={closures} onRefresh={loadData} onToast={setToast} />}
      {currentPage === 'rooms-admin' && isAdmin && <><RoomManagement timeZone={safeTimeZone(policy.timezone)} rooms={rooms} closures={closures} onRefresh={loadData} onToast={setToast} /><RoomClassificationPanel departments={academicData.departments} rooms={availabilityRooms} available={academicSchema.available} schemaError={academicSchema.error} onRefresh={loadData} /></>}
      {currentPage === 'users' && isAdmin && <PeopleManagement academicData={academicData} academicSchema={academicSchema} onToast={setToast} onRefresh={loadData} />}
      {showBooking && bookingSelection && selectedRoom && <FocusedBookingModal room={selectedRoom} selection={bookingSelection} onClose={() => setShowBooking(false)} onSubmit={createBooking} />}
      </Suspense>
    </AppShell>
  );
}

export function BookingWorkspace(props) {
  return <ResourceBookingWorkspace {...props} safeTimeZone={safeTimeZone} getBookingWindowStatus={getBookingWindowStatus} />;
}

function ManagementForm({ onSubmit, children, className }) {
  const [saving, setSaving] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    try {
      await onSubmit(() => setSaving(true));
    } finally {
      setSaving(false);
    }
  }
  return <form className={className} onSubmit={submit} aria-busy={saving}>
    <fieldset className="management-fields" disabled={saving}>{children}</fieldset>
  </form>;
}

export function AdminConsole({ timeZone = DEFAULT_CAMPUS_TIMEZONE, rooms, bookings, requests, closures, onRefresh, onToast }) { const [reason, setReason] = useState(''); const [closure, setClosure] = useState({ room_id: rooms[0]?.id || '', starts_at: '', ends_at: '' }); const pending = requests.filter((request) => request.status === 'pending'); async function decide(request, status) {
    if (!window.confirm(`${status === 'approved' ? 'Approve' : 'Reject'} the request for ${request.title}?`)) return;
    const { error } = await supabase.rpc('approve_booking_request', { p_request_id: request.id, p_decision: status, p_reason: null }); if (error) { const messages = { incomplete_timetable: 'The timetable is incomplete. Availability cannot be verified.', room_conflict: 'Approval rejected: the room window is no longer available.', room_closed: 'Approval rejected: the room is closed during that window.', timetable_conflict: 'Approval rejected: a class is scheduled in that room.', room_unavailable: 'Approval rejected: the room is not operational.', invalid_window: 'Approval rejected: the requested time has passed or is invalid.', request_already_decided: 'This request was already decided.' }; return onToast(messages[error.message] || 'Could not update this request.'); } onToast(`Request ${status}.`); onRefresh(); }
  async function addClosure(beginSave) {
    const roomId = closure.room_id || rooms[0]?.id;
    if (!roomId || !closure.starts_at || !closure.ends_at) return onToast('Select a room, start, and end time.');
    const start = campusLocalToUtc(...closure.starts_at.split('T'), timeZone);
    const end = campusLocalToUtc(...closure.ends_at.split('T'), timeZone);
    if (!start || !end) return onToast('Choose valid campus times.');
    if (end <= start) return onToast('Closure end must be after the start.');
    beginSave();
    const { data, error: authError } = await supabase.auth.getUser();
    if (authError || !data?.user) return onToast('Sign in again to schedule a closure.');
    const { error } = await supabase.from('room_closures').insert({
      room_id: roomId, starts_at: start.toISOString(), ends_at: end.toISOString(),
      reason: reason.trim() || 'Temporary closure', created_by: data.user.id,
    });
    if (error) return onToast('Could not close that room window.');
    onToast('Room closure added.');
    setReason('');
    setClosure({ room_id: roomId, starts_at: '', ends_at: '' });
    onRefresh();
  }
  return <section className="page-content"><div className="metric-grid"><div className="metric-card"><span>Pending requests</span><strong>{pending.length}</strong><small>Need a decision</small></div><div className="metric-card"><span>Active bookings</span><strong>{bookings.filter((b) => ['confirmed', 'checked_in'].includes(b.status)).length}</strong><small>Across all spaces</small></div><div className="metric-card"><span>Room closures</span><strong>{closures.length}</strong><small>Scheduled windows</small></div></div><div className="admin-grid"><div className="utilization-card"><div className="card-heading"><div><p className="eyebrow">APPROVAL QUEUE</p><h3>Exceptional requests</h3></div></div>{pending.length ? pending.map((request) => <article className="admin-request" key={request.id}><div><strong>{request.title}</strong><p>{request.category} · {rooms.find((room) => room.id === request.room_id)?.code || 'Room'} · {new Date(request.starts_at).toLocaleString(undefined, { timeZone })}</p><small>{request.purpose}</small></div><div className="admin-actions"><button className="text-button" onClick={() => decide(request, 'approved')}>Approve</button><button className="cancel-button" onClick={() => decide(request, 'rejected')}>Reject</button></div></article>) : <div className="empty-row"><div><strong>Queue is clear.</strong><p>No exceptional requests need review.</p></div></div>}</div><ManagementForm className="utilization-card management-form closure-form" onSubmit={addClosure}><div className="card-heading"><div><p className="eyebrow">ROOM OPERATIONS</p><h3>Close a room window</h3></div></div><label>Room<select value={closure.room_id || rooms[0]?.id || ''} onChange={(e) => setClosure({ ...closure, room_id: e.target.value })}>{rooms.map((room) => <option key={room.id} value={room.id}>{room.code} · {room.name}</option>)}</select></label><label>Reason<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Maintenance or event setup" /></label><div className="form-grid"><label>Starts<input type="datetime-local" required value={closure.starts_at} onChange={(e) => setClosure({ ...closure, starts_at: e.target.value })} /></label><label>Ends<input type="datetime-local" required value={closure.ends_at} onChange={(e) => setClosure({ ...closure, ends_at: e.target.value })} /></label></div><div className="academic-form-actions">
    <button className="primary-button">Add closure</button>
    <button type="button" className="secondary-button" onClick={() => {
      setReason('');
      setClosure({ room_id: rooms[0]?.id || '', starts_at: '', ends_at: '' });
    }}>Cancel</button>
  </div></ManagementForm></div></section> }

export function RoomManagement({ timeZone = DEFAULT_CAMPUS_TIMEZONE, rooms, closures, onRefresh, onToast }) { const [form, setForm] = useState({ code: '', name: '', building: '', floor: '', capacity: '', equipment: '' }); const [editing, setEditing] = useState(null); async function saveRoom(beginSave) { const code = form.code.trim(); const name = form.name.trim(); const building = form.building.trim(); const floor = Number(form.floor); const capacity = Number(form.capacity); if (!code || !name || !building || !Number.isInteger(floor) || floor < 0 || !Number.isInteger(capacity) || capacity <= 0) return onToast('Enter a room code, name, building, non-negative floor, and positive capacity.'); const payload = { code, name, building, floor, capacity, equipment: form.equipment.split(',').map((item) => item.trim()).filter(Boolean) }; beginSave(); const query = editing ? supabase.from('rooms').update(payload).eq('id', editing) : supabase.from('rooms').insert(payload); const { error } = await query; if (error) return onToast('Room could not be saved.'); onToast(editing ? 'Room updated.' : 'Room added.'); setEditing(null); setForm({ code: '', name: '', building: '', floor: '', capacity: '', equipment: '' }); onRefresh(); } async function toggleRoom(room) {
    if (!window.confirm(`${room.is_active === false ? 'Reactivate' : 'Deactivate'} room ${room.code}?`)) return;
    const { error } = await supabase.from('rooms').update({ is_active: room.is_active === false }).eq('id', room.id); if (error) return onToast('Room status could not be changed.'); onToast(room.is_active === false ? 'Room reactivated.' : 'Room deactivated.'); onRefresh(); } async function removeClosure(id) {
    if (!window.confirm('Remove this scheduled room closure?')) return;
    const { error } = await supabase.from('room_closures').delete().eq('id', id); if (error) return onToast('Closure could not be removed.'); onToast('Closure removed.'); onRefresh(); } return <section className="page-content"><div className="admin-grid"><ManagementForm className="utilization-card management-form" onSubmit={saveRoom}><div className="card-heading"><div><p className="eyebrow">ROOM INVENTORY</p><h3>{editing ? 'Edit room' : 'Add room'}</h3></div></div><div className="form-grid"><label>Code<input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></label><label>Name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label><label>Building<input required value={form.building} onChange={(e) => setForm({ ...form, building: e.target.value })} /></label><label>Floor<input type="number" min="0" required value={form.floor} onChange={(e) => setForm({ ...form, floor: e.target.value })} /></label><label>Capacity<input type="number" min="1" required value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} /></label><label>Equipment<input value={form.equipment} onChange={(e) => setForm({ ...form, equipment: e.target.value })} placeholder="Projector, Whiteboard" /></label></div><div className="academic-form-actions"><button className="primary-button">{editing ? 'Save changes' : 'Add room'}</button><button type="button" className="secondary-button" onClick={() => { setEditing(null); setForm({ code: '', name: '', building: '', floor: '', capacity: '', equipment: '' }); }}>{editing ? 'Cancel edit' : 'Cancel'}</button></div></ManagementForm><div className="utilization-card"><div className="card-heading"><div><p className="eyebrow">ROOMS</p><h3>{rooms.length} spaces</h3></div></div>{rooms.map((room) => <div className="admin-request" key={room.id}><div><strong>{room.code} · {room.name}</strong><p>{room.building} · {room.capacity} seats · {room.is_active === false ? 'Inactive' : room.operational_status || 'Available'}</p></div><div className="admin-actions"><button className="text-button" onClick={() => { setEditing(room.id); setForm({ code: room.code, name: room.name, building: room.building, floor: room.floor, capacity: room.capacity, equipment: (room.equipment || []).join(', ') }); }}>Edit</button><button className="cancel-button" onClick={() => toggleRoom(room)}>{room.is_active === false ? 'Reactivate' : 'Deactivate'}</button></div></div>)}</div></div><div className="utilization-card"><div className="card-heading"><div><p className="eyebrow">CLOSURES</p><h3>Scheduled room closures</h3></div></div>{closures.length ? closures.map((closure) => <div className="admin-request" key={closure.id}><div><strong>{rooms.find((room) => room.id === closure.room_id)?.code || 'Room'}</strong><p>{closure.reason} · {new Date(closure.starts_at).toLocaleString(undefined, { timeZone })} – {new Date(closure.ends_at).toLocaleString(undefined, { timeZone })}</p></div><button className="cancel-button" onClick={() => removeClosure(closure.id)}>Remove</button></div>) : <p className="muted">No scheduled closures.</p>}</div></section> }

// Compatibility export for the standalone preview harness: the legacy free-form role assignment
// console is retired. People management now lives in the role-aware People workspace.
export function UsersPermissions({ onToast, onRefresh }) {
  return <PeopleManagement academicData={{}} academicSchema={{ available: false, error: 'Institutional records are not loaded in this preview.' }} onToast={onToast} onRefresh={onRefresh} />;
}

export function FocusedBookingModal({ room, selection, onClose, onSubmit }) {
  const [form, setForm] = useState({ title: '', purpose: '', category: 'normal' });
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
      await onSubmit({ ...form, room: room.id, date: selection.date, start: selection.start, end: selection.end, category: selection.mode === 'priority' ? 'event' : form.category });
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
            {submitting ? 'Confirming with the database…' : form.category !== 'normal' ? 'Submit request' : `Confirm ${bookingType} booking`}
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
      {bookingType === 'normal' && <Field id="reservation-mode" label="Reservation method">
        <select className="input" value={form.category} onChange={event => setForm({ ...form, category: event.target.value })}>
          <option value="normal">Direct booking</option>
          <option value="event">Department event · request approval</option>
          <option value="special">Special arrangement · request approval</option>
        </select>
      </Field>}
      {form.category !== 'normal' && <p>Pending requests do not hold a room. Availability is checked again at approval.</p>}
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
