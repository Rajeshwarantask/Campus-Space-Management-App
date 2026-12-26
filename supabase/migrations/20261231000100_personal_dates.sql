alter table public.personal_items
  add column starts_at timestamptz,
  add column end_date date,
  add constraint personal_dates_kind check (
    (starts_at is null and end_date is null) or
    (kind in ('note','reminder') and starts_at is not null)
  );

grant insert(starts_at,end_date), update(starts_at,end_date)
  on public.personal_items to authenticated;
