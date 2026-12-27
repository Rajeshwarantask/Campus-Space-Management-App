-- Some installations already have this guard from the original booking schema.
-- Fail on existing overlaps rather than cancelling any user's reservation.
create extension if not exists btree_gist;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.bookings'::regclass
      and conname = 'bookings_no_overlap' and contype = 'x'
  ) then
    alter table public.bookings add constraint bookings_no_overlap
      exclude using gist (
        room_id with =,
        tstzrange(starts_at, ends_at, '[)') with &&
      ) where (status in ('confirmed', 'checked_in'));
  end if;
end $$;
