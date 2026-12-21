-- Party invitations are targeted, short-lived and accepted by authenticated
-- recipient identity. The party UUID is never an authorization input.
create table public.friend_party_invites (
  id uuid primary key default gen_random_uuid(),
  party_id uuid not null references public.parties(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes',
  responded_at timestamptz,
  check (sender_id <> recipient_id),
  check (expires_at > created_at)
);
create index friend_party_invites_recipient_state_idx on public.friend_party_invites (recipient_id, status, created_at desc);
create index friend_party_invites_sender_state_idx on public.friend_party_invites (sender_id, status, created_at desc);
create unique index friend_party_invites_one_pending_per_party_idx on public.friend_party_invites (party_id, recipient_id) where status = 'pending';
alter table public.friend_party_invites enable row level security;
revoke all on public.friend_party_invites from anon, authenticated;
grant select on public.friend_party_invites to authenticated;
create policy friend_party_invites_participant_read on public.friend_party_invites for select to authenticated
using ((select auth.uid()) in (sender_id, recipient_id));

do $block$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='friend_party_invites') then
    alter publication supabase_realtime add table public.friend_party_invites;
  end if;
end;
$block$;

create or replace function app_private.send_friend_party_invite(p_friend_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $function$
declare v_user_id uuid := auth.uid(); v_party_id uuid; v_invite_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_friend_id is null or p_friend_id = v_user_id then raise exception 'Invalid invite target' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text, 0));
  select m.party_id into v_party_id from public.party_members m where m.user_id = v_user_id;
  if v_party_id is null then raise exception 'Join a party before inviting a friend' using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_party_id::text || ':' || p_friend_id::text, 3));
  if not exists (select 1 from public.friendships f where f.user_low = least(v_user_id,p_friend_id) and f.user_high = greatest(v_user_id,p_friend_id)) then raise exception 'Friend required' using errcode = '42501'; end if;
  if exists (select 1 from public.party_members m where m.user_id = p_friend_id) then raise exception 'Friend is already in a party' using errcode = '23505'; end if;
  delete from public.friend_party_invites i where i.status = 'pending' and i.expires_at <= now();
  select i.id into v_invite_id from public.friend_party_invites i where i.party_id = v_party_id and i.recipient_id = p_friend_id and i.status = 'pending' and i.expires_at > now() for update;
  if v_invite_id is not null then return v_invite_id; end if;
  insert into public.friend_party_invites (party_id, sender_id, recipient_id) values (v_party_id, v_user_id, p_friend_id) returning id into v_invite_id;
  return v_invite_id;
end;
$function$;

create or replace function app_private.respond_friend_party_invite(p_invite_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $function$
declare
  v_user_id uuid := auth.uid(); v_party_id uuid; v_nickname text; v_color text; v_status text;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_invite_id is null or p_accept is null then raise exception 'Invalid party invite' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text, 0));
  select i.party_id, i.status into v_party_id, v_status
  from public.friend_party_invites i where i.id = p_invite_id and i.recipient_id = v_user_id and i.expires_at > now() for update;
  if v_party_id is null or v_status <> 'pending' then raise exception 'Party invite is unavailable or expired' using errcode = 'P0002'; end if;
  if p_accept then
    perform 1 from public.parties p where p.id = v_party_id for update;
    if not found then raise exception 'Party invite is unavailable or expired' using errcode = 'P0002'; end if;
    if exists (select 1 from public.party_members m where m.user_id = v_user_id) then raise exception 'Already in a party' using errcode = '23505'; end if;
    if (select count(*) from public.party_members m where m.party_id = v_party_id) >= 5 then raise exception 'Party is full' using errcode = '23514'; end if;
    select p.nickname, p.color into v_nickname, v_color from public.profiles p where p.user_id = v_user_id;
    if v_nickname is null then raise exception 'Player profile not found' using errcode = 'P0002'; end if;
    insert into public.party_members (party_id,user_id,role,display_name,color) values (v_party_id,v_user_id,'member',v_nickname,v_color);
    update public.friend_party_invites set status = 'accepted', responded_at = now() where id = p_invite_id;
  else
    update public.friend_party_invites set status = 'declined', responded_at = now() where id = p_invite_id;
  end if;
end;
$function$;

create or replace function app_private.cancel_friend_party_invite(p_invite_id uuid)
returns void language plpgsql security definer set search_path = '' as $function$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  update public.friend_party_invites set status = 'cancelled', responded_at = now()
  where id = p_invite_id and sender_id = v_user_id and status = 'pending' and expires_at > now();
  if not found then raise exception 'Party invite is unavailable or expired' using errcode = 'P0002'; end if;
end;
$function$;

create or replace function app_private.list_friend_party_invites()
returns table (id uuid, direction text, display_name text, status text, created_at timestamptz, expires_at timestamptz)
language sql stable security definer set search_path = '' as $function$
  select i.id, case when i.sender_id = auth.uid() then 'outgoing'::text else 'incoming'::text end,
    p.nickname, i.status, i.created_at, i.expires_at
  from public.friend_party_invites i
  join public.profiles p on p.user_id = case when i.sender_id = auth.uid() then i.recipient_id else i.sender_id end
  where auth.uid() in (i.sender_id,i.recipient_id) and i.expires_at > now()
$function$;

create or replace function app_private.can_join_realtime_topic(p_user_id uuid, p_topic text)
returns boolean language sql stable security definer set search_path = '' as $function$
  select p_user_id is not null and (
    exists (
      select 1 from public.party_members m join public.parties p on p.id = m.party_id
      where m.user_id = p_user_id and (
        p_topic = 'party:' || p.id::text || ':lobby:' || p.active_generation::text
        or exists (select 1 from public.raid_sessions s where s.party_id = p.id and s.generation = p.active_generation and s.expires_at > now() and p_topic = 'party:' || p.id::text || ':session:' || s.id::text || ':' || s.generation::text)
      )
    )
    or exists (
      select 1 from public.friendships f
      where p_topic = 'friend-presence:' || case when f.user_low = p_user_id then f.user_high else f.user_low end::text
        and p_user_id in (f.user_low,f.user_high)
    )
    or p_topic = 'friend-presence:' || p_user_id::text
  )
$function$;

create or replace function public.send_friend_party_invite(p_friend_id uuid)
returns uuid language sql security invoker set search_path = '' as $function$ select app_private.send_friend_party_invite(p_friend_id) $function$;
create or replace function public.respond_friend_party_invite(p_invite_id uuid, p_accept boolean)
returns void language sql security invoker set search_path = '' as $function$ select app_private.respond_friend_party_invite(p_invite_id,p_accept) $function$;
create or replace function public.cancel_friend_party_invite(p_invite_id uuid)
returns void language sql security invoker set search_path = '' as $function$ select app_private.cancel_friend_party_invite(p_invite_id) $function$;
create or replace function public.list_friend_party_invites()
returns table (id uuid, direction text, display_name text, status text, created_at timestamptz, expires_at timestamptz)
language sql security invoker set search_path = '' as $function$ select * from app_private.list_friend_party_invites() $function$;

revoke all on function app_private.send_friend_party_invite(uuid), app_private.respond_friend_party_invite(uuid,boolean), app_private.cancel_friend_party_invite(uuid), app_private.list_friend_party_invites() from public,anon,authenticated;
revoke all on function public.send_friend_party_invite(uuid), public.respond_friend_party_invite(uuid,boolean), public.cancel_friend_party_invite(uuid), public.list_friend_party_invites() from public,anon;
grant execute on function app_private.send_friend_party_invite(uuid), app_private.respond_friend_party_invite(uuid,boolean), app_private.cancel_friend_party_invite(uuid), app_private.list_friend_party_invites() to authenticated;
grant execute on function public.send_friend_party_invite(uuid), public.respond_friend_party_invite(uuid,boolean), public.cancel_friend_party_invite(uuid), public.list_friend_party_invites() to authenticated;
grant execute on function app_private.can_join_realtime_topic(uuid,text) to authenticated, service_role;
