import { recordLabel } from '../domain/recordLabels';
import React, { useEffect, useState } from 'react';
import { Button, Field, PageHead } from './ui';
import { loadRoomsWithCategory } from '../services/academicService';
import { filterSearchRooms } from '../domain/resourceSearch';
import { RESOURCE_CATEGORIES, roomCategoryLabel } from '../domain/resourceCategories';

// An authenticated email is not proof of enrolment. Only request the inventory
// allowed by room read policies. No role, academic records or bookings are assumed.
export default function RoomDirectory({ email, onSignOut, onRefresh }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [rooms, setRooms] = useState(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setFailed(false);
    setRooms(null);
    loadRoomsWithCategory().then(({ data, error }) => {
      if (!active) return;
      if (error) setFailed(true);
      else setRooms(data);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [revision]);

  const matches = filterSearchRooms(rooms || [], { query, category });
  return <main className="page-content room-directory">
    <PageHead eyebrow="Northstar" title="Campus directory" actions={<Button variant="secondary" onClick={onSignOut}>Sign out</Button>} />
    <section className="utilization-card">
      <h2>Welcome to Northstar</h2>
      <p>Signed in as {email}. You can explore rooms here. Your campus can link this email to a student or staff record for more access.</p>
      <Button variant="quiet" onClick={onRefresh}>Refresh account access</Button>
    </section>
    <div className="form-grid">
      <Field label="Find a room"><input className="input" type="search" value={query} placeholder="Room code or name" onChange={event => setQuery(event.target.value)} /></Field>
      <Field label="Room type"><select className="input" value={category} onChange={event => setCategory(event.target.value)}>
        <option value="all">All spaces</option>
        {RESOURCE_CATEGORIES.map(item => <option key={item.id} value={item.id}>{item.plural}</option>)}
      </select></Field>
    </div>
    {failed ? <p role="alert">Could not load the directory. <Button variant="quiet" onClick={() => setRevision(value => value + 1)}>Retry</Button></p>
      : !rooms ? <p role="status">Loading rooms…</p>
        : !matches.length ? <p role="status">{rooms.length ? 'No matching spaces.' : 'No spaces are visible to your account yet.'}</p>
          : matches.map(room => <article className="utilization-card" key={room.id}>
            <strong>{recordLabel(room)}</strong>
            <p>{[roomCategoryLabel(room.category), room.building, room.floor != null && 'Floor ' + room.floor, room.capacity && room.capacity + ' seats'].filter(Boolean).join(' · ')}</p>
          </article>)}
  </main>;
}
