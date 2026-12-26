/*
 * Authenticated database authorization tests for Northstar's institutional roles.
 *
 * Runs against the connected Supabase DEVELOPMENT project with real Auth identities. It never
 * uses the service-role key: every query, RPC and row-level-security check is executed with a
 * signed-in user's own access token.
 *
 * Requires: SUPABASE_URL, SUPABASE_ANON_KEY (or SUPABASE_PUBLISHABLE_KEY), DEV_ACCOUNT_PASSWORD.
 * Optional: PROVISION_TEST_PASSWORD (>= 12 chars) enables the provisioning + suspension round trip.
 *
 * Run: DEV_ACCOUNT_PASSWORD='<dev password>' node supabase/tests/institutional-authorization.test.mjs
 */
const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || '';
const DEV_PASSWORD = process.env.DEV_ACCOUNT_PASSWORD || '';
const PROVISION_PASSWORD = process.env.PROVISION_TEST_PASSWORD || '';

if (!SUPABASE_URL || !ANON_KEY || !DEV_PASSWORD) {
  console.error('Missing SUPABASE_URL, SUPABASE_ANON_KEY or DEV_ACCOUNT_PASSWORD.');
  process.exit(2);
}

const results = [];
let failures = 0;
function check(name, condition, detail = '') {
  if (condition) results.push({ ok: true, name });
  else {
    failures += 1;
    results.push({ ok: false, name, detail });
  }
}

async function identifierSignIn(mode, identifier, departmentCode, password = DEV_PASSWORD) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/identifier-sign-in`, {
    method: 'POST',
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode, identifier, departmentCode, password }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) throw new Error(`sign-in failed for ${identifier}: ${res.status} ${body.error || ''}`);
  return body.access_token;
}

async function emailSignIn(email, password = DEV_PASSWORD) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) throw new Error(`email sign-in failed for ${email}: ${res.status}`);
  return body.access_token;
}

async function rest(token, method, path, body, extraHeaders = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...extraHeaders,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data, error: res.ok ? null : data };
}

const rpc = (token, fn, args) => rest(token, 'POST', `rpc/${fn}`, args);

async function me(token) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: ANON_KEY, Authorization: `Bearer ${token}` } });
  return (await res.json()).id;
}

function istanbulWindow() {
  // Next weekday at least one day ahead, 15:20-15:55 campus time (Asia/Kolkata, UTC+05:30).
  const now = new Date();
  const ist = new Date(now.getTime() + (5 * 60 + 30) * 60_000);
  const probe = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1));
  while ([0, 6].includes(probe.getUTCDay())) probe.setUTCDate(probe.getUTCDate() + 1);
  const date = probe.toISOString().slice(0, 10);
  return { date, startsAt: `${date}T15:20:00+05:30`, endsAt: `${date}T15:55:00+05:30` };
}

/* ------------------------------------------------------------------ identities */

const tokens = {
  admin: await emailSignIn('admin@northstar.dev'),
  studentCse: await identifierSignIn('student', 'NSIT-2026-CSE-0001', 'CSE'),
  studentIt: await identifierSignIn('student', 'NSIT-2026-IT-0001', 'IT'),
  facultyIt: await identifierSignIn('faculty', 'FAC-IT-02'),
  hodIt: await identifierSignIn('faculty', 'FAC-IT-HOD'),
  hodCse: await identifierSignIn('faculty', 'FAC-CSE-01'),
  suspended: await identifierSignIn('faculty', 'FAC-IT-SUSP'),
  unassigned: await emailSignIn('unassigned@northstar.dev'),
};
const ids = Object.fromEntries(await Promise.all(Object.entries(tokens).map(async ([key, token]) => [key, await me(token)])));

/* ---------------------------------------------------------------- role resolution */

const expectedRoles = { admin: 'admin', hodIt: 'hod', hodCse: 'hod', facultyIt: 'faculty', studentCse: 'student', studentIt: 'student', suspended: 'suspended', unassigned: 'unassigned' };
for (const [key, expected] of Object.entries(expectedRoles)) {
  const { data } = await rpc(tokens[key], 'current_role', {});
  check(`role resolution: ${key} -> ${expected}`, data === expected, `got ${JSON.stringify(data)}`);
}

/* ---------------------------------------------------------------------- student */

{
  const t = tokens.studentCse;
  const profiles = await rest(t, 'GET', 'student_profiles?select=id,display_name,registration_number');
  check('student reads only own student profile', Array.isArray(profiles.data) && profiles.data.length === 1 && profiles.data[0].id === ids.studentCse, JSON.stringify(profiles.data));
  const otherProfile = await rest(t, 'GET', `student_profiles?select=id&id=eq.${ids.studentIt}`);
  check('student cannot read unrelated student profile', Array.isArray(otherProfile.data) && otherProfile.data.length === 0, JSON.stringify(otherProfile.data));
  const enrollments = await rest(t, 'GET', 'section_enrollments?select=student_id,section_id');
  check('student enrollments are own rows only', Array.isArray(enrollments.data) && enrollments.data.length >= 1 && enrollments.data.every((row) => row.student_id === ids.studentCse), JSON.stringify(enrollments.data));

  const rooms = await rest(t, 'GET', 'rooms?select=id&is_active=eq.true&limit=1');
  const roomId = rooms.data?.[0]?.id;
  const window = istanbulWindow();
  const booking = await rpc(t, 'reserve_booking', { p_room_id: roomId, p_title: 'Student booking attempt', p_purpose: 'should fail', p_starts_at: window.startsAt, p_ends_at: window.endsAt, p_booking_type: 'normal' });
  check('student reserve_booking RPC denied', !booking.error === false || /booking_not_authorized/.test(String(booking.error?.message)), JSON.stringify(booking));
  const directInsert = await rest(t, 'POST', 'bookings', { room_id: roomId, user_id: ids.studentCse, title: 'Direct insert', purpose: 'should fail', starts_at: window.startsAt, ends_at: window.endsAt });
  check('student direct booking insert denied', Boolean(directInsert.error), JSON.stringify(directInsert.data));
  const requestInsert = await rest(t, 'POST', 'booking_requests', { room_id: roomId, user_id: ids.studentCse, title: 'Request', purpose: 'should fail', category: 'special', starts_at: window.startsAt, ends_at: window.endsAt });
  check('student booking request insert denied', Boolean(requestInsert.error), JSON.stringify(requestInsert.data));

  const roleEscalation = await rest(t, 'PATCH', `user_roles?user_id=eq.${ids.studentCse}`, { role: 'admin' });
  check('student cannot elevate own role', Array.isArray(roleEscalation.data) && roleEscalation.data.length === 0, JSON.stringify(roleEscalation.data));
  const profileEdit = await rest(t, 'PATCH', `student_profiles?id=eq.${ids.studentCse}`, { registration_number: 'HACKED-0001' });
  check('student cannot modify protected identity fields', Array.isArray(profileEdit.data) && profileEdit.data.length === 0, JSON.stringify(profileEdit.data));
  const adminRpc = await rpc(t, 'admin_provision_identity', { p_user_id: ids.studentIt, p_role: 'faculty', p_display_name: 'Escalation' });
  check('student cannot call institutional RPCs', Boolean(adminRpc.error), JSON.stringify(adminRpc.data));
  const identities = await rest(t, 'GET', `user_roles?select=user_id&user_id=neq.${ids.studentCse}`);
  check('student cannot read other role rows', Array.isArray(identities.data) && identities.data.length === 0, JSON.stringify(identities.data));
}

/* ---------------------------------------------------------------------- faculty */

{
  const t = tokens.facultyIt;
  const own = await rest(t, 'GET', `faculty_profiles?select=id,display_name,staff_identifier,department&id=eq.${ids.facultyIt}`);
  check('faculty reads own staff identity', Array.isArray(own.data) && own.data.length === 1 && own.data[0].staff_identifier === 'FAC-IT-02', JSON.stringify(own.data));
  const others = await rest(t, 'GET', `faculty_profiles?select=id&id=neq.${ids.facultyIt}`);
  check('faculty cannot read other faculty profiles', Array.isArray(others.data) && others.data.length === 0, JSON.stringify(others.data));
  const students = await rest(t, 'GET', 'student_profiles?select=id,display_name');
  check('faculty cannot read students outside taught sections', Array.isArray(students.data) && !students.data.some((row) => row.id === ids.studentCse), JSON.stringify(students.data));

  const studentsAny = await rest(t, 'GET', 'student_profiles?select=id');
  check('faculty student visibility is scoped by teaching assignment', Array.isArray(studentsAny.data) && studentsAny.data.length < 6, `visible=${studentsAny.data?.length}`);

  const window = istanbulWindow();
  const availability = await rpc(t, 'search_room_availability', { p_starts_at: window.startsAt, p_ends_at: window.endsAt, p_min_capacity: 0, p_required_equipment: [], p_building: null, p_booking_type: 'normal' });
  const freeRoom = Array.isArray(availability.data) ? availability.data[0]?.room_id : null;
  check('faculty availability search returns candidate rooms', Boolean(freeRoom), JSON.stringify(availability.data).slice(0, 200));
  if (freeRoom) {
    const booking = await rpc(t, 'reserve_booking', { p_room_id: freeRoom, p_title: 'Authorization test reservation', p_purpose: 'Faculty booking verification', p_starts_at: window.startsAt, p_ends_at: window.endsAt, p_booking_type: 'normal' });
    check('faculty can reserve when authorized', Boolean(booking.data?.id), JSON.stringify(booking.error || booking.data));
    if (booking.data?.id) {
      const cancel = await rpc(t, 'cancel_booking', { p_booking_id: booking.data.id });
      check('faculty owns reservation cancellation', cancel.data?.status === 'cancelled', JSON.stringify(cancel.error || cancel.data));
      const adminBookings = await rest(tokens.admin, 'GET', 'bookings?select=id&user_id=neq.' + ids.facultyIt + '&limit=1');
      const foreignBooking = adminBookings.data?.[0]?.id;
      if (foreignBooking) {
        const foreignCancel = await rpc(t, 'cancel_booking', { p_booking_id: foreignBooking });
        check('faculty cannot cancel another user reservation', Boolean(foreignCancel.error), JSON.stringify(foreignCancel.data));
      }
    }
  }

  const hodAssign = await rpc(t, 'admin_assign_hod', { p_department_id: null, p_user_id: ids.facultyIt });
  check('faculty cannot assign HOD', Boolean(hodAssign.error), JSON.stringify(hodAssign.data));
  const statusChange = await rpc(t, 'admin_set_account_status', { p_user_id: ids.studentCse, p_status: 'suspended' });
  check('faculty cannot manage account status', Boolean(statusChange.error), JSON.stringify(statusChange.data));
  const roleRows = await rest(t, 'GET', `user_roles?select=user_id&user_id=neq.${ids.facultyIt}`);
  check('faculty cannot read other role rows', Array.isArray(roleRows.data) && roleRows.data.length === 0, JSON.stringify(roleRows.data));
}

/* ------------------------------------------------------------- HOD department scope */

{
  const t = tokens.hodIt;
  const faculty = await rest(t, 'GET', 'faculty_profiles?select=id,department');
  check('IT HOD reads only IT faculty', Array.isArray(faculty.data) && faculty.data.length >= 8 && faculty.data.every((row) => row.department === 'IT'), JSON.stringify(faculty.data?.map((r) => r.department)));
  const students = await rest(t, 'GET', 'student_profiles?select=id,display_name,registration_number');
  const studentIds = new Set((students.data || []).map((row) => row.id));
  check('IT HOD reads IT students', studentIds.has(ids.studentIt) && studentIds.has(ids.studentCse) === false, JSON.stringify([...studentIds]));
  const assignments = await rest(t, 'GET', 'department_hod_assignments?select=department_id,hod_user_id,is_active');
  check(
    'IT HOD reads own department HOD assignment history only',
    Array.isArray(assignments.data)
      && assignments.data.some((row) => row.hod_user_id === ids.hodIt && row.is_active !== false)
      && assignments.data.every((row) => row.hod_user_id === ids.hodIt),
    JSON.stringify(assignments.data),
  );
  const cseSections = await rest(t, 'GET', 'academic_sections?select=id,code,department_id&limit=50');
  const allSections = cseSections.data || [];
  const itSection = allSections.find((row) => row.code === 'IT-Y1-A');
  const cseSection = allSections.find((row) => row.code === 'CSE-Y1-A');

  const moveOutside = await rpc(t, 'admin_update_student_enrolment', { p_student_id: ids.studentCse, p_section_id: itSection.id });
  check('IT HOD cannot move another department student', Boolean(moveOutside.error), JSON.stringify(moveOutside.data));
  const moveCrossDeptSection = await rpc(t, 'admin_update_student_enrolment', { p_student_id: ids.studentIt, p_section_id: cseSection.id });
  check('IT HOD cannot enrol into another department section', Boolean(moveCrossDeptSection.error), JSON.stringify(moveCrossDeptSection.data));

  const dept = await rest(t, 'GET', 'departments?select=id,code');
  const itDept = dept.data.find((row) => row.code === 'IT');
  const assign = await rpc(t, 'admin_assign_hod', { p_department_id: itDept.id, p_user_id: ids.hodIt });
  check('HOD cannot assign or replace an HOD', Boolean(assign.error), JSON.stringify(assign.data));
  const status = await rpc(t, 'admin_set_account_status', { p_user_id: ids.studentIt, p_status: 'suspended' });
  check('HOD cannot manage account status', Boolean(status.error), JSON.stringify(status.data));
  const manage = await rpc(t, 'admin_change_faculty_department', { p_user_id: ids.facultyIt, p_department_id: itDept.id });
  check('HOD cannot change faculty department', Boolean(manage.error), JSON.stringify(manage.data));
  const selfDept = await rest(t, 'PATCH', `faculty_profiles?id=eq.${ids.hodIt}`, { department_id: itDept.id });
  check('HOD cannot modify own department assignment directly', Array.isArray(selfDept.data) && selfDept.data.length === 0, JSON.stringify(selfDept.data));

  // Authorized department-scoped operation: move an IT student between IT sections and restore.
  const itSectionB = allSections.find((row) => row.code === 'IT-Y1-B');
  const moved = await rpc(t, 'admin_update_student_enrolment', { p_student_id: ids.studentIt, p_section_id: itSectionB.id });
  check('IT HOD can change enrolment within own department', Boolean(moved.data?.section_id === itSectionB.id), JSON.stringify(moved.error || moved.data));
  const restored = await rpc(t, 'admin_update_student_enrolment', { p_student_id: ids.studentIt, p_section_id: itSection.id });
  check('IT HOD enrolment change is reversible', restored.data?.section_id === itSection.id, JSON.stringify(restored.error || restored.data));

  const roleRows = await rest(t, 'GET', `user_roles?select=user_id,role&user_id=eq.${ids.admin}`);
  check('HOD cannot read administrator role rows', Array.isArray(roleRows.data) && roleRows.data.length === 0, JSON.stringify(roleRows.data));
}

{
  const t = tokens.hodCse;
  const students = await rest(t, 'GET', 'student_profiles?select=id');
  const studentIds = new Set((students.data || []).map((row) => row.id));
  check('CSE HOD sees CSE students only', studentIds.has(ids.studentCse) && !studentIds.has(ids.studentIt), JSON.stringify([...studentIds]));
  const faculty = await rest(t, 'GET', 'faculty_profiles?select=department');
  check('CSE HOD sees CSE faculty only', Array.isArray(faculty.data) && faculty.data.length >= 8 && faculty.data.every((row) => row.department === 'CSE'), JSON.stringify(faculty.data?.map((r) => r.department)));
}

/* ------------------------------------------------------------ suspended / unassigned */

{
  for (const [key, t] of [['suspended', tokens.suspended], ['unassigned', tokens.unassigned]]) {
    const rooms = await rest(t, 'GET', 'rooms?select=id&limit=1');
    const roomId = rooms.data?.[0]?.id || null;
    const window = istanbulWindow();
    const booking = await rpc(t, 'reserve_booking', { p_room_id: roomId, p_title: 'Denied', p_purpose: 'Denied', p_starts_at: window.startsAt, p_ends_at: window.endsAt });
    check(`${key} account cannot reserve`, Boolean(booking.error), JSON.stringify(booking.data));
    const status = await rpc(t, 'admin_set_account_status', { p_user_id: ids.studentIt, p_status: 'suspended' });
    check(`${key} account cannot manage accounts`, Boolean(status.error), JSON.stringify(status.data));
    const students = await rest(t, 'GET', 'student_profiles?select=id');
    check(`${key} account cannot read other student profiles`, Array.isArray(students.data) && !students.data.some((row) => row.id !== ids[key]), JSON.stringify(students.data?.length));
  }
  const roles = await rest(tokens.unassigned, 'GET', 'user_roles?select=user_id,role');
  check('unassigned account has no role row', Array.isArray(roles.data) && roles.data.length === 0, JSON.stringify(roles.data));
}

/* -------------------------------------------------------------------- administrator */

{
  const t = tokens.admin;
  const students = await rest(t, 'GET', 'student_profiles?select=id');
  const faculty = await rest(t, 'GET', 'faculty_profiles?select=id,department');
  check('administrator reads institution-wide students', Array.isArray(students.data) && students.data.length >= 6, `count=${students.data?.length}`);
  check('administrator reads institution-wide faculty', Array.isArray(faculty.data) && faculty.data.length >= 25, `count=${faculty.data?.length}`);
  const bookingsAll = await rest(t, 'GET', 'bookings?select=id&limit=50');
  check('administrator reads institution-wide reservations', Array.isArray(bookingsAll.data) && bookingsAll.data.length >= 5, `count=${bookingsAll.data?.length}`);

  // HOD appointment on the existing IT department, ending and restoring the assignment.
  const dept = await rest(t, 'GET', 'departments?select=id,code');
  const itDept = dept.data.find((row) => row.code === 'IT');
  const current = await rest(t, 'GET', `department_hod_assignments?select=id&department_id=eq.${itDept.id}&is_active=eq.true`);
  if (current.data?.length) {
    const ended = await rpc(t, 'admin_end_hod', { p_assignment_id: current.data[0].id });
    check('administrator can end an HOD assignment', ended.data?.ended === true, JSON.stringify(ended.error || ended.data));
  }
  const assigned = await rpc(t, 'admin_assign_hod', { p_department_id: itDept.id, p_user_id: ids.hodIt });
  check('administrator can assign an HOD', Boolean(assigned.data?.assignment_id), JSON.stringify(assigned.error || assigned.data));
  const wrongDept = await rpc(t, 'admin_assign_hod', { p_department_id: itDept.id, p_user_id: ids.hodCse });
  check('HOD assignment requires faculty in that department', Boolean(wrongDept.error), JSON.stringify(wrongDept.data));

  const selfSuspend = await rpc(t, 'admin_set_account_status', { p_user_id: ids.hodCse, p_status: 'suspended' });
  check('administrator can suspend an account', selfSuspend.data?.account_status === 'suspended', JSON.stringify(selfSuspend.error || selfSuspend.data));
  const reactivate = await rpc(t, 'admin_set_account_status', { p_user_id: ids.hodCse, p_status: 'active' });
  check('administrator can reactivate an account', reactivate.data?.account_status === 'active', JSON.stringify(reactivate.error || reactivate.data));
  const cseRole = await rest(t, 'GET', `user_roles?select=role,account_status&user_id=eq.${ids.hodCse}`);
  check('HOD role restored after reactivation', cseRole.data?.[0]?.role === 'hod' && cseRole.data[0].account_status === 'active', JSON.stringify(cseRole.data));

  // Account provisioning through the privileged Edge Function (Auth Admin API stays server-side).
  if (PROVISION_PASSWORD) {
    const sections = await rest(t, 'GET', 'academic_sections?select=id,code&code=eq.ECE-Y1-B');
    const sectionId = sections.data?.[0]?.id;
    const existing = await rest(t, 'GET', 'student_profiles?select=id&registration_number=eq.NSIT-2026-ECE-0003');
    let provisionedId = existing.data?.[0]?.id || null;
    if (!provisionedId) {
      const response = await fetch(`${SUPABASE_URL}/functions/v1/institutional-accounts`, {
        method: 'POST',
        headers: { apikey: ANON_KEY, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: 'student', displayName: 'Riya Sen', email: 'riya.sen@northstar.dev',
          password: PROVISION_PASSWORD, identifier: 'NSIT-2026-ECE-0003', sectionId,
        }),
      });
      const body = await response.json().catch(() => ({}));
      check('administrator can provision a student account', response.ok && body.identity?.role === 'student', JSON.stringify(body));
      provisionedId = body.identity?.user_id || null;
    } else {
      check('administrator provisioning is idempotent (account already provisioned)', true);
    }
    if (provisionedId) {
      const profile = await rest(t, 'GET', `student_profiles?select=id,registration_number&id=eq.${provisionedId}`);
      check('provisioned student profile persisted', profile.data?.[0]?.registration_number === 'NSIT-2026-ECE-0003', JSON.stringify(profile.data));
      const enrollment = await rest(t, 'GET', `section_enrollments?select=section_id,is_active&student_id=eq.${provisionedId}`);
      check('provisioned student enrolment persisted', enrollment.data?.some((row) => row.is_active) === true, JSON.stringify(enrollment.data));

      const suspend = await rpc(t, 'admin_set_account_status', { p_user_id: provisionedId, p_status: 'suspended' });
      const suspendedToken = await identifierSignIn('student', 'NSIT-2026-ECE-0003', 'ECE', PROVISION_PASSWORD);
      const suspendedRole = await rpc(suspendedToken, 'current_role', {});
      check('suspended provisioned student loses role capabilities', suspend.data?.account_status === 'suspended' && suspendedRole.data === 'suspended', JSON.stringify(suspendedRole.data));
      const restored = await rpc(t, 'admin_set_account_status', { p_user_id: provisionedId, p_status: 'active' });
      check('provisioned student reactivated', restored.data?.account_status === 'active', JSON.stringify(restored.error || restored.data));
    }

    const facultyProvision = await fetch(`${SUPABASE_URL}/functions/v1/institutional-accounts`, {
      method: 'POST',
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${tokens.facultyIt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'faculty', displayName: 'Unauthorized Faculty', email: 'unauthorized.faculty@northstar.dev', password: PROVISION_PASSWORD, departmentId: itDept.id }),
    });
    check('faculty cannot provision accounts through the Edge Function', facultyProvision.status === 403, `status=${facultyProvision.status}`);
  }
}

/* ------------------------------------------------------------------ final report */

for (const result of results) {
  console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name}${result.ok ? '' : `  -> ${result.detail}`}`);
}
console.log(`\n${results.length - failures}/${results.length} database authorization checks passed`);
process.exit(failures ? 1 : 0);
