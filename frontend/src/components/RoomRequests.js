import React, { useState } from 'react';
import { supabase } from '../lib/supabase';
import { Dialog } from './ui';

export function RoomRequests({ rows, count, interval }) {
  const [open, setOpen] = useState(false);
  return <div className="booking-summary">
    <strong role="status">{count} free</strong>
    {count < rows.length && <button className="text-button" onClick={() => setOpen(true)}>Request a booked room</button>}
    {open && <RequestDialog rows={rows} start={interval.startsAt.toISOString()} end={interval.endsAt.toISOString()} close={() => setOpen(false)} />}
  </div>;
}

function RequestDialog({ rows, start, end, close }) {
  const [options, setOptions] = useState(null);
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('');
  React.useEffect(() => {
    let active = true;
    supabase.rpc('requestable_rooms', { p_start: start, p_end: end }).then(({ data, error }) => {
      if (!active) return;
      if (error) setStatus('Requests unavailable.');
      else setOptions(data);
    });
    return () => { active = false; };
  }, [start, end]);
  const eligible = rows.filter(({ room }) => options?.some(item => item.room_id === room.id));
  const send = async event => {
    event.preventDefault();
    if (!message.trim() || status === 'Sending…') return;
    const room = event.currentTarget.elements.room.value;
    event.currentTarget.focus();
    setStatus('Sending…');
    const { error } = await supabase.rpc('send_room_request', {
      p_room: room, p_start: start, p_end: end, p_message: message.trim(),
    });
    setStatus(error ? 'Could not send. Check availability again.' : 'Message sent');
  };
  const ready = eligible.length > 0 && status !== 'Message sent';
  return <Dialog title="Request a booked room" onClose={close} onSubmit={send}
    footer={ready && <button type="submit" className="primary-button" disabled={!message.trim() || status === 'Sending…'}>Send request</button>}>
    {ready && <>
      <label>Booked room<select name="room" required>
        {eligible.map(({ room }) => <option key={room.id} value={room.id}>{room.code} · {room.name}</option>)}
      </select></label>
      <label>Message to booking holder<textarea required maxLength={500} rows={4} value={message} onChange={event => setMessage(event.target.value)} /></label>
      <small>The room stays booked until the holder cancels.</small>
    </>}
    <p role="status">{status || (!options ? 'Checking rooms…' : !ready ? 'No other bookings available to request.' : '')}</p>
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
