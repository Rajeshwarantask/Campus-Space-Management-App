import React from 'react';
import Monitor from '../Monitor';

// Read-only institution-wide overview: reuses the existing Monitor and Analytics experience.
// No administrator controls, cross-department management actions or department-filtered claims are added.
export default function HodInstitutionOverview({
  mode = 'overview', rooms, bookings, closures, closuresError = '',
  academicData, academicSchema, timetableEntries, timetableSelection, timetableLoading,
  bookingsLoading, bookingsError, timeZone, onScheduleQuery, onNavigate,
}) {
  return <div className="hod-institution">
    <div className="hod-section-head">
      <div>
        <p className="eyebrow">INSTITUTION OVERVIEW · READ-ONLY</p>
        <h2>Institution-wide campus operations.</h2>
        <p>Institution-wide, not department-filtered. No administrator controls.</p>
      </div>
    </div>
    <Monitor
      embedded
      analytics={mode === 'analytics'}
      rooms={rooms}
      bookings={bookings}
      closures={closures}
      academicData={academicData}
      academicSchema={academicSchema}
      timetableSelection={timetableSelection}
      timetableLoading={timetableLoading}
      entries={timetableEntries}
      bookingsLoading={bookingsLoading}
      bookingsError={bookingsError}
      closuresError={closuresError}
      timeZone={timeZone}
      onScheduleQuery={onScheduleQuery}
      onNavigate={onNavigate}
    />
  </div>;
}
