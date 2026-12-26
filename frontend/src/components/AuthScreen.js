import React, { useState } from 'react';
import { supabase } from '../lib/supabase';
import env from '../config/env';
import { ArrowRight, CheckCircle2, CircleAlert, Sparkle } from 'lucide-react';
import { Alert, Badge, Button, Field, SegmentedControl } from './ui';

const MODES = [
  { value: 'signin', label: 'Sign in' },
  { value: 'signup', label: 'Create account' },
];

function errorMessage(error) {
  switch (error.code) {
    case 'invalid_credentials': return 'Incorrect email or password. Please try again.';
    case 'email_not_confirmed': return 'Confirm your email using the link in your inbox, then sign in.';
    case 'signup_disabled':
    case 'email_provider_disabled': return 'Email registration is disabled. Contact your campus administrator.';
    case 'user_already_exists': return 'An account already exists for this email. Sign in instead.';
    case 'weak_password': return error.message || 'Choose a stronger password.';
    case 'email_address_invalid': return 'Enter a valid email address.';
    default: return error.status === 429 ? 'Too many attempts. Please try again later.' :
      'Could not reach the account service. Please try again.';
  }
}

export function AuthScreen() {
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const signup = mode === 'signup';

  function switchMode(next) {
    if (busy || mode === next) return;
    setMode(next);
    setPassword('');
    setError('');
    setNotice('');
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    const credentials = { email: email.trim(), password };
    try {
      const { data, error } = signup
        ? await supabase.auth.signUp({
            ...credentials,
            options: { emailRedirectTo: env.authRedirectUrl || window.location.origin },
          })
        : await supabase.auth.signInWithPassword(credentials);
      if (error) throw error;
      if (!data?.session) {
        if (!signup || !data?.user) throw new Error();
        setNotice('Check your inbox for a confirmation link. If you already have an account, sign in below.');
        setMode('signin');
      }
      setPassword('');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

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

        <section className="auth-panel" aria-label="Account access">
          <div className="auth-card">
            <SegmentedControl label="Account action" options={MODES} value={mode} onChange={switchMode} />
            <div className="auth-heading">
              <h2>{signup ? 'Create your account' : 'Welcome back'}</h2>
              <p>{signup ? 'Start exploring campus spaces with your email.' : 'Sign in with the email linked to your account.'}</p>
            </div>
            <form className="auth-form" onSubmit={submit}>
              {notice && <Alert tone="sage" role="status" icon={<CheckCircle2 size={18} />}>{notice}</Alert>}
              <Field id="auth-email" label="Email address">
                <input className="input" type="email" name="email" autoComplete="username" required
                  autoCapitalize="none" spellCheck={false} disabled={busy} value={email}
                  onChange={event => setEmail(event.target.value)} placeholder="you@example.com" />
              </Field>
              <Field id="auth-password" label="Password" hint={signup ? 'Use at least 8 characters.' : undefined}>
                <input className="input" type="password" name="password" required minLength={signup ? 8 : undefined}
                  autoComplete={signup ? 'new-password' : 'current-password'} disabled={busy}
                  value={password} onChange={event => setPassword(event.target.value)} placeholder="••••••••" />
              </Field>
              {error && <Alert tone="clay" role="alert" icon={<CircleAlert size={18} />}>{error}</Alert>}
              <Button type="submit" size="lg" loading={busy} iconAfter={busy ? null : <ArrowRight size={16} aria-hidden="true" />}>
                {busy ? 'Working…' : signup ? 'Create account' : 'Sign in'}
              </Button>
            </form>
            <p className="auth-footnote">
              {signup ? 'Already registered? ' : 'New to Northstar? '}
              <button type="button" className="button-link" disabled={busy} onClick={() => switchMode(signup ? 'signin' : 'signup')}>
                {signup ? 'Back to sign in' : 'Create an account'}
              </button>
            </p>
          </div>
          <p className="auth-note">Your campus assigns access to timetables, bookings and administration.</p>
        </section>
      </div>
    </div>
  );
}

export default AuthScreen;
