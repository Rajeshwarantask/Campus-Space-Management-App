import OverviewStats from '../shared/OverviewStats';
import React, { useMemo, useState } from 'react';
import { departmentPeriodStats } from '../../domain/hodWorkspace';
import { campusDate } from '../../domain/bookingWindow';

export default function HodPeriodStats({ scope, term, now, timeZone, operatingDays, entries, entriesStatus,
  academicData, rooms }) {
  const [weekly, setWeekly] = useState(false);
  const date = campusDate(now, timeZone);
  const stats = useMemo(() => departmentPeriodStats({
    scope, term, rooms, entries, academicData, date, weekly, operatingDays,
    dataReady: entriesStatus === 'ready',
  }), [scope, term, rooms, entries, academicData, date, weekly, operatingDays, entriesStatus]);
  return <OverviewStats label="Department period statistics" weekly={weekly} onRangeChange={setWeekly} items={[
    ['Active rooms', stats.rooms.active],
    ['Free rooms', stats.rooms.free],
    ['Active staff', stats.staff.active],
    ['Free staff', stats.staff.free],
  ].map(([label, value]) => ({ label, value }))} />;
}
