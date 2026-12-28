import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { campusLocalToUtc } from '../domain/roomAvailability';
import { fetchAllRows } from '../services/academicService';
import './Meetings.css';

const audience = { admin: 'HODs, faculty and students', hod: 'Department faculty and students', faculty: 'Students' };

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
        const { data, error } = await fetchAllRows(supabase.rpc('my_meetings'));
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

export default function Meetings({ role, timeZone, calendar }) {
  const { rows, refresh } = calendar;
  const [editing, setEditing] = useState(false);
  const [key, setKey] = useState('');
  const [people, setPeople] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const upcoming = rows && rows.filter(m => Date.parse(m.ends_at) > Date.now());
  const stamp = new Intl.DateTimeFormat(undefined, { timeZone, dateStyle: 'medium', timeStyle: 'short' });
  function close() {
    setPeople([]);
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
  function add() {
    if (!key.trim() || busy) return;
    run(async () => {
      const { data, error } = await supabase.rpc('find_meeting_participant', { p_key: key.trim() });
      if (error) return setMessage('Lookup unavailable.');
      if (data?.length !== 1) return setMessage('No eligible match.');
      if (people.some(p => p.person === data[0].person)) return setMessage('Already added.');
      setPeople([...people, data[0]]);
      setKey('');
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
        p_start: start.toISOString(), p_end: end.toISOString(), p_people: people.map(p => p.person),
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
    <div className="meeting-actions">
      {audience[role] && !editing && <button className="primary-button" disabled={!rows} onClick={() => {
        setMessage(''); setEditing(true);
      }}>New meeting</button>}
      <button className="secondary-button" disabled={busy} onClick={refresh}>Refresh</button>
      <small>{timeZone}</small>
    </div>
    <div role="status">{message}</div>
    {editing && <form className="personal-card personal-editor" onSubmit={save}>
      <label>Title<input name="title" required maxLength={120} /></label>
      <label>Location or link<input name="location" maxLength={200} /></label>
      <div className="personal-dates">
        <label>Starts<input type="datetime-local" required name="start" /></label>
        <label>Ends<input type="datetime-local" required name="end" /></label>
      </div>
      <div className="meeting-actions">
        <label>{role === 'faculty' ? 'Registration number' : 'Staff ID, registration number'} or email
          <small>{audience[role]}</small>
          <input value={key} disabled={busy} onChange={e => setKey(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /></label>
        <button className="secondary-button" type="button" disabled={busy || !key.trim()} onClick={add}>Add</button>
      </div>
      <div className="meeting-actions">{people.map(p => <button type="button" className="secondary-button"
        key={p.person} disabled={busy} aria-label={'Remove ' + p.label}
        onClick={() => setPeople(people.filter(item => item.person !== p.person))}>{p.label} · {p.identifier} ×</button>)}</div>
      <div className="meeting-actions">
        <button className="primary-button" disabled={busy || !people.length || !!key.trim()}>Schedule meeting</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={close}>Cancel</button>
      </div>
    </form>}
    <section className="personal-card">
      <h2>Upcoming meetings{upcoming && ' · ' + upcoming.length}</h2>
      <div className="meeting-list">
        {upcoming?.length ? upcoming.map(m => <article key={m.id} className="meeting-actions">
          <div><strong>{m.title}</strong>
            <p>{stamp.formatRange(new Date(m.starts_at), new Date(m.ends_at))}</p>
            {m.location && <p>{m.location}</p>}
            <small>{m.hosting ? 'Guests · ' + m.guests.join(', ') : 'Host · ' + m.host_name}</small>
          </div>
          {m.hosting && <button disabled={busy || editing} className="cancel-button" onClick={() => cancel(m.id)}>Cancel meeting</button>}
        </article>) : rows === false ? 'Meetings unavailable' : rows ? 'No upcoming meetings' : 'Loading…'}
      </div>
    </section>
  </div>;
}
