-- One membership per user, a five-member cap, and one current position per member/session.
-- Position rows are replaced in place and cascade-delete with sessions. No position history.

create table if not exists public.party_positions (
  session_id uuid not null references public.raid_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  map_id text not null check (map_id ~ '^[a-z0-9_-]{1,64}$'),
  x double precision not null check (x between -1000000 and 1000000),
  y double precision not null check (y between -1000000 and 1000000),
  z double precision not null check (z between -1000000 and 1000000),
  rotation double precision not null check (rotation >= 0 and rotation < 360),
  updated_at timestamptz not null default now(),
  primary key (session_id, user_id)
);
alter table public.party_positions enable row level security;
revoke all on public.party_positions from anon, authenticated;
grant select on public.party_positions to authenticated;
create unique index if not exists party_members_one_party_per_user on public.party_members(user_id);
create policy party_positions_select_members on public.party_positions
for select to authenticated using (
  exists (
    select 1 from public.raid_sessions s
    join public.parties p on p.id = s.party_id and p.active_generation = s.generation
    where s.id = party_positions.session_id and s.expires_at > now()
      and party_positions.updated_at > now() - interval '30 seconds'
      and (select app_private.is_party_member(s.party_id, (select auth.uid())))
  )
);

create or replace function app_private.create_party(p_nickname text, p_color text default '#a3e635')
returns uuid language plpgsql security definer set search_path = '' as $function$
declare
  v_user_id uuid := auth.uid();
  v_party_id uuid;
  v_nickname text := btrim(p_nickname);
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if char_length(v_nickname) not between 1 and 24 then raise exception 'Invalid nickname' using errcode = '22023'; end if;
  if p_color !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'Invalid color' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text, 0));
  if exists (select 1 from public.party_members m where m.user_id = v_user_id) then
    raise exception 'Already in a party' using errcode = '23505';
  end if;
  insert into public.parties (owner_id) values (v_user_id) returning id into v_party_id;
  insert into public.party_members (party_id, user_id, role, display_name, color)
  values (v_party_id, v_user_id, 'leader', v_nickname, p_color);
  return v_party_id;
end;
$function$;

create or replace function app_private.redeem_party_invite(p_token text, p_nickname text, p_color text default '#a3e635')
returns uuid language plpgsql security definer set search_path = '' as $function$
declare
  v_user_id uuid := auth.uid();
  v_party_id uuid;
  v_invite_id uuid;
  v_existing_party_id uuid;
  v_nickname text := btrim(p_nickname);
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_token !~ '^[0-9a-f]{64}$' then raise exception 'Invalid or expired invite' using errcode = '22023'; end if;
  if char_length(v_nickname) not between 1 and 24 or p_color !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'Invalid profile details' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text, 0));
  select i.id, i.party_id into v_invite_id, v_party_id
  from public.party_invites i
  where i.token_hash = extensions.digest(decode(p_token, 'hex'), 'sha256')
    and i.expires_at > now() and i.uses_remaining > 0
  for update;
  if v_invite_id is null then raise exception 'Invalid or expired invite' using errcode = '22023'; end if;
  perform 1 from public.parties p where p.id = v_party_id for update;
  if not found then raise exception 'Invalid or expired invite' using errcode = '22023'; end if;
  select m.party_id into v_existing_party_id from public.party_members m where m.user_id = v_user_id;
  if v_existing_party_id is not null then
    if v_existing_party_id = v_party_id then return v_party_id; end if;
    raise exception 'Already in a party' using errcode = '23505';
  end if;
  if (select count(*) from public.party_members m where m.party_id = v_party_id) >= 5 then
    raise exception 'Party is full' using errcode = '23514';
  end if;
  insert into public.party_members (party_id, user_id, role, display_name, color)
  values (v_party_id, v_user_id, 'member', v_nickname, p_color);
  update public.party_invites set uses_remaining = 0 where id = v_invite_id;
  return v_party_id;
end;
$function$;

create or replace function app_private.leave_party()
returns void language plpgsql security definer set search_path = '' as $function$
declare
  v_user_id uuid := auth.uid();
  v_party_id uuid;
  v_role text;
  v_next_leader uuid;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text, 0));
  select m.party_id into v_party_id
  from public.party_members m where m.user_id = v_user_id;
  if v_party_id is null then raise exception 'Not in a party' using errcode = 'P0002'; end if;
  perform 1 from public.parties p where p.id = v_party_id for update;
  select m.role into v_role from public.party_members m
  where m.party_id = v_party_id and m.user_id = v_user_id for update;
  if v_role is null then raise exception 'Not in a party' using errcode = 'P0002'; end if;
  delete from public.party_positions pp using public.raid_sessions s
  where pp.session_id = s.id and s.party_id = v_party_id and pp.user_id = v_user_id;
  delete from public.party_members m where m.party_id = v_party_id and m.user_id = v_user_id;
  if v_role = 'leader' then
    select m.user_id into v_next_leader from public.party_members m
    where m.party_id = v_party_id order by m.joined_at, m.user_id limit 1 for update;
    if v_next_leader is null then
      delete from public.parties p where p.id = v_party_id;
    else
      update public.party_members m set role = 'leader'
      where m.party_id = v_party_id and m.user_id = v_next_leader;
      update public.parties p set owner_id = v_next_leader where p.id = v_party_id;
    end if;
  end if;
end;
$function$;

create or replace function app_private.update_party_position(
  p_session_id uuid, p_map_id text, p_x double precision, p_y double precision,
  p_z double precision, p_rotation double precision
) returns void language plpgsql security definer set search_path = '' as $function$
declare
  v_user_id uuid := auth.uid();
  v_party_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_map_id !~ '^[a-z0-9_-]{1,64}$' or p_x not between -1000000 and 1000000
    or p_y not between -1000000 and 1000000 or p_z not between -1000000 and 1000000
    or p_rotation < 0 or p_rotation >= 360 then
    raise exception 'Invalid position' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text, 0));
  delete from public.party_positions pp where pp.updated_at <= now() - interval '2 minutes';
  select s.party_id into v_party_id
  from public.raid_sessions s join public.parties p
    on p.id = s.party_id and p.active_generation = s.generation
  where s.id = p_session_id and s.expires_at > now() for update of s;
  if v_party_id is null or not app_private.is_party_member(v_party_id, v_user_id) then
    raise exception 'Active party session required' using errcode = '42501';
  end if;
  insert into public.party_positions (session_id, user_id, map_id, x, y, z, rotation, updated_at)
  values (p_session_id, v_user_id, p_map_id, p_x, p_y, p_z, p_rotation, now())
  on conflict (session_id, user_id) do update
  set map_id = excluded.map_id, x = excluded.x, y = excluded.y, z = excluded.z,
      rotation = excluded.rotation, updated_at = excluded.updated_at;
end;
$function$;

create or replace function public.leave_party()
returns void language sql security invoker set search_path = ''
as $function$ select app_private.leave_party(); $function$;
create or replace function public.update_party_position(
  p_session_id uuid, p_map_id text, p_x double precision, p_y double precision,
  p_z double precision, p_rotation double precision
) returns void language sql security invoker set search_path = ''
as $function$ select app_private.update_party_position(p_session_id, p_map_id, p_x, p_y, p_z, p_rotation); $function$;

revoke all on function app_private.leave_party() from public, anon, authenticated;
revoke all on function app_private.update_party_position(uuid, text, double precision, double precision, double precision, double precision) from public, anon, authenticated;
revoke all on function public.leave_party() from public, anon;
revoke all on function public.update_party_position(uuid, text, double precision, double precision, double precision, double precision) from public, anon;
grant execute on function public.leave_party() to authenticated;
grant execute on function public.update_party_position(uuid, text, double precision, double precision, double precision, double precision) to authenticated;
grant execute on function app_private.leave_party() to authenticated;
grant execute on function app_private.update_party_position(uuid, text, double precision, double precision, double precision, double precision) to authenticated;

do $block$
begin
  if not exists (select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'party_positions') then
    alter publication supabase_realtime add table public.party_positions;
  end if;
end;
$block$;
