-- Pair-scoped friend relationships. All mutations run through identity-bound RPCs.
create table public.friend_requests (
  requester_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (requester_id, recipient_id), check (requester_id <> recipient_id)
);
create table public.friendships (
  user_low uuid not null references auth.users(id) on delete cascade,
  user_high uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_low, user_high), check (user_low < user_high)
);
create index friend_requests_recipient_created_idx on public.friend_requests (recipient_id, created_at desc);
create index friendships_user_high_idx on public.friendships (user_high);
alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
revoke all on public.friend_requests, public.friendships from anon, authenticated;
grant select on public.friend_requests, public.friendships to authenticated;
create policy friend_requests_participant_read on public.friend_requests for select to authenticated using ((select auth.uid()) in (requester_id, recipient_id));
create policy friendships_participant_read on public.friendships for select to authenticated using ((select auth.uid()) in (user_low, user_high));

do $block$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friend_requests') then
    alter publication supabase_realtime add table public.friend_requests;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friendships') then
    alter publication supabase_realtime add table public.friendships;
  end if;
end;
$block$;

create or replace function app_private.request_friend(p_target_id uuid)
returns void language plpgsql security definer set search_path = '' as $function$
declare v_user_id uuid := auth.uid(); v_low uuid; v_high uuid;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_target_id is null or p_target_id = v_user_id then raise exception 'Invalid friend target' using errcode = '22023'; end if;
  v_low := least(v_user_id, p_target_id); v_high := greatest(v_user_id, p_target_id);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_low::text, 2));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_high::text, 2));
  if not exists (select 1 from public.profiles p where p.user_id = p_target_id) then raise exception 'Friend target not found' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.party_members mine join public.party_members theirs on theirs.party_id = mine.party_id where mine.user_id = v_user_id and theirs.user_id = p_target_id) then raise exception 'Friend requests are limited to current party members' using errcode = '42501'; end if;
  if exists (select 1 from public.friendships f where f.user_low = v_low and f.user_high = v_high) then raise exception 'Already friends' using errcode = '23505'; end if;
  if exists (select 1 from public.friend_requests r where r.requester_id = p_target_id and r.recipient_id = v_user_id) then raise exception 'Accept the incoming friend request first' using errcode = '23505'; end if;
  insert into public.friend_requests (requester_id, recipient_id) values (v_user_id, p_target_id) on conflict do nothing;
end;
$function$;
create or replace function app_private.accept_friend_request(p_requester_id uuid)
returns void language plpgsql security definer set search_path = '' as $function$
declare v_user_id uuid := auth.uid(); v_low uuid; v_high uuid;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_requester_id is null or p_requester_id = v_user_id then raise exception 'Invalid friend request' using errcode = '22023'; end if;
  v_low := least(v_user_id, p_requester_id); v_high := greatest(v_user_id, p_requester_id);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_low::text, 2));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_high::text, 2));
  delete from public.friend_requests r where r.requester_id = p_requester_id and r.recipient_id = v_user_id;
  if not found then raise exception 'Friend request not found' using errcode = 'P0002'; end if;
  insert into public.friendships (user_low, user_high) values (v_low, v_high) on conflict do nothing;
end;
$function$;
create or replace function app_private.list_friends()
returns table (friend_id uuid, display_name text, color text)
language sql stable security definer set search_path = '' as $function$
  select p.user_id, p.nickname, p.color from public.friendships f
  join public.profiles p on p.user_id = case when f.user_low = auth.uid() then f.user_high else f.user_low end
  where auth.uid() in (f.user_low, f.user_high) order by p.nickname, p.user_id
$function$;
create or replace function app_private.list_friend_requests()
returns table (direction text, other_user_id uuid, display_name text, created_at timestamptz)
language sql stable security definer set search_path = '' as $function$
  select 'incoming'::text, r.requester_id, p.nickname, r.created_at from public.friend_requests r join public.profiles p on p.user_id = r.requester_id where r.recipient_id = auth.uid()
  union all
  select 'outgoing'::text, r.recipient_id, p.nickname, r.created_at from public.friend_requests r join public.profiles p on p.user_id = r.recipient_id where r.requester_id = auth.uid()
$function$;

create or replace function app_private.decline_friend_request(p_requester_id uuid)
returns void language plpgsql security definer set search_path = '' as $function$
declare v_user_id uuid := auth.uid(); v_low uuid; v_high uuid;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_requester_id is null or p_requester_id = v_user_id then raise exception 'Invalid friend request' using errcode = '22023'; end if;
  v_low := least(v_user_id, p_requester_id); v_high := greatest(v_user_id, p_requester_id);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_low::text, 2));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_high::text, 2));
  delete from public.friend_requests r where r.requester_id = p_requester_id and r.recipient_id = v_user_id;
  if not found then raise exception 'Friend request not found' using errcode = 'P0002'; end if;
end;
$function$;

create or replace function app_private.cancel_friend_request(p_target_id uuid)
returns void language plpgsql security definer set search_path = '' as $function$
declare v_user_id uuid := auth.uid(); v_low uuid; v_high uuid;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_target_id is null or p_target_id = v_user_id then raise exception 'Invalid friend request' using errcode = '22023'; end if;
  v_low := least(v_user_id, p_target_id); v_high := greatest(v_user_id, p_target_id);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_low::text, 2));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_high::text, 2));
  delete from public.friend_requests r where r.requester_id = v_user_id and r.recipient_id = p_target_id;
  if not found then raise exception 'Friend request not found' using errcode = 'P0002'; end if;
end;
$function$;
create or replace function app_private.remove_friend(p_friend_id uuid)
returns void language plpgsql security definer set search_path = '' as $function$
declare v_user_id uuid := auth.uid(); v_low uuid; v_high uuid;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_friend_id is null or p_friend_id = v_user_id then raise exception 'Invalid friend' using errcode = '22023'; end if;
  v_low := least(v_user_id, p_friend_id); v_high := greatest(v_user_id, p_friend_id);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_low::text, 2));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_high::text, 2));
  delete from public.friendships f where f.user_low = v_low and f.user_high = v_high;
  if not found then raise exception 'Friend not found' using errcode = 'P0002'; end if;
end;
$function$;

create or replace function public.request_friend(p_target_id uuid) returns void language sql security invoker set search_path = '' as $function$ select app_private.request_friend(p_target_id) $function$;
create or replace function public.accept_friend_request(p_requester_id uuid) returns void language sql security invoker set search_path = '' as $function$ select app_private.accept_friend_request(p_requester_id) $function$;
create or replace function public.decline_friend_request(p_requester_id uuid) returns void language sql security invoker set search_path = '' as $function$ select app_private.decline_friend_request(p_requester_id) $function$;
create or replace function public.cancel_friend_request(p_target_id uuid) returns void language sql security invoker set search_path = '' as $function$ select app_private.cancel_friend_request(p_target_id) $function$;
create or replace function public.remove_friend(p_friend_id uuid) returns void language sql security invoker set search_path = '' as $function$ select app_private.remove_friend(p_friend_id) $function$;
create or replace function public.list_friends() returns table (friend_id uuid, display_name text, color text) language sql security invoker set search_path = '' as $function$ select * from app_private.list_friends() $function$;
create or replace function public.list_friend_requests() returns table (direction text, other_user_id uuid, display_name text, created_at timestamptz) language sql security invoker set search_path = '' as $function$ select * from app_private.list_friend_requests() $function$;

revoke all on function app_private.request_friend(uuid), app_private.accept_friend_request(uuid), app_private.decline_friend_request(uuid), app_private.cancel_friend_request(uuid), app_private.remove_friend(uuid), app_private.list_friends(), app_private.list_friend_requests() from public, anon, authenticated;
revoke all on function public.request_friend(uuid), public.accept_friend_request(uuid), public.decline_friend_request(uuid), public.cancel_friend_request(uuid), public.remove_friend(uuid), public.list_friends(), public.list_friend_requests() from public, anon;
grant execute on function public.request_friend(uuid), public.accept_friend_request(uuid), public.decline_friend_request(uuid), public.cancel_friend_request(uuid), public.remove_friend(uuid), public.list_friends(), public.list_friend_requests() to authenticated;
grant execute on function app_private.request_friend(uuid), app_private.accept_friend_request(uuid), app_private.decline_friend_request(uuid), app_private.cancel_friend_request(uuid), app_private.remove_friend(uuid), app_private.list_friends(), app_private.list_friend_requests() to authenticated;
