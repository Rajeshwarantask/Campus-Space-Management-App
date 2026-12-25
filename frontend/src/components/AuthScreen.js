import React from 'react';
import { ArrowRight, CheckCircle2, CircleAlert, Sparkle } from 'lucide-react';
import { Alert, Badge, Button, Field, SegmentedControl } from './ui';

const MODES = [
  { value: 'signin', label: 'Sign in' },
  { value: 'signup', label: 'Create account' },
];

export function AuthScreen({ mode, setMode, form, setForm, onSubmit, busy, error }) {
  const signingIn = mode === 'signin';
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
              Find space, reserve it with confidence and read academic schedules and campus operations
              in one composed view.
            </p>
          </div>

          <div className="auth-editorial-foot">
            <section className="auth-legend" aria-labelledby="auth-legend-title">
              <h2 id="auth-legend-title">How Northstar reads a room</h2>
              <p>Three separate signals. None of them is guessed.</p>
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

        <section className="auth-panel" aria-label="Account access">
          <div className="auth-card">
            <SegmentedControl label="Account access" options={MODES} value={mode} onChange={setMode} />

            <div className="auth-heading">
              <h2>{signingIn ? 'Sign in to Northstar' : 'Create your account'}</h2>
              <p>{signingIn ? 'Sign in with your campus account to continue.' : 'Use your campus email to get started.'}</p>
            </div>

            <form className="auth-form" onSubmit={onSubmit}>
              <Field id="auth-email" label="Email" hint={signingIn ? undefined : 'Use the address your campus issued to you.'}>
                <input
                  className="input"
                  type="email"
                  required
                  autoComplete="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                  placeholder="you@university.edu"
                />
              </Field>
              <Field id="auth-password" label="Password" hint={signingIn ? undefined : 'At least six characters.'}>
                <input
                  className="input"
                  type="password"
                  minLength={6}
                  required
                  autoComplete={signingIn ? 'current-password' : 'new-password'}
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
                {busy ? 'Working…' : signingIn ? 'Continue' : 'Create account'}
              </Button>
            </form>

            <p className="auth-footnote">
              {signingIn ? 'New to Northstar?' : 'Already have an account?'}{' '}
              <button
                type="button"
                className="button-link"
                onClick={() => setMode(signingIn ? 'signup' : 'signin')}
              >
                {signingIn ? 'Create an account' : 'Sign in instead'}
              </button>
            </p>
          </div>

          <p className="auth-note">
            Access follows your campus identity. Northstar shows only the rooms, schedules and
            reservations your account is permitted to read.
          </p>
        </section>
      </div>
    </div>
  );
}

export default AuthScreen;
