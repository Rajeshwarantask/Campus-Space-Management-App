import React, { useEffect, useState } from 'react';
import { RESOURCE_CATEGORIES } from '../domain/resourceCategories';

export default function AvailabilitySummary({ rooms, discover, timeZone, department }) {
  const [snapshot, setSnapshot] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    let timer;
    async function refresh() {
      const now = new Date();
      try {
        const { data, error } = await discover(now.toISOString(), new Date(+now + 60000).toISOString());
        if (error || !Array.isArray(data)) throw Error();
        if (active) setSnapshot({ now, states: new Map(data.map(row => [row.room_id, row.availability_status])) });
      } catch {
        if (active) setSnapshot({ error: true });
      } finally {
        if (active) timer = setTimeout(refresh, 60000);
      }
    }
    refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [discover, attempt]);

  if (!rooms.length) return null;
  return <section className="availability-summary" aria-label="Current space availability">
    <p className="eyebrow">{department ? 'Department' : 'Campus'} availability · {snapshot?.now?.toLocaleTimeString(undefined, { timeZone, hour: '2-digit', minute: '2-digit' }) || timeZone}</p>
    {!snapshot ? <p>Checking spaces…</p> : snapshot.error
      ? <p>Current availability unknown. <button className="text-button" onClick={() => setAttempt(attempt + 1)}>Retry</button></p>
      : <div className="metric-grid">{RESOURCE_CATEGORIES.map(category => {
        const group = rooms.filter(room => room.category === category.id && room.is_active && room.operational_status !== 'retired');
        if (!group.length) return null;
        const states = group.map(room => snapshot.states.get(room.id) || 'unknown');
        const count = status => states.filter(state => state === status).length;
        return <div className="metric-card" key={category.id}>
          <span>{category.plural}</span><strong>{count('available')} free</strong>
          <small>{count('occupied')} occupied · {count('closed') + count('protected')} restricted · {count('unknown')} unknown</small>
        </div>;
      })}</div>}
  </section>;
}
