import React, { useState } from 'react';
import { supabase } from '../lib/supabase';
import { Dialog } from './ui';

export function RequestDialog({ room, start, end, close, onSent }) {
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('');
  const send = async event => {
    event.preventDefault();
    if (!message.trim() || status === 'Sending…') return;
    event.currentTarget.focus();
    setStatus('Sending…');
    const { error } = await supabase.rpc('send_room_request', {
      p_room: room.id, p_start: start, p_end: end, p_message: message.trim(),
    });
    if (!error) onSent();
    setStatus(error ? 'Could not send. Check availability again.' : 'Message sent');
  };
  const ready = status !== 'Message sent';
  return <Dialog title={`Request ${room.code} · ${room.name}`} onClose={close} onSubmit={send}
    footer={ready && <button type="submit" className="primary-button" disabled={!message.trim() || status === 'Sending…'}>Send request</button>}>
    {ready && <>
      <label>Message to booking holder<textarea required maxLength={500} rows={4} value={message} onChange={event => setMessage(event.target.value)} /></label>
      <small>The room stays booked until the holder cancels.</small>
    </>}
    {status && <p role="status">{status}</p>}
  </Dialog>;
}

export function RequestInbox({ timeZone, onClose }) {
  const [messages, setMessages] = useState('Loading…');
  React.useEffect(() => {
    let active = true;
    supabase.rpc('room_request_messages').then(({ data, error }) => {
      if (active) setMessages(error ? 'Messages unavailable.' : data?.length ? data : 'No room requests.');
    });
    return () => { active = false; };
  }, []);
  return <Dialog title="Room messages" onClose={onClose}>
      {Array.isArray(messages) ? messages.map(item => <article key={item.id}>
        <strong>{item.sent ? 'Sent' : 'Received'} · {item.code}</strong>
        <p>{new Date(item.starts_at).toLocaleString('en-US', { timeZone, dateStyle: 'medium', timeStyle: 'short' })}</p>
        <p style={{ overflowWrap: 'anywhere' }}>{item.message}</p>
      </article>) : <p role="status">{messages}</p>}
  </Dialog>;
}
