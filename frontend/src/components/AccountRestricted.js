import React from 'react';
import { LogOut, ShieldAlert } from 'lucide-react';
import { Button, PageHead } from './ui';

/*
 * Fail-closed landing surface for suspended, unassigned or unverified accounts. No navigation,
 * data workspaces or actions are rendered because the database role resolution returned no
 * institutional capability.
 */
export default function AccountRestricted({ role, name, email, reason, onSignOut }) {
  return (
    <main className="page-content restricted-screen" id="main-content">
      <PageHead title="Institutional access" actions={<span className="pill">Not active</span>} />
      <section className="utilization-card restricted-card" aria-labelledby="restricted-title">
        <div className="card-heading">
          <div>
            <p className="eyebrow">ACCOUNT STATUS</p>
            <h2 id="restricted-title">{role === 'suspended' ? 'Account suspended' : 'No institutional access'}</h2>
          </div>
          <ShieldAlert size={22} aria-hidden="true" />
        </div>
        <p>{reason}</p>
        <p className="muted">
          {name ? `${name} · ` : ''}{email || ''}
        </p>
        <Button variant="secondary" onClick={onSignOut} icon={<LogOut size={16} aria-hidden="true" />}>
          Sign out
        </Button>
      </section>
    </main>
  );
}
