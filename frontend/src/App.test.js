import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App, { AdminConsole, campusLocalToUtc, getBookingWindowStatus, isValidDate, safeTimeZone } from './App';

import { supabase } from './lib/supabase';

afterEach(() => jest.restoreAllMocks());

test('uses email sign-in for every role without a registration number or department', async () => {
  const signIn = jest.spyOn(supabase.auth, 'signInWithPassword').mockResolvedValue({ error: { code: 'invalid_credentials' } });
  render(<App />);
  fireEvent.change(await screen.findByLabelText('Email address'), { target: { value: 'person@example.org' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'example-password' } });
  expect(screen.queryByLabelText(/Registration number|Department|Institutional identifier/i)).toBeNull();
  fireEvent.click(document.querySelector('button[type=submit]'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password');
  expect(signIn).toHaveBeenCalledWith({ email: 'person@example.org', password: 'example-password' });
});

test('checks the campus ID against the department before creating an account without privileges', async () => {
  const signUp = jest.spyOn(supabase.auth, 'signUp').mockResolvedValue({ data: { user: {}, session: null } });
  const rpc = jest.spyOn(supabase, 'rpc').mockImplementation((method, args) => Promise.resolve({
    data: method === 'signup_departments'
      ? [{ id: 'it', code: 'IT', name: 'Information Technology' }]
      : args.p_campus_id === 'ST25Y3IT0001' ? 'ok' : 'department_mismatch',
  }));
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Create account' }));
  await screen.findByRole('option', { name: 'IT · Information Technology' });
  expect(screen.queryByLabelText('Role')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'new@example.net' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'example-password' } });
  fireEvent.change(screen.getByLabelText('Department'), { target: { value: 'it' } });
  fireEvent.change(screen.getByLabelText('Campus ID'), { target: { value: 'FACECE07' } });
  fireEvent.click(document.querySelector('button[type=submit]'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Campus ID and department differ.');
  expect(signUp).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText('Campus ID'), { target: { value: 'st25y3it0001' } });
  fireEvent.click(document.querySelector('button[type=submit]'));
  expect(await screen.findByText(/Check your inbox/)).toBeInTheDocument();
  expect(rpc).toHaveBeenCalledWith('validate_signup_campus_id', { p_department_id: 'it', p_campus_id: 'ST25Y3IT0001' });
  expect(signUp).toHaveBeenCalledWith({ email: 'new@example.net', password: 'example-password', options: {
    emailRedirectTo: expect.any(String),
    data: { campus_identity: { department_id: 'it', campus_id: 'ST25Y3IT0001' } },
  } });
  expect(screen.getByLabelText('Password')).toHaveValue('');
  expect(screen.getByLabelText('Email address')).toHaveValue('new@example.net');
});

test('converts campus-local intervals to UTC and rejects invalid dates', () => {
  const start = campusLocalToUtc('2026-10-12', '09:00', 'Asia/Kolkata');
  expect(start.toISOString()).toBe('2026-10-12T03:30:00.000Z');
  const midnight = campusLocalToUtc('2026-10-12', '00:15', 'Asia/Kolkata');
  expect(midnight.toISOString()).toBe('2026-10-11T18:45:00.000Z');
  expect(isValidDate(start)).toBe(true);
  expect(isValidDate(new Date('not-a-date'))).toBe(false);
  expect(safeTimeZone('not/a-zone')).toBe('Asia/Kolkata');
});

test('keeps status and countdown consistent at booking boundaries', () => {
  const policy = { timezone: 'Asia/Kolkata', operating_days: [1, 2, 3, 4, 5], normal_submission_open_time: '09:00:00', normal_submission_close_time: '14:00:00' };
  const before = getBookingWindowStatus('normal', new Date('2026-10-12T03:29:59Z'), 'Asia/Kolkata', '2026-10-12', policy);
  const open = getBookingWindowStatus('normal', new Date('2026-10-12T03:30:00Z'), 'Asia/Kolkata', '2026-10-12', policy);
  const midday = getBookingWindowStatus('normal', new Date('2026-10-12T08:29:59Z'), 'Asia/Kolkata', '2026-10-12', policy);
  const closed = getBookingWindowStatus('normal', new Date('2026-10-12T08:30:00Z'), 'Asia/Kolkata', '2026-10-12', policy);
  expect(before.status).toBe('NOT OPEN');
  expect(before.countdownMs).toBeGreaterThan(0);
  expect(open.status).toBe('OPEN');
  expect(open.countdownMs).toBeNull();
  expect(midday.status).toBe('OPEN');
  expect(closed.status).toBe('CLOSED');
  expect(closed.countdownMs).toBe(19 * 60 * 60 * 1000);
});

test('skips weekend openings and schedules Monday in IST', () => {
  const policy = { timezone: 'Asia/Kolkata', operating_days: [1, 2, 3, 4, 5], normal_submission_open_time: '09:00:00', normal_submission_close_time: '14:00:00' };
  const saturday = getBookingWindowStatus('normal', new Date('2026-10-17T04:00:00Z'), 'Asia/Kolkata', '2026-10-17', policy);
  expect(saturday.status).toBe('CLOSED');
  expect(saturday.nextOpenDate).toBe('2026-10-19');
  expect(saturday.countdownMs).toBe(47 * 60 * 60 * 1000 + 30 * 60 * 1000);
});

test('matches the reproduced IST scenario', () => {
  const policy = { timezone: 'Asia/Kolkata', operating_days: [1, 2, 3, 4, 5], normal_submission_open_time: '09:00:00', normal_submission_close_time: '14:00:00' };
  const state = getBookingWindowStatus('normal', new Date('2026-10-13T00:11:12Z'), 'Asia/Kolkata', '2026-10-13', policy);
  expect(state.status).toBe('NOT OPEN');
  expect(state.message).toBe('Opens today at 09:00 IST');
  expect(state.countdownMs).toBe(3 * 60 * 60 * 1000 + 18 * 60 * 1000 + 48 * 1000);
});

test('opens priority booking for the previous day window', () => {
  const policy = { timezone: 'Asia/Kolkata', operating_days: [1, 2, 3, 4, 5] };
  expect(getBookingWindowStatus('priority', new Date('2026-10-12T03:30:00Z'), 'Asia/Kolkata', '2026-10-13', policy).status).toBe('OPEN');
  expect(getBookingWindowStatus('priority', new Date('2026-10-12T10:30:00Z'), 'Asia/Kolkata', '2026-10-13', policy).status).toBe('CLOSED');
});

test('deciding a request leaves an unrelated closure draft private and intact', async () => {
  const rpc = jest.spyOn(supabase, 'rpc').mockResolvedValue({ error: null });
  const onRefresh = jest.fn();
  render(<AdminConsole rooms={[]} bookings={[]} closures={[]} onRefresh={onRefresh} onToast={jest.fn()}
    requests={[{ id: 'r1', title: 'Meet', status: 'pending', starts_at: '2028-03-01T10:00Z' }]} />);
  fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Private maintenance' } });
  jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  fireEvent.click(screen.getByText('Reject'));
  expect(rpc).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Reject'));
  await waitFor(() => expect(onRefresh).toHaveBeenCalled());
  expect(rpc).toHaveBeenCalledWith('approve_booking_request', { p_request_id: 'r1', p_decision: 'rejected', p_reason: null });
  expect(screen.getByLabelText('Reason')).toHaveValue('Private maintenance');
  fireEvent.click(screen.getByText('Cancel'));
  expect(screen.getByLabelText('Reason')).toHaveValue('');
  expect(rpc).toHaveBeenCalledTimes(1);
});

test('closure uses the selected campus time zone and the first asynchronously loaded room', async () => {
  const props = { timeZone: 'Asia/Kolkata', bookings: [], closures: [], requests: [], onRefresh: jest.fn(), onToast: jest.fn() };
  const insert = jest.fn().mockResolvedValue({ error: null });
  jest.spyOn(supabase.auth, 'getUser').mockResolvedValue({ data: { user: { id: 'admin' } } });
  jest.spyOn(supabase, 'from').mockReturnValue({ insert });
  const view = render(<AdminConsole {...props} rooms={[]} />);
  view.rerender(<AdminConsole {...props} rooms={[{ id: 'room1', code: '101' }]} />);
  fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '2028-03-01T09:00' } });
  fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '2028-03-01T08:00' } });
  fireEvent.click(screen.getByText('Add closure'));
  expect(props.onToast).toHaveBeenCalledWith('Closure end must be after the start.');
  expect(insert).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '2028-03-01T10:00' } });
  fireEvent.click(screen.getByText('Add closure'));
  await waitFor(() => expect(props.onRefresh).toHaveBeenCalledTimes(1));
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({
    room_id: 'room1', starts_at: '2028-03-01T03:30:00.000Z', ends_at: '2028-03-01T04:30:00.000Z',
  }));
  expect(screen.getByLabelText('Starts').value).toBe('');
});
