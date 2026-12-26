import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Dialog } from './ui';

const labels = { note: 'Notes', reminder: 'Reminders', profile: 'Profile' };
const empty = { body: '', due_at: '' };
function localDate(value) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export default function PersonalTools({ account, kind, onClose }) {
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
        setItems(data);
        if (profile && data.length) setDraft(data[0]);
      } catch {
        if (active) setFeedback('Could not load private information.');
      }
    }
    load();
    return () => { active = false; };
  }, [account.id, kind, profile, retry]);

  async function change(action, item) {
    setBusy(true);
    setFeedback('');
    try {
      const table = supabase.from('personal_items');
      let query;
      if (action === 'delete') query = table.delete();
      else if (action === 'toggle') query = table.update({ done: !item.done });
      else {
        const fields = { body: item.body.trim(), due_at: reminder ? new Date(item.due_at).toISOString() : null };
        query = item.id ? table.update(fields) : table.insert({ ...fields, kind });
      }
      if (item.id) query = query.eq('id', item.id).eq('owner_id', account.id).eq('kind', kind);
      const { data, error } = await query.select('*').single();
      if (error || !data) throw error;
      const rest = items.filter(row => row.id !== data.id);
      setItems(action === 'delete' ? rest : [data, ...rest]);
      if (action === 'save' || (action === 'delete' && draft.id === data.id)) setDraft(profile ? data : empty);
      setFeedback(action === 'delete' ? 'Deleted.' : 'Saved.');
    } catch {
      setFeedback('Change not saved. Verify your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  const rows = reminder && items ? [...items].sort((a, b) => Number(a.done) - Number(b.done) || Date.parse(a.due_at) - Date.parse(b.due_at)) : items;
  return <Dialog eyebrow="Private to you" title={labels[kind]} onClose={onClose}>
    {profile && <p><strong>{account.name}</strong> · {account.role}<br />{account.identifier} {account.email}</p>}
    <div role="status">{feedback || (!items && 'Loading…')}</div>
    {!items && feedback && <button className="secondary-button" onClick={() => setRetry(retry + 1)}>Retry</button>}
    {items && <form className="personal-editor" onSubmit={event => { event.preventDefault(); change('save', draft); }}>
      <label>{profile ? 'Personal details · contact, office or bio' : reminder ? 'Reminder' : 'Note'}
        <textarea required maxLength={4000} rows={3} value={draft.body}
          onChange={event => setDraft({ ...draft, body: event.target.value })} />
      </label>
      {reminder && <label>Due in your local time<input type="datetime-local" required value={draft.due_at}
        onChange={event => setDraft({ ...draft, due_at: event.target.value })} /></label>}
      <div><button className="primary-button" disabled={busy || !draft.body.trim()}>Save {kind}</button>
        {draft.id && !profile && <button type="button" className="text-button" onClick={() => setDraft(empty)}>Cancel edit</button>}</div>
    </form>}
    {!profile && rows && !rows.length && <p>No {labels[kind].toLowerCase()} yet.</p>}
    {!profile && rows?.map(item => <article key={item.id} className="personal-item">
      {reminder && <strong>{item.done ? 'Completed' : Date.parse(item.due_at) < Date.now() ? 'Overdue' : 'Upcoming'} · {new Date(item.due_at).toLocaleString()}</strong>}
      <p>{item.body}</p>
      {reminder && <button disabled={busy} className="text-button" onClick={() => change('toggle', item)}>{item.done ? 'Reopen' : 'Complete'}</button>}
      <button disabled={busy} className="text-button" onClick={() => setDraft({ ...item, due_at: reminder ? localDate(item.due_at) : '' })}>Edit</button>
      <button disabled={busy} className="cancel-button" onClick={() => change('delete', item)}>Delete</button>
    </article>)}
  </Dialog>;
}
