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
        <p>This is the existing institution-level Monitor and Analytics for the whole campus. It is not department-filtered, offers no administrator controls, and only reflects records visible to your account under the current server-side access rules. Coverage is never claimed beyond those records.</p>
      </div>
    </div>
    <Monitor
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
