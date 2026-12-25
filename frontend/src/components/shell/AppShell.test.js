import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { AppShell } from './AppShell';
import { buildNavigation } from './navigation';

const account = { name: 'ramesha', email: 'ramesha@campus.edu', role: 'admin' };

function renderShell(overrides = {}) {
  const props = {
    navigation: buildNavigation({ isAdmin: true, canTeach: false, canLearn: true, canLead: false }),
    page: 'overview',
    counts: { bookings: 2 },
    onNavigate: jest.fn(),
    account,
    onSignOut: jest.fn(),
    onRetry: jest.fn(),
    ...overrides,
  };
  const view = render(
    <AppShell {...props}>
      <p>Workspace content</p>
    </AppShell>
  );
  return { ...view, props };
}

test('renders grouped navigation with an explicit current destination', () => {
  renderShell({ page: 'bookings' });
  const primary = screen.getByRole('complementary', { name: 'Primary navigation' });
  expect(within(primary).getByText('Campus')).toBeInTheDocument();
  expect(within(primary).getByText('My records')).toBeInTheDocument();
  expect(within(primary).getByText('Administration')).toBeInTheDocument();

  const current = within(primary).getByRole('button', { name: /My bookings/i });
  expect(current).toHaveAttribute('aria-current', 'page');
  expect(within(primary).getByRole('button', { name: /Overview/i })).not.toHaveAttribute('aria-current');
});

test('availability sub-views keep Search resources highlighted', () => {
  renderShell({ page: 'labs' });
  expect(screen.getByRole('button', { name: /Search resources/i })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('heading', { level: 1, name: 'Search resources' })).toBeInTheDocument();
  expect(screen.getByText(/Campus · /)).toBeInTheDocument();
});

test('decorative icons are hidden from assistive technology', () => {
  renderShell();
  const overview = screen.getByRole('button', { name: 'Overview' });
  const icon = overview.querySelector('svg');
  expect(icon).toHaveAttribute('aria-hidden', 'true');
  expect(overview).toHaveAccessibleName('Overview');
});

test('navigation destinations report the selected page', () => {
  const { props } = renderShell();
  fireEvent.click(screen.getByRole('button', { name: /Book a room/i }));
  expect(props.onNavigate).toHaveBeenCalledWith('book');
});

test('shows the active reservation count on My bookings only when there is one', () => {
  const { unmount } = renderShell({ counts: { bookings: 2 } });
  expect(screen.getByRole('button', { name: /My bookings/i })).toHaveTextContent('2');
  unmount();

  renderShell({ counts: { bookings: 0 } });
  expect(screen.getByRole('button', { name: /My bookings/i })).toHaveTextContent(/^My bookings$/);
});

test('exposes the signed-in identity and a labelled sign-out control', () => {
  const { props } = renderShell();
  expect(screen.getByText('ramesha@campus.edu')).toBeInTheDocument();
  expect(screen.getByText('Administrator')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(props.onSignOut).toHaveBeenCalledTimes(1);
});

test('provides a skip link to the main landmark', () => {
  renderShell();
  const skip = screen.getByRole('link', { name: 'Skip to content' });
  expect(skip).toHaveAttribute('href', '#main-content');
  const main = screen.getByRole('main');
  expect(main).toHaveAttribute('id', 'main-content');
  expect(within(main).getByText('Workspace content')).toBeInTheDocument();
});

test('the compact navigation drawer opens as a dialog, traps focus and closes on Escape', () => {
  renderShell();
  const trigger = screen.getByRole('button', { name: 'Open navigation' });
  expect(trigger).toHaveAttribute('aria-expanded', 'false');

  trigger.focus();
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute('aria-expanded', 'true');

  const drawer = screen.getByRole('dialog', { name: 'Primary navigation' });
  expect(drawer).toHaveAttribute('aria-modal', 'true');
  expect(drawer).toContainElement(document.activeElement);

  fireEvent.keyDown(drawer, { key: 'Escape' });
  expect(screen.queryByRole('dialog', { name: 'Primary navigation' })).not.toBeInTheDocument();
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(document.activeElement).toBe(trigger);
});

test('the drawer closes after choosing a destination and returns focus to the menu button', () => {
  const { props } = renderShell();
  const trigger = screen.getByRole('button', { name: 'Open navigation' });
  trigger.focus();
  fireEvent.click(trigger);
  const drawer = screen.getByRole('dialog', { name: 'Primary navigation' });
  fireEvent.click(within(drawer).getByRole('button', { name: /Analytics/i }));
  expect(props.onNavigate).toHaveBeenCalledWith('analytics');
  expect(screen.queryByRole('dialog', { name: 'Primary navigation' })).not.toBeInTheDocument();
  expect(document.activeElement).toBe(trigger);
});

test('surfaces a data warning with a retry action and announces toasts politely', () => {
  const { props } = renderShell({ alert: 'Some campus information could not be loaded.', toast: 'Reservation cancelled.' });
  expect(screen.getByRole('alert')).toHaveTextContent('Some campus information could not be loaded.');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(props.onRetry).toHaveBeenCalledTimes(1);

  const status = screen.getByRole('status');
  expect(status).toHaveAttribute('aria-live', 'polite');
  expect(status).toHaveTextContent('Reservation cancelled.');
});
