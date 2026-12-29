import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { campusLocalToUtc } from '../domain/roomAvailability';
import { fetchAllRows } from '../services/academicService';
import './Meetings.css';

const audience = { admin: ['hod', 'faculty', 'student'], hod: ['faculty', 'student'], faculty: ['student'] };
const roleLabels = { hod: 'HOD', faculty: 'Faculty', student: 'Student' };

export function useMeetings(enabled) {
  const [rows, setRows] = useState(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let loading = false;
    async function load() {
      if (loading) return;
      loading = true;
      try {
        const { data, error } = await fetchAllRows(supabase.rpc('list_meetings', { p_history: false }));
        if (error || !Array.isArray(data)) throw new Error();
        if (active) setRows(data);
      } catch {
        if (active) setRows(false);
      } finally { loading = false; }
    }
    load();
    const timer = setInterval(load, 60000);
    window.addEventListener('focus', load);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', load);
    };
  }, [enabled, revision]);
  return { rows, refresh: () => setRevision(n => n + 1) };
}

export default function Meetings({ role, timeZone, calendar, canCreate = Boolean(audience[role]) }) {
  const { rows, refresh } = calendar;
  const [editing, setEditing] = useState(false);
  const [key, setKey] = useState('');
  const [inviteeType, setInviteeType] = useState(audience[role]?.[0]);
  const [department, setDepartment] = useState('');
  const [departments, setDepartments] = useState([]);
  const [year, setYear] = useState('');
  const [section, setSection] = useState('');
  const [sections, setSections] = useState([]);
  const [matches, setMatches] = useState(null);
  const [view, setView] = useState('meetings');
  const [history, setHistory] = useState(null);
  const [people, setPeople] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const upcoming = rows && rows.filter(m => Date.parse(m.ends_at) > Date.now());
  const stamp = new Intl.DateTimeFormat(undefined, { timeZone, dateStyle: 'medium', timeStyle: 'short' });
  useEffect(() => {
    if (!editing || inviteeType === 'faculty') return undefined;
    let active = true;
    async function loadSections() {
      try {
        const lookupHods = inviteeType === 'hod';
        const rpc = lookupHods ? 'meeting_lookup_departments' : 'meeting_lookup_sections';
        const { data, error } = await fetchAllRows(supabase.rpc(rpc));
        if (active && !error) (lookupHods ? setDepartments : setSections)(data || []);
      } catch {
        // Name and identifier lookup still works if filters cannot load.
      }
    }
    loadSections();
    return () => { active = false; };
  }, [editing, inviteeType]);

  useEffect(() => {
    if (view !== 'history') return undefined;
    let active = true;
    async function loadHistory() {
      try {
        const { data, error } = await fetchAllRows(supabase.rpc('list_meetings', { p_history: true }));
        if (active) setHistory(error ? false : data);
      } catch {
        if (active) setHistory(false);
      }
    }
    loadHistory();
    return () => { active = false; };
  }, [view]);

  const years = [...new Set(sections.map(item => item.year_of_study).filter(Boolean))];
  const sectionOptions = sections.filter(item => !year || String(item.year_of_study) === year);
  const displayed = view === 'history' ? history : rows === false ? false : upcoming;
  const canSearch = !busy && (inviteeType === 'hod' ? Boolean(department) : Boolean(key.trim()));
  function close() {
    setInviteeType(audience[role]?.[0]);
    setDepartment('');
    setPeople([]);
    setYear('');
    setSection('');
    setMatches(null);
    setKey('');
    setEditing(false);
    setMessage('');
  }
  async function run(action) {
    setBusy(true);
    setMessage('');
    try { await action(); }
    catch { setMessage('Could not save changes.'); }
    finally { setBusy(false); }
  }
  function search() {
    if (!canSearch) return;
    run(async () => {
      setMatches(null);
      const { data, error } = await supabase.rpc('search_meeting_participants', {
        p_key: key.trim(), p_role: inviteeType, p_department: department || null,
        p_year: year ? Number(year) : null, p_section: section || null,
      });
      if (error) return setMessage('Lookup unavailable.');
      setMatches(data || []);
    });
  }
  function save(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const instant = name => campusLocalToUtc(...fields.get(name).split('T'), timeZone);
    const start = instant('start'), end = instant('end');
    if (!start || !end || start <= new Date() || end <= start) return setMessage('Choose valid future times.');
    if (!fields.get('title').trim()) return setMessage('Enter a title.');
    run(async () => {
      const { error } = await supabase.rpc('schedule_meeting', {
        p_title: fields.get('title').trim(), p_location: fields.get('location').trim(),
        p_description: fields.get('description').trim(), p_start: start.toISOString(), p_end: end.toISOString(), p_people: people.map(p => p.person),
      });
      if (error) return setMessage('Check participants and times.');
      close();
      setMessage('Meeting scheduled.');
      refresh();
    });
  }
  function cancel(id) {
    if (!window.confirm('Cancel this meeting for everyone?')) return;
    run(async () => {
      const { error } = await supabase.rpc('cancel_meeting', { p_id: id });
      if (error) throw error;
      refresh();
      setMessage('Meeting cancelled.');
    });
  }
  return <div className="meeting-page">
    <div className="meeting-actions meeting-toolbar">
      <div className="meeting-views" role="group" aria-label="Meeting view">
        <button className="secondary-button" aria-pressed={view === 'meetings'} onClick={() => setView('meetings')}>Meetings</button>
        <button className="secondary-button" aria-pressed={view === 'history'} disabled={editing} onClick={() => setView('history')}>History</button>
      </div>
      {view === 'meetings' && canCreate && !editing && <button className="primary-button" disabled={!rows} onClick={() => {
        setMessage(''); setEditing(true);
      }}>New meeting</button>}
      {view === 'meetings' && <button className="secondary-button" disabled={busy} onClick={refresh}>Refresh</button>}
    </div>
    <div role="status">{message}</div>
    {editing && canCreate && <form className="personal-card personal-editor" onSubmit={save}>
      <div className="meeting-form-columns">
        <div className="meeting-fields">
          <label>Title<input name="title" required maxLength={120} /></label>
          <label>Description<textarea name="description" rows={3} maxLength={2000} /></label>
          <div className="personal-dates">
            <label>Starts<input type="datetime-local" required name="start" /></label>
            <label>Ends<input type="datetime-local" required name="end" /></label>
          </div>
        </div>
        <div className="meeting-fields">
          <label>Location or link<input name="location" maxLength={200} /></label>
          {audience[role]?.length > 1 && <label>Invitee type
            <select value={inviteeType} disabled={busy} onChange={event => {
              setInviteeType(event.target.value);
              setKey(''); setYear(''); setSection(''); setDepartment(''); setMatches(null);
            }}>
              {audience[role].map(type => <option key={type} value={type}>{roleLabels[type]}</option>)}
            </select>
          </label>}
          <div className="meeting-lookup">
            <label>Name, ID or email
              <input value={key} disabled={busy} maxLength={320}
                onChange={event => { setKey(event.target.value); setMatches(null); }}
                onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); search(); } }} />
            </label>
            {inviteeType === 'hod' && <label>Department
              <select value={department} disabled={busy} onChange={event => {
                setDepartment(event.target.value); setMatches(null);
              }}>
                <option value="">Choose a department</option>
                {departments.map(item => <option key={item.department_id} value={item.department_id}>{item.label}</option>)}
              </select>
            </label>}
            {inviteeType === 'student' && <><label>Year
              <select value={year} disabled={busy} onChange={event => {
                setYear(event.target.value); setSection(''); setMatches(null);
              }}>
                <option value="">All years</option>
                {years.map(value => <option key={value} value={value}>Year {value}</option>)}
              </select>
            </label>
            <label>Section
              <select value={section} disabled={busy} onChange={event => {
                setSection(event.target.value); setMatches(null);
              }}>
                <option value="">All sections</option>
                {sectionOptions.map(item => <option key={item.section_id} value={item.section_id}>{item.code}</option>)}
              </select>
            </label>
            </>}
            <button className="secondary-button" type="button" disabled={!canSearch} onClick={search}>Search</button>
          </div>
          {matches && <div className="meeting-list" aria-label="Search results">
            {!matches.length && <p role="status">No eligible matches</p>}
            {matches.length > 30 && <p role="status">Showing 30 matches. Refine your search.</p>}
            {matches.slice(0, 30).map(person => {
              const added = people.some(item => item.person === person.person);
              return <div key={person.person} className="meeting-person">
                <span>{[person.label, person.identifier, person.sections?.join(', ')].filter(Boolean).join(' · ')}</span>
                <button type="button" className="text-button" aria-label={'Add ' + person.label}
                  disabled={busy || added} onClick={() => setPeople(items => [...items, person])}>
                  {added ? 'Added' : 'Add'}
                </button>
              </div>;
            })}
          </div>}
          <section aria-label="Invitees">
            <h2>Invitees</h2>
            <div className="meeting-list meeting-invitees">
              {!people.length && <p>No invitees selected</p>}
              {people.map(person => <div className="meeting-person" key={person.person}>
                <span>{[person.label, person.identifier].filter(Boolean).join(' · ')}</span>
                <button type="button" className="text-button" disabled={busy} aria-label={'Remove ' + person.label}
                  onClick={() => setPeople(items => items.filter(item => item.person !== person.person))}>Remove</button>
              </div>)}
            </div>
          </section>
        </div>
      </div>
      <div className="meeting-actions">
        <button className="primary-button" disabled={busy || !people.length}>Schedule meeting</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={close}>Cancel</button>
      </div>
    </form>}
    <section className="personal-card">
      <h2>{view === 'history' ? 'Meeting history' : 'Upcoming meetings'}</h2>
      <div className="meeting-list">
        {displayed?.length ? displayed.map(m => <article key={m.id} className="meeting-actions">
          <div><strong>{m.title}</strong>
            <p>{stamp.formatRange(new Date(m.starts_at), new Date(m.ends_at))}</p>
            {m.location && <p>{m.location}</p>}
            {m.description && <p className="meeting-description">{m.description}</p>}
            {m.cancelled && <p>Cancelled</p>}
            <small>{m.hosting ? 'Guests · ' + m.guests.join(', ') : 'Host · ' + m.host_name}</small>
          </div>
          {m.hosting && view === 'meetings' && <button disabled={busy || editing} className="cancel-button" onClick={() => cancel(m.id)}>Cancel meeting</button>}
        </article>) : displayed === false ? 'Meetings unavailable' : displayed ? (view === 'history' ? 'No past meetings' : 'No upcoming meetings') : 'Loading…'}
      </div>
    </section>
  </div>;
}
