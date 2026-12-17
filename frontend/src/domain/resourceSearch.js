import { campusDate } from './bookingWindow';
import { campusLocalToUtc, timeRangesOverlap } from './roomAvailability';

export function campusCurrentInterval(now, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(({ type, value }) => [type, value]));
  const start = `${parts.hour}:${parts.minute}:00`;
  const minute = Number(parts.hour) * 60 + Number(parts.minute);
  if (minute >= 1439) return { date: campusDate(now, timeZone), start, end: '24:00:00' };
  const end = `${String(Math.floor((minute + 1) / 60)).padStart(2, '0')}:${String((minute + 1) % 60).padStart(2, '0')}:00`;
  return { date: campusDate(now, timeZone), start, end };
}

export function resolveSearchInterval(date, start, end, timeZone) {
  const startsAt = campusLocalToUtc(date, start, timeZone);
  const endsAt = campusLocalToUtc(date, end, timeZone);
  if (!startsAt || !endsAt || endsAt <= startsAt || !timeRangesOverlap(start, end, start, end)) return null;
  return { start, end, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() };
}

export function filterSearchRooms(rooms, { category = 'all', building = '', floor = '', roomId = '', query = '', minimumCapacity = '', equipment = '', includeInactive = false } = {}) {
  const text = query.trim().toLocaleLowerCase();
  return rooms.filter((room) => {
    if (!includeInactive && (room.is_active === false || room.operational_status === 'retired')) return false;
    if (category !== 'all' && (category === 'unclassified' ? Boolean(room.category) : room.category !== category)) return false;
    if (building && room.building !== building) return false;
    if (floor !== '' && String(room.floor) !== String(floor)) return false;
    if (roomId && room.id !== roomId) return false;
    if (text && ![room.code, room.name].some((value) => String(value || '').toLocaleLowerCase().includes(text))) return false;
    if (minimumCapacity !== '' && (!Number.isFinite(Number(minimumCapacity)) || Number(minimumCapacity) < 0 || room.capacity == null || Number(room.capacity) < Number(minimumCapacity))) return false;
    return !equipment || (Array.isArray(room.equipment) && room.equipment.includes(equipment));
  });
}
