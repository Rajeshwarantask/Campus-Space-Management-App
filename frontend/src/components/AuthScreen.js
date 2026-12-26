import React from 'react';
import { ArrowRight, CheckCircle2, CircleAlert, Sparkle } from 'lucide-react';
import { Alert, Badge, Button, Field, SegmentedControl } from './ui';

const MODES = [
  { value: 'student', label: 'Student' },
  { value: 'faculty', label: 'Faculty / HOD' },
  { value: 'administrator', label: 'Administrator' },
];

const COPY = {
  student: {
    heading: 'Sign in as a student',
    lead: 'Use your registration number and department.',
    identifierLabel: 'Registration number',
    identifierPlaceholder: 'e.g. NSIT-2026-IT-0001',
    autoComplete: 'username',
  },
  faculty: {
    heading: 'Sign in as faculty or HOD',
    lead: 'Use your institutional staff identifier.',
    identifierLabel: 'Institutional identifier',
    identifierPlaceholder: 'e.g. JPIT01',
    autoComplete: 'username',
  },
  administrator: {
    heading: 'Sign in as administrator',
    lead: 'Use your authorized institutional account email.',
    identifierLabel: 'Institutional email',
    identifierPlaceholder: 'name@institution.edu',
    autoComplete: 'email',
  },
};

export function AuthScreen({ mode, setMode, form, setForm, departments = [], onSubmit, busy, error }) {
  const activeMode = COPY[mode] ? mode : 'student';
  const copy = COPY[activeMode];
  const noticeIsConfirmation = error.startsWith('Check');

  return (
    <div className="auth-screen">
      <div className="auth-frame">
        <section className="auth-editorial" aria-labelledby="auth-headline">
          <div className="auth-brand">
            <span className="brand-mark" aria-hidden="true">
              <Sparkle size={18} strokeWidth={1.75} />
            </span>
            <span className="auth-brand-word">northstar</span>
            <span className="auth-brand-tag">Campus atlas</span>
          </div>

          <div className="auth-editorial-copy">
            <p className="eyebrow">Campus resource intelligence</p>
            <h1 id="auth-headline">
              The campus,
              <br />
              <em>in full light.</em>
            </h1>
            <p>
              Academic schedules, reservations and availability in one composed view.
            </p>
          </div>

          <div className="auth-editorial-foot">
            <section className="auth-legend" aria-labelledby="auth-legend-title">
              <h2 id="auth-legend-title">Reading a room</h2>
              <dl>
                <div>
                  <dt>
                    <Badge tone="lavender" dot>
                      Scheduled
                    </Badge>
                  </dt>
                  <dd>Classes recorded in the academic timetable.</dd>
                </div>
                <div>
                  <dt>
                    <Badge tone="powder" dot>
                      Reserved
                    </Badge>
                  </dt>
                  <dd>Confirmed reservations and check-ins.</dd>
                </div>
                <div>
                  <dt>
                    <Badge tone="sage" dot>
                      Available
                    </Badge>
                  </dt>
                  <dd>Free only where the schedule evidence is complete.</dd>
                </div>
              </dl>
            </section>

            <figure className="auth-illustration">
              <img
                src="/images/auth-tower.webp"
                alt="Illustration of a campus clocktower framed by an arch and foliage at dusk"
                width="720"
                height="1280"
                decoding="async"
              />
            </figure>
          </div>
        </section>

        <section className="auth-panel" aria-label="Institutional sign-in">
          <div className="auth-card">
            <SegmentedControl label="Institutional sign-in" options={MODES} value={activeMode} onChange={setMode} />

            <div className="auth-heading">
              <h2>{copy.heading}</h2>
              <p>{copy.lead}</p>
            </div>

            <form className="auth-form" onSubmit={onSubmit}>
              {activeMode === 'student' ? (
                <Field id="auth-department" label="Department">
                  <select
                    className="input"
                    required
                    value={form.departmentCode || ''}
                    onChange={(event) => setForm({ ...form, departmentCode: event.target.value })}
                  >
                    <option value="">Choose your department</option>
                    {departments.map((department) => (
                      <option key={department.id || department.code} value={department.code}>
                        {department.code} · {department.name}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}

              <Field id="auth-identifier" label={copy.identifierLabel}>
                <input
                  className="input"
                  type={activeMode === 'administrator' ? 'email' : 'text'}
                  required
                  autoComplete={copy.autoComplete}
                  value={activeMode === 'administrator' ? form.email : form.identifier}
                  onChange={(event) => setForm(activeMode === 'administrator'
                    ? { ...form, email: event.target.value }
                    : { ...form, identifier: event.target.value })}
                  placeholder={copy.identifierPlaceholder}
                />
              </Field>

              <Field id="auth-password" label="Password">
                <input
                  className="input"
                  type="password"
                  minLength={6}
                  required
                  autoComplete="current-password"
                  value={form.password}
                  onChange={(event) => setForm({ ...form, password: event.target.value })}
                  placeholder="••••••••"
                />
              </Field>

              {error ? (
                <Alert
                  tone={noticeIsConfirmation ? 'sage' : 'clay'}
                  role={noticeIsConfirmation ? 'status' : 'alert'}
                  icon={noticeIsConfirmation ? <CheckCircle2 size={18} /> : <CircleAlert size={18} />}
                >
                  {error}
                </Alert>
              ) : null}

              <Button
                type="submit"
                size="lg"
                loading={busy}
                iconAfter={busy ? null : <ArrowRight size={16} aria-hidden="true" />}
              >
                {busy ? 'Working…' : 'Sign in'}
              </Button>
            </form>

            <p className="auth-footnote">
              Institutional accounts are issued by your institution. Contact your department office or administrator for access.
            </p>
          </div>

          <p className="auth-note">
            Access follows your institutional identity and role.
          </p>
        </section>
      </div>
    </div>
  );
}

export default AuthScreen;
