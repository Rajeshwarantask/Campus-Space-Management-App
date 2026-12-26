-- Only the two participants can read messages, through the functions below.
create table public.room_messages (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  sender uuid not null references auth.users(id) on delete cascade,
  message text not null check (length(message) between 1 and 500 and message ~ '[^[:space:]]'),
  created_at timestamptz not null default now(),
  unique (booking_id, sender)
);
alter table public.room_messages enable row level security;
revoke all on public.room_messages from public, anon, authenticated;

-- Match the whole reservation so a request never asks for an unrelated period.
create function public.requestable_rooms(p_start timestamptz, p_end timestamptz)
returns table(room_id uuid) language sql stable security definer set search_path='' as $$
  select b.room_id from public.bookings b
  join public.rooms r on r.id=b.room_id
  join public.booking_policies p on p.id=true
  where public.can_book() and b.user_id <> auth.uid() and b.status='confirmed'
    and b.starts_at=p_start and b.ends_at=p_end and p_start>now()
    and p_end<=now()+make_interval(days=>p.normal_horizon_days)
    and r.is_active and r.operational_status='available'
    and public.calendar_complete((p_start at time zone p.timezone)::date)
    and not public.class_conflict(r.id,p_start at time zone p.timezone,p_end at time zone p.timezone)
    and not exists (select from public.room_closures c where c.room_id=r.id
      and c.starts_at<p_end and c.ends_at>p_start)
    and not exists (select from public.priority_allocations a where a.room_id=r.id
      and a.claimed_booking_id is null and now()<a.release_at and a.starts_at<p_end and a.ends_at>p_start)
    and not exists (select from public.room_messages m where m.booking_id=b.id and m.sender=auth.uid())
$$;

create function public.send_room_request(p_room uuid,p_start timestamptz,p_end timestamptz,p_message text)
returns void language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
  select b.id into target from public.bookings b where b.room_id=p_room and b.starts_at=p_start
    and b.ends_at=p_end and b.status='confirmed' and b.user_id<>auth.uid() for update;
  if target is null or not exists (select from public.requestable_rooms(p_start,p_end) where room_id=p_room)
    then raise exception 'request_unavailable'; end if;
  insert into public.room_messages(booking_id,sender,message) values(target,auth.uid(),trim(p_message));
end $$;

create function public.room_request_messages()
returns table(id uuid,code text,starts_at timestamptz,message text,sent boolean)
language sql stable security definer set search_path='' as $$
  select m.id,r.code::text,b.starts_at,m.message,m.sender=auth.uid()
  from public.room_messages m join public.bookings b on b.id=m.booking_id
  join public.rooms r on r.id=b.room_id
  where auth.uid() in (m.sender,b.user_id)
  order by m.created_at desc
$$;

revoke all on function public.requestable_rooms(timestamptz,timestamptz),
  public.send_room_request(uuid,timestamptz,timestamptz,text), public.room_request_messages() from public, anon;
grant execute on function public.requestable_rooms(timestamptz,timestamptz),
  public.send_room_request(uuid,timestamptz,timestamptz,text), public.room_request_messages() to authenticated;
