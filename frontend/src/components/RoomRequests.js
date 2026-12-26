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

export function RequestInbox({ timeZone }) {
  const [messages, setMessages] = useState(null);
  const request = React.useRef(0);
  const load = async () => {
    const current = ++request.current;
    setMessages('Loading…');
    const { data, error } = await supabase.rpc('room_request_messages');
    if (current !== request.current) return;
    setMessages(error ? 'Messages unavailable.' : data.length ? data : 'No room requests.');
  };
  return <>
    <button className="secondary-button" type="button" onClick={load} disabled={messages === 'Loading…'}>Room messages</button>
    {messages && <Dialog title="Room messages" onClose={() => { request.current++; setMessages(null); }}>
      {Array.isArray(messages) ? messages.map(item => <article key={item.id}>
        <strong>{item.sent ? 'Sent' : 'Received'} · {item.code}</strong>
        <p>{new Date(item.starts_at).toLocaleString('en-US', { timeZone, dateStyle: 'medium', timeStyle: 'short' })}</p>
        <p style={{ overflowWrap: 'anywhere' }}>{item.message}</p>
      </article>) : <p role="status">{messages}</p>}
    </Dialog>}
  </>;
}
