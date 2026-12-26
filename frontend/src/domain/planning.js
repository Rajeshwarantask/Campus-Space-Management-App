import { academicAvailability, createAvailabilityIndex, resourceAvailability } from './availability';
import { filterSearchRooms, resolveSearchInterval } from './resourceSearch';
import { resolvePeriodRange } from './roomAvailability';
import { isBookableResourceCategory } from './resourceCategories';

export function validatePlan(request, terms, periods, timeZone) {
  const errors = [];
  const matchingTerms = terms.filter((term) => request.date >= term.starts_on && request.date <= term.ends_on);
  const term = matchingTerms.length === 1 ? matchingTerms[0] : matchingTerms.find(item => item.id === request.termId);
  if (!term) errors.push('Choose exactly one term covering the selected date.');
  if (!isBookableResourceCategory(request.category)) errors.push('Choose a resource category.');
  const count = Number(request.count);
  if (!Number.isInteger(count) || count < 1 || count > 50) errors.push('Number of rooms must be a whole number from 1 to 50.');
  if (request.capacity !== '' && (!Number.isInteger(Number(request.capacity)) || Number(request.capacity) < 0)) errors.push('Capacity must be a non-negative whole number.');

  const termPeriods = periods.filter((period) => period.term_id === term?.id && period.is_active);
  const periodRange = request.timeMode === 'period' ? resolvePeriodRange(termPeriods, request.startPeriod, request.endPeriod) : null;
  const start = request.timeMode === 'period' ? periodRange?.start : request.start;
  const end = request.timeMode === 'period' ? periodRange?.end : request.end;
  const interval = resolveSearchInterval(request.date, start, end, timeZone);
  if (!interval) errors.push('Choose a valid start and end time or academic period range.');
  return { errors, term, termPeriods, interval };
}

export function evaluatePlan({ request, term, interval, rooms, entries, completeness, reservations, closures, reservationRows, reservationError = false, dataReady = true }) {
  const index = createAvailabilityIndex({ entries, reservations, closures });
  const participant = (kind, identity) => identity ? academicAvailability({ kind, identity, start: interval.start, end: interval.end, entries, completeness, termId: term.id, dataReady, index }) : null;
  const faculty = participant('faculty', request.facultyId);
  const section = participant('section', request.sectionId);
  const participantsReady = [faculty, section].every((item) => !item || item.status === 'free');
  const byRoom = new Map((reservationRows || []).map((row) => [row.room_id, row]));
  const eligible = new Set(filterSearchRooms(rooms, { category: request.category, minimumCapacity: request.capacity, equipment: request.equipment, includeInactive: true }).map((room) => room.id));
  const rows = rooms.filter((room) => room.category === request.category).map((room) => {
    const reasons = [];
    if (!eligible.has(room.id)) {
      if (request.capacity !== '' && (room.capacity == null || Number(room.capacity) < Number(request.capacity))) reasons.push('Capacity does not meet the requirement or is not recorded.');
      if (request.equipment && !(room.equipment || []).includes(request.equipment)) reasons.push('Required equipment is not listed.');
    }
    if (request.building && room.building !== request.building) reasons.push('Outside the preferred building.');
    const availability = resourceAvailability({ room, start: interval.start, end: interval.end, entries, completeness, termId: term.id, dataReady, reservationResult: byRoom.get(room.id), reservationError, reservations, closures, startsAt: interval.startsAt, endsAt: interval.endsAt, index });
    return { room, availability, reasons, suitable: reasons.length === 0 && availability.suitable && participantsReady };
  });
  const suitable = rows.filter((row) => row.suitable);
  const outsideBuilding = rows.filter((row) => request.building && row.room.building !== request.building && row.reasons.length === 1 && row.availability.suitable && participantsReady);
  return { rows, suitable, outsideBuilding, faculty, section, enough: suitable.length >= Number(request.count) };
}

export function alternativePeriods(periods, interval, date, timeZone) {
  const duration = Date.parse(interval.endsAt) - Date.parse(interval.startsAt);
  return periods.map((period) => ({ period, interval: resolveSearchInterval(date, period.starts_at, period.ends_at, timeZone) }))
    .filter((candidate) => candidate.interval && candidate.interval.startsAt !== interval.startsAt && Date.parse(candidate.interval.endsAt) - Date.parse(candidate.interval.startsAt) === duration)
    .slice(0, 3);
}

export function planningHandoff(room, date, interval, periodRange) {
  return {
    room,
    selection: {
      date,
      start: interval.start,
      end: interval.end,
      startPeriodNumber: periodRange?.startPeriodNumber ?? null,
      endPeriodNumber: periodRange?.endPeriodNumber ?? null,
    },
  };
}
