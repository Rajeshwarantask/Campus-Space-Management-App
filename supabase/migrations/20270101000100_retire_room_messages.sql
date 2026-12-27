-- Remove messaging endpoints without deleting historical correspondence.
drop function if exists public.send_room_request(uuid, timestamptz, timestamptz, text);
drop function if exists public.room_request_messages();
drop function if exists public.requestable_rooms(timestamptz, timestamptz);

do $$
begin
  if to_regclass('public.room_messages') is not null then
    lock table public.room_messages in access exclusive mode;
    if exists (select 1 from public.room_messages) then
      create schema if not exists northstar_archive;
      revoke all on schema northstar_archive from public, anon, authenticated;
      revoke all on public.room_messages from public, anon, authenticated;
      alter table public.room_messages set schema northstar_archive;
    else
      drop table public.room_messages;
    end if;
  end if;
end $$;
