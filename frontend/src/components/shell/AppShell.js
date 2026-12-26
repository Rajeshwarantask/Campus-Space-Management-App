import React, { useCallback, useMemo, useRef, useState } from 'react';
import { RequestInbox } from '../RoomRequests';
import { MessageSquare, Bell, CalendarDays, NotebookPen, UserRound, LogOut, Menu, Sparkle, X } from 'lucide-react';
import PersonalTools from '../PersonalTools';
import { Alert, Avatar, IconButton, PageHeader, ToastRegion } from '../ui';
import { useFocusTrap } from '../ui/useFocusTrap';
import { navItemForPage, pageMeta, roleLabel } from './navigation';

/*
 * The application frame: a floating sidebar with grouped destinations, a top bar carrying the
 * destination title and its view tabs, and an off-canvas drawer below 1100px. Navigation
 * entries arrive already filtered by the caller's authorisation checks.
 */
export function AppShell({
  messagesTimeZone,
  navigation,
  page,
  tabs = [],
  activeTab = page,
  activeNav,
  onTabChange,
  counts = {},
  onNavigate,
  account,
  onSignOut,
  alert = '',
  onRetry,
  toast = '',
  children,
}) {
  const [navOpen, setNavOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem("northstar.sidebar") === "compact"; }
    catch { return false; }
  });
  const toggleSidebar = () => {
    setCollapsed(!collapsed);
    try { localStorage.setItem("northstar.sidebar", collapsed ? "expanded" : "compact"); }
    catch { /* Storage may be disabled. Keep the current session usable. */ }
  };
  const sidebarRef = useRef(null);
  const meta = pageMeta(page);
  const activeId = activeNav || navItemForPage(page);

  const closeNav = useCallback(() => setNavOpen(false), []);
  const trapKeyDown = useFocusTrap(sidebarRef, { active: navOpen, onEscape: closeNav });

  const [tool, setTool] = useState('');
  const dateLabel = useMemo(
    () => new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date()),
    []
  );

  const navigate = (id) => {
    setNavOpen(false);
    onNavigate(id);
  };

  const drawerProps = navOpen ? { role: 'dialog', 'aria-modal': 'true', onKeyDown: trapKeyDown } : {};

  return (
    <div className={['app-shell', navOpen && 'nav-open', collapsed && 'sidebar-compact'].filter(Boolean).join(' ')}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      {navOpen ? <div className="nav-scrim" aria-hidden="true" onClick={closeNav} /> : null}

      <aside id="app-navigation" ref={sidebarRef} className="shell-sidebar" aria-label="Primary navigation" {...drawerProps}>
        <div className="shell-brand">
          <span className="brand-mark" aria-hidden="true">
            <Sparkle size={18} strokeWidth={1.75} />
          </span>
          <span className="brand-word">northstar</span>
          <IconButton className="sidebar-toggle" label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed} aria-controls="app-navigation" icon={<Menu />}
            onClick={toggleSidebar} />
          <IconButton className="shell-brand-close" label="Close navigation" icon={<X />} onClick={closeNav} />
        </div>

        <nav className="shell-nav" aria-label="Workspace">
          {navigation.map((group) => (
            <div className="shell-group" key={group.id} role="group" aria-labelledby={`nav-group-${group.id}`}>
              <p className="shell-group-label" id={`nav-group-${group.id}`}>
                {group.label}
              </p>
              <ul className="shell-list">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = item.id === activeId;
                  const count = item.count ? counts[item.count] : 0;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="shell-link"
                        title={item.label}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => navigate(item.id)}
                      >
                        <Icon className="icon shell-link-icon" size={18} strokeWidth={1.75} aria-hidden="true" focusable="false" />
                        <span className="shell-link-label">{item.label}</span>
                        {count > 0 ? (
                          <span className="shell-link-count" aria-label={`${count} active`}>
                            {count}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {(account.id || messagesTimeZone) && <div className="shell-group" role="group" aria-label="Personal">
            <p className="shell-group-label">Personal</p>
            <ul className="shell-list">
              {messagesTimeZone && <li>
                <button type="button" className="shell-link" title="Room messages" aria-haspopup="dialog"
                  onClick={() => { closeNav(); setTool('messages'); }}>
                  <MessageSquare className="icon shell-link-icon" size={18} aria-hidden="true" />
                  <span className="shell-link-label">Room messages</span>
                </button>
              </li>}
              {account.id && [
                ['note', 'Notes', NotebookPen],
                ['reminder', 'Reminders', Bell],
                ['profile', 'Profile', UserRound],
              ].map(([id, label, Icon]) => <li key={id}>
                <button type="button" className="shell-link" title={label} aria-haspopup="dialog" onClick={() => { closeNav(); setTool(id); }}>
                  <Icon className="icon shell-link-icon" size={18} strokeWidth={1.75} aria-hidden="true" />
                  <span className="shell-link-label">{label}</span>
                </button>
              </li>)}
            </ul>
          </div>}
        </nav>

        <div className="shell-footer">
          <div className="shell-account">
            <Avatar name={account.name} />
            <div className="shell-account-id">
              <strong title={account.name}>{account.name}</strong>
              {account.name !== roleLabel(account.role) && <span className="sr-only">{roleLabel(account.role)}</span>}
              <span title={account.email}>{account.identifier || account.email}</span>
            </div>
            <IconButton className="shell-signout" label="Sign out" icon={<LogOut />} onClick={onSignOut} />
          </div>
        </div>
      </aside>

      <div className="shell-body">
        <header className="topbar">
          <IconButton
            className="topbar-menu"
            label="Open navigation"
            icon={<Menu />}
            aria-expanded={navOpen}
            aria-controls="app-navigation"
            onClick={() => setNavOpen((open) => !open)}
          />
          <PageHeader eyebrow={meta.group} title={['book', 'book-labs', 'book-halls', 'bookings', 'analytics', 'rooms', 'classrooms', 'labs', 'halls', 'faculty', 'students'].includes(activeTab)
            ? tabs.find(tab => tab.id === activeTab)?.label || meta.title : meta.title} />

          {tabs.length > 1 ? (
            <nav className="topbar-tabs" aria-label={`${meta.title} views`}>
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className="topbar-tab"
                  aria-pressed={activeTab === tab.id}
                  onClick={() => onTabChange && onTabChange(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          ) : null}

          <span className="topbar-today">
            <CalendarDays size={14} aria-hidden="true" />
            <span>{dateLabel}</span>
          </span>
        </header>

        <main id="main-content" className="shell-main" tabIndex={-1}>
          {alert ? (
            <Alert
              role="alert"
              tone="sand"
              action={
                onRetry ? (
                  <button type="button" className="alert-action" onClick={onRetry}>
                    Try again
                  </button>
                ) : null
              }
            >
              {alert}
            </Alert>
          ) : null}
          {children}
        </main>
      </div>

      {tool === 'messages' && messagesTimeZone && <RequestInbox timeZone={messagesTimeZone} onClose={() => setTool('')} />}
      {tool && tool !== 'messages' && account.id && <PersonalTools key={account.id + tool} account={account} kind={tool} onClose={() => setTool('')} />}
      <ToastRegion message={toast} />
    </div>
  );
}

export default AppShell;
