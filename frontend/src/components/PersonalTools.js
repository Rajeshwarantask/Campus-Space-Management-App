import React, { useEffect, useState } from 'react';
import { activePeriodsFor, currentPeriodState } from '../domain/teacherWorkspace';
import { shortTime } from './shared/format';
import { supabase } from '../lib/supabase';
import { resolveStudentIdentity } from '../domain/studentWorkspace';
import { roleLabel } from './shell/navigation';
import './PersonalTools.css';

const labels = { note: 'Notes', reminder: 'Reminders', profile: 'Profile' };
const empty = { priority: 'Normal', body: '', start: '', end: '' };

// Keep private fields in the existing owner-only row. Older profiles contain plain text.
const profilePrefix = 'northstar-profile-v1:';
function readProfile(row) {
  if (row.body.startsWith(profilePrefix)) {
    try {
      const { contact, office, bio } = JSON.parse(row.body.slice(profilePrefix.length));
      if ([contact, office, bio].every(value => typeof value === 'string')) {
        return { ...row, contact, office, body: bio };
      }
    } catch { /* Preserve legacy text verbatim. */ }
  }
  return row;
}

function profileBody(item) {
  const contact = item.contact?.trim() || '';
  const office = item.office?.trim() || '';
  const bio = item.body.trim();
  return contact || office ? profilePrefix + JSON.stringify({ contact, office, bio }) : bio;
}
// Keep date ranges in the owner-only row while the date migration rolls out.
const legacyDates = /^northstar-dates-v1:(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z):(\d{4}-\d\d-\d\d)?\n/;
export function readPersonalItem(raw) {
  const row = readDates(raw);
  if (row.kind === 'profile') return row;
  const header = /^northstar-priority-v1:(Important|Medium|Normal)\n/.exec(row.body);
  return { ...row, priority: header?.[1] || 'Normal', body: row.body.slice(header?.[0].length || 0) };
}

function readDates(row) {
  if (row.kind === 'profile' || row.starts_at || row.end_date) return row;
  const match = legacyDates.exec(row.body);
  if (!match || !Number.isFinite(Date.parse(match[1]))) return row;
  return { ...row, starts_at: match[1], end_date: match[2] || null, body: row.body.slice(match[0].length) };
}

function localDate(value) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function CurrentPeriod({ periods, term, timeZone }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const { period, nextPeriod, date } = currentPeriodState({ periods: activePeriodsFor(periods || [], term.id), now, timeZone });
  if (date < term.starts_on || date > term.ends_on) return 'Outside term';
  if (period) return period.display_name + ' · ' + shortTime(period.starts_at) + '–' + shortTime(period.ends_at);
  return nextPeriod ? 'Next · ' + nextPeriod.display_name + ' at ' + shortTime(nextPeriod.starts_at) : 'No current period';
}

function ProfileCard({ timeZone, saved, savedName, children, account, academicData, academicSchema }) {
  const student = account.role === 'student';
  const identity = student && resolveStudentIdentity({ userId: account.id, academicData, academicSchema });
  const term = academicData.terms?.find(item => item.status === 'active');
  const sections = (academicData.sections || []).filter(section =>
    identity?.sectionIds?.includes(section.id) && section.is_active !== false && section.term_id === term?.id);
  const cohort = identity?.status === 'verified' && academicData.cohorts?.find(item =>
    item.id === academicData.studentProfile?.admission_cohort_id);
  const programme = academicData.programmes?.find(item => item.id === cohort?.programme_id);
  const department = academicData.departments?.find(item => item.id === (programme?.department_id || account.departmentId));
  const year = academicData.years?.find(y => y.id === term?.academic_year_id);
  const facts = [
    ['Display name', savedName], ['Email', account.email], ['Role', roleLabel(account.role)],
    ['Department', department?.name], ['Programme', programme?.name], ['Term', [year?.name, term?.name].filter(Boolean).join(' · ')],
    ['Registration number', student && identity.registrationNumber],
    ['Current academic period', student && term && sections.length > 0 &&
      <CurrentPeriod periods={academicData.periods} term={term} timeZone={timeZone} />],
    ['Year of study', student && ([...new Set(sections.map(item => item.year_of_study).filter(Boolean))].join(', ') || 'Unavailable')],
    ['Section', student && (sections.map(item => item.code || item.name).filter(Boolean).join(', ') || 'Not linked')],
    ['Staff ID', !student && account.identifier],
    ['Contact', saved.contact], ['Office or location', saved.office], ['Bio', saved.body],
  ];
  return <section className="personal-card profile-facts">
    <h2>Campus details</h2>
    <dl>{facts.filter(([, value]) => value).map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {children}
  </section>;
}

export default function PersonalTools({ timeZone, onSignOut, account, kind, academicData = {}, academicSchema = {} }) {
  const [editing, setEditing] = useState(false);
  const [savedName, setSavedName] = useState(account.profileName ?? account.name ?? '');
  const [name, setName] = useState(account.profileName ?? account.name ?? '');
  const [items, setItems] = useState(null);
  const [draft, setDraft] = useState(empty);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const profile = kind === 'profile';
  const reminder = kind === 'reminder';

  useEffect(() => {
    let active = true;
    async function load() {
      setFeedback('');
      try {
        const { data, error } = await supabase.from('personal_items').select('*')
          .eq('owner_id', account.id).eq('kind', kind).order('created_at', { ascending: false });
        if (error) throw error;
        if (!active) return;
        setItems(data.map(readPersonalItem));
        if (profile && data.length) setDraft(readProfile(data[0]));
      } catch {
        if (active) setFeedback('Could not load private information.');
      }
    }
    load();
    return () => { active = false; };
  }, [account.id, kind, profile, retry]);

  async function change(action, item) {
    let nameSaved = false;
    const text = item.body.trim();
    const priority = item.priority || 'Normal';
    const body = profile ? profileBody(item) : priority !== 'Normal' || text.startsWith('northstar-')
      ? `northstar-priority-v1:${priority}\n${text}` : text;
    if (body.length > 4000) {
      setFeedback('Shorten your profile details before saving.');
      return;
    }
    if (action === 'save' && item.end && (!item.start || item.end < item.start.slice(0, 10))) {
      setFeedback('Choose a start date on or before the end date.');
      return;
    }
    setBusy(true);
    setFeedback('');
    try {
      if (profile) {
        if (name.trim() !== savedName) {
          const { error } = await supabase.auth.updateUser({ data: { display_name: name.trim() } });
          if (error) throw error;
          nameSaved = true;
          setSavedName(name.trim());
        }
        if (body === (items[0]?.body || '')) {
          setEditing(false);
          setFeedback('Saved.');
          return;
        }
        if (!body) action = 'delete';
      }
      const fields = { body };
      if (action === 'save' && !profile && (item.start || item.starts_at || item.end_date)) {
        fields.starts_at = item.start ? new Date(item.start).toISOString() : null;
        fields.end_date = item.end || null;
        if (reminder) {
          fields.due_at = item.end ? new Date(item.end + 'T23:59:59.999').toISOString() : fields.starts_at;
        }
      }

      function write(values) {
        const table = supabase.from('personal_items');
        let query;
        if (action === 'delete') query = table.delete();
        else if (action === 'toggle') query = table.update({ done: !item.done });
        else query = item.id ? table.update(values) : table.insert({ ...values, kind });
        if (item.id) query = query.eq('id', item.id).eq('owner_id', account.id).eq('kind', kind);
        return query.select('*').single();
      }

      let result = await write(fields);
      // Retry only a definite schema rejection. A timeout may already have committed.
      if ('starts_at' in fields && ['PGRST204', '42703'].includes(result.error?.code)
          && /starts_at|end_date/.test(result.error.message)) {
        const { starts_at, end_date, ...legacy } = fields;
        if (starts_at && (!reminder || end_date)) {
          legacy.body = `northstar-dates-v1:${starts_at}:${end_date || ''}\n${body}`;
          if (legacy.body.length > 4000) {
            setFeedback(`Shorten the ${kind} by ${legacy.body.length - 4000} characters to save these dates.`);
            return;
          }
        }
        result = await write(legacy);
      }
      if (result.error || !result.data) throw result.error;
      const data = readPersonalItem(result.data);
      const rest = items.filter(row => row.id !== data.id);
      setItems(action === 'delete' ? rest : [data, ...rest]);
      if (action === 'save' || (action === 'delete' && draft.id === data.id)) setDraft(profile && action !== 'delete' ? readProfile(data) : empty);
      setEditing(false);
      setFeedback(!profile && action === 'delete' ? 'Deleted.' : 'Saved.');
    } catch (error) {
      if (!nameSaved && error?.code === '42501') {
        setFeedback('Change not saved. Your account lacks permission to update personal items. Contact your campus administrator.');
        return;
      }
      setFeedback(nameSaved ? 'Name saved. Retry saving your personal details.' : error?.code ? `Change not saved (${error.code}). Your draft is still here.` : 'Change not saved. Verify your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  const saved = profile && items?.length ? readProfile(items[0]) : empty;
  const showEditor = !profile || !items || editing || !savedName || !saved.contact || !saved.office || !saved.body;
  const rows = reminder && items ? [...items].sort((a, b) => Number(a.done) - Number(b.done) || Date.parse(a.due_at) - Date.parse(b.due_at)) : items;
  return <section className="page-content personal-page">
    <div className={showEditor ? 'personal-layout' : 'profile-complete'}>
    {profile && <ProfileCard timeZone={timeZone} saved={saved} savedName={savedName} account={account} academicData={academicData} academicSchema={academicSchema}>
      <div className="profile-actions">
        {items && <button type="button" className={editing ? "cancel-button" : "text-button"} disabled={busy} onClick={() => {
          setFeedback('');
          if (editing) { setDraft(saved); setName(savedName); }
          setEditing(!editing);
        }}>{editing ? 'Cancel edit' : 'Edit profile'}</button>}
        {onSignOut && <button type="button" className="cancel-button" disabled={busy} onClick={onSignOut}>Sign out</button>}
      </div>
      {!showEditor && <div role="status">{feedback}</div>}
    </ProfileCard>}
    {showEditor && (
    <section className="personal-card">
    <h2>{profile ? (editing ? 'Edit profile' : 'Complete profile') : draft.id ? 'Edit ' + kind : 'New ' + kind}</h2>
    <div role="status">{feedback || (!items && 'Loading…')}</div>
    {!items && feedback && <button className="secondary-button" onClick={() => setRetry(retry + 1)}>Retry</button>}
    {items && <form className="personal-editor" onSubmit={event => { event.preventDefault(); change('save', draft); }}>
      {profile && (editing || !savedName) && <label>Display name<input required autoComplete="name" maxLength={100}
        value={name} onChange={event => setName(event.target.value)} /></label>}
      {profile && (editing || !saved.contact) && <label>Contact<input type="tel" autoComplete="tel" maxLength={60} value={draft.contact || ''}
          onChange={event => setDraft({ ...draft, contact: event.target.value })} /></label>}
      {profile && (editing || !saved.office) && <label>Office or location<input maxLength={120} value={draft.office || ''}
          onChange={event => setDraft({ ...draft, office: event.target.value })} /></label>}
      {(!profile || editing || !saved.body) && <label>{profile ? 'Bio' : reminder ? 'Reminder' : 'Note'}
        <textarea required={!profile} maxLength={4000} rows={profile ? 3 : 5} value={draft.body}
          onChange={event => setDraft({ ...draft, body: event.target.value })} />
      </label>}
      {!profile && <label>Priority<select value={draft.priority} onChange={event => setDraft({ ...draft, priority: event.target.value })}>
        <option>Normal</option><option>Medium</option><option>Important</option>
      </select></label>}
      {!profile && <div className="personal-dates">
        <label>Start date<input type="datetime-local" required={reminder || !!draft.end} value={draft.start}
          onChange={event => setDraft({ ...draft, start: event.target.value })} /></label>
        <label>End date<input type="date" min={draft.start.slice(0, 10)} value={draft.end}
          onChange={event => setDraft({ ...draft, end: event.target.value })} /></label>
      </div>}
      <div className="personal-actions"><button className="primary-button" disabled={busy || !(profile ? name : draft.body).trim()}>Save {kind}</button>
        {!editing && <button type="button" className="cancel-button" disabled={busy} onClick={() => {
          setDraft(profile ? saved : empty);
          if (profile) setName(savedName);
          setFeedback('');
        }}>{!profile && draft.id ? 'Cancel edit' : 'Cancel'}</button>}</div>
    </form>}
    </section>)}
    {!profile && <section className="personal-card personal-results">
    <h2>{reminder ? 'Your reminders' : 'Your notes'}</h2>
    <div className="personal-list">
    {rows && !rows.length && <p>No {labels[kind].toLowerCase()} yet.</p>}
    {rows?.map(item => {
      const status = item.done ? 'Completed' : Date.parse(item.due_at) < Date.now() ? 'Overdue'
        : Date.parse(item.starts_at) <= Date.now() ? 'In progress' : 'Upcoming';
      const priority = <small className="priority-label" data-level={item.priority}>{item.priority}</small>;
      return <article key={item.id} className="personal-item" data-status={reminder ? status : undefined}>
      {reminder && <div className="reminder-labels">
        <strong className="reminder-status">{status}</strong>
        {priority}
      </div>}
      {(item.starts_at || item.due_at) && <div className="personal-period">
        {new Date(item.starts_at || item.due_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
        {item.end_date && ' – ' + new Date(item.end_date + 'T12:00').toLocaleDateString(undefined, { dateStyle: 'medium' })}
      </div>}
      {!reminder && priority}
      <p>{item.body}</p>
      {reminder && <button disabled={busy} className="text-button" onClick={() => change('toggle', item)}>{item.done ? 'Reopen' : 'Complete'}</button>}
      <button disabled={busy} className="text-button" onClick={() => setDraft({ ...item, start: item.starts_at || item.due_at ? localDate(item.starts_at || item.due_at) : '', end: item.end_date || '' })}>Edit</button>
      <button disabled={busy} className="cancel-button" onClick={() => { if (window.confirm(`Delete this ${kind}?`)) change('delete', item); }}>Delete</button>
    </article>;
    })}
    </div>
    </section>}
    </div>
  </section>;
}
