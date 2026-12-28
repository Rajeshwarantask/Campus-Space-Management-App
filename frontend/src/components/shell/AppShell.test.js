import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { AppShell } from './AppShell';
import { buildNavigation, tabsForPage } from './navigation';

const account = { name: 'ramesha', email: 'ramesha@campus.edu', role: 'admin' };

function renderShell(overrides = {}) {
  const page = overrides.page || 'overview';
  const props = {
    navigation: buildNavigation({ isAdmin: true, role: 'admin', roleVerified: true, canTeach: false, canLearn: true, canLead: false }),
    page,
    tabs: tabsForPage(page),
    activeTab: page,
    onTabChange: jest.fn(),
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
  expect(within(primary).getByText('Workspace')).toBeInTheDocument();

  const current = within(primary).getByRole('button', { name: /Book/ });
  expect(current).toHaveAttribute('aria-current', 'page');
  expect(within(primary).getByRole('button', { name: /Overview/i })).not.toHaveAttribute('aria-current');
});

test('view tabs sit in the top bar and report the selected view', () => {
  const { props } = renderShell({ page: 'labs' });
  const views = screen.getByRole('navigation', { name: 'Search views' });
  expect(within(views).getAllByRole('button').map((tab) => tab.textContent)).toEqual(['Explore', 'Classrooms', 'Laboratories', 'Seminar halls', 'Faculty', 'Sections']);
  expect(within(views).getByRole('button', { name: 'Laboratories' })).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(within(views).getByRole('button', { name: 'Faculty' }));
  expect(props.onTabChange).toHaveBeenCalledWith('faculty');
});

test('search sub-views keep Search highlighted', () => {
  renderShell({ page: 'labs' });
  expect(screen.getByRole('button', { name: /Search/ })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('heading', { level: 1, name: 'Laboratories' })).toBeInTheDocument();
  expect(screen.getByText('Campus workspace')).toBeInTheDocument();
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
  fireEvent.click(screen.getByRole('button', { name: /Book/ }));
  expect(props.onNavigate).toHaveBeenCalledWith('book');
});

test('shows the active reservation count on Book only when there is one', () => {
  const { unmount } = renderShell({ counts: { bookings: 2 } });
  expect(screen.getByRole('button', { name: /Book/ })).toHaveTextContent('2');
  unmount();

  renderShell({ counts: { bookings: 0 } });
  expect(screen.getByRole('button', { name: 'Book' })).toHaveTextContent(/^Book$/);
});

test('exposes the signed-in identity and a labelled sign-out control', () => {
  const { props } = renderShell();
  expect(screen.getByText('ramesha@campus.edu')).toBeInTheDocument();
  expect(screen.getByText('Institution Administrator')).toBeInTheDocument();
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
  fireEvent.click(within(drawer).getByRole('button', { name: /Timetable/i }));
  expect(props.onNavigate).toHaveBeenCalledWith('timetable');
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

test('personal tools are grouped inside the sidebar navigation', () => {
  const { props } = renderShell({ account: { ...account, id: 'member' } });
  expect(screen.queryByText('Campus operations')).toBeNull();
  const nav = screen.getByRole('navigation', { name: 'Workspace' });
  const personal = within(nav).getByRole('group', { name: 'Personal' });
  expect(within(personal).getAllByRole('button').map(button => button.textContent)).toEqual(['Meetings', 'Notes', 'Reminders']);
  fireEvent.click(screen.getByRole('button', { name: 'Profile' }));
  expect(props.onNavigate).toHaveBeenCalledWith('profile');
  expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
});

test('desktop sidebar toggles while preserving navigation names', () => {
  renderShell();
  fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
  expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByRole('button', { name: 'Search' })).toHaveAttribute('title', 'Search');
  fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
  expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toHaveAttribute('aria-expanded', 'true');
});

test('remembers the icon-only sidebar after remounting', () => {
  const first = renderShell();
  fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
  first.unmount();
  renderShell();
  expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute('aria-expanded', 'false');
  localStorage.removeItem('northstar.sidebar');
});
