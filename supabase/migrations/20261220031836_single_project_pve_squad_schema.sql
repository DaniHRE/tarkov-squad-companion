-- One-project PvE party foundation. Session state is current-only and expires.
create schema if not exists app_private;
revoke all on schema app_private from public, anon;
grant usage on schema app_private to authenticated;

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null check (char_length(btrim(nickname)) between 1 and 24),
  color text not null default '#a3e635' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  updated_at timestamptz not null default now()
);

create table public.parties (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  active_generation bigint not null default 1 check (active_generation > 0),
  created_at timestamptz not null default now()
);

create table public.party_members (
  party_id uuid not null references public.parties (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('leader', 'member')),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 24),
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  joined_at timestamptz not null default now(),
  primary key (party_id, user_id)
);
create index party_members_user_id_idx on public.party_members (user_id, party_id);

create table public.party_invites (
  id uuid primary key default gen_random_uuid(),
  party_id uuid not null references public.parties (id) on delete cascade,
  token_hash bytea not null unique,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  uses_remaining smallint not null default 1 check (uses_remaining between 0 and 1),
  check (expires_at > created_at)
);
create index party_invites_expiry_idx on public.party_invites (expires_at);

create table public.raid_sessions (
  id uuid primary key default gen_random_uuid(),
  party_id uuid not null unique references public.parties (id) on delete cascade,
  mode text not null default 'pve' check (mode = 'pve'),
  generation bigint not null check (generation > 0),
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  check (expires_at > created_at and expires_at <= created_at + interval '8 hours')
);
create index raid_sessions_expiry_idx on public.raid_sessions (expires_at);

create table public.raid_map_state (
  session_id uuid not null references public.raid_sessions (id) on delete cascade,
  map_id text not null check (char_length(map_id) between 1 and 128),
  geometry_id text not null check (char_length(geometry_id) between 1 and 128),
  revision bigint not null check (revision > 0),
  state jsonb not null default '{}'::jsonb check (jsonb_typeof(state) = 'object'),
  updated_by uuid not null references auth.users (id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (session_id, map_id, geometry_id),
  check (octet_length(state::text) <= 65536)
);

create table public.quest_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  mode text not null default 'pve' check (mode = 'pve'),
  quest_id text not null check (char_length(quest_id) between 1 and 128),
  objective_id text not null default '' check (char_length(objective_id) <= 128),
  status text not null default 'active' check (status in ('active', 'completed', 'dismissed')),
  updated_at timestamptz not null default now(),
  primary key (user_id, quest_id, objective_id)
);

create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  language text not null default 'pt-BR' check (language in ('pt-BR', 'en')),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 8192),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
alter table public.parties enable row level security;
alter table public.party_members enable row level security;
alter table public.party_invites enable row level security;
alter table public.raid_sessions enable row level security;
alter table public.raid_map_state enable row level security;
alter table public.quest_progress enable row level security;
alter table public.user_preferences enable row level security;

revoke all on public.profiles, public.parties, public.party_members, public.party_invites,
  public.raid_sessions, public.raid_map_state, public.quest_progress, public.user_preferences
  from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select on public.parties, public.party_members, public.raid_sessions, public.raid_map_state to authenticated;
grant select, insert, update, delete on public.quest_progress, public.user_preferences to authenticated;

create function app_private.is_party_member(p_party_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id is not null and exists (
    select 1 from public.party_members m
    where m.party_id = p_party_id and m.user_id = p_user_id
  );
$$;

create function app_private.is_party_leader(p_party_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id is not null and exists (
    select 1 from public.party_members m
    where m.party_id = p_party_id and m.user_id = p_user_id and m.role = 'leader'
  );
$$;
create function app_private.can_join_realtime_topic(p_user_id uuid, p_topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id is not null and exists (
    select 1
    from public.party_members m
    join public.parties p on p.id = m.party_id
    where m.user_id = p_user_id
      and (
        p_topic = 'party:' || p.id::text || ':lobby:' || p.active_generation::text
        or exists (
          select 1 from public.raid_sessions s
          where s.party_id = p.id
            and s.generation = p.active_generation
            and s.expires_at > now()
            and p_topic = 'party:' || p.id::text || ':session:' || s.id::text || ':' || s.generation::text
        )
      )
  );
$$;

revoke all on function app_private.is_party_member(uuid, uuid),
  app_private.is_party_leader(uuid, uuid), app_private.can_join_realtime_topic(uuid, text)
  from public, anon;
grant execute on function app_private.is_party_member(uuid, uuid),
  app_private.is_party_leader(uuid, uuid), app_private.can_join_realtime_topic(uuid, text)
  to authenticated;
create policy profiles_select_own on public.profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy profiles_update_own on public.profiles
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy parties_select_members on public.parties
  for select to authenticated
  using ((select app_private.is_party_member(id, (select auth.uid()))));
create policy party_members_select_members on public.party_members
  for select to authenticated
  using ((select app_private.is_party_member(party_id, (select auth.uid()))));
create policy raid_sessions_select_members on public.raid_sessions
  for select to authenticated
  using (expires_at > now() and (select app_private.is_party_member(party_id, (select auth.uid()))));
create policy raid_map_state_select_members on public.raid_map_state
  for select to authenticated
  using (exists (
    select 1 from public.raid_sessions s
    where s.id = session_id and s.expires_at > now()
      and (select app_private.is_party_member(s.party_id, (select auth.uid())))
  ));

create policy quest_progress_select_own on public.quest_progress
  for select to authenticated using (user_id = (select auth.uid()));
create policy quest_progress_insert_own on public.quest_progress
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy quest_progress_update_own on public.quest_progress
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy quest_progress_delete_own on public.quest_progress
  for delete to authenticated using (user_id = (select auth.uid()));

create policy user_preferences_select_own on public.user_preferences
  for select to authenticated using (user_id = (select auth.uid()));
create policy user_preferences_insert_own on public.user_preferences
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy user_preferences_update_own on public.user_preferences
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy user_preferences_delete_own on public.user_preferences
  for delete to authenticated using (user_id = (select auth.uid()));

create policy party_broadcast_read on realtime.messages
  for select to authenticated
  using (
    extension in ('broadcast', 'presence')
    and (select app_private.can_join_realtime_topic((select auth.uid()), (select realtime.topic())))
  );
create policy party_presence_write on realtime.messages
  for insert to authenticated
  with check (
    extension = 'presence'
    and (select app_private.can_join_realtime_topic((select auth.uid()), (select realtime.topic())))
  );
create function public.create_party(p_nickname text, p_color text default '#a3e635')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_party_id uuid;
  v_nickname text := btrim(p_nickname);
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if char_length(v_nickname) not between 1 and 24 then raise exception 'Invalid nickname' using errcode = '22023'; end if;
  if p_color !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'Invalid color' using errcode = '22023'; end if;

  insert into public.parties (owner_id) values (v_user_id) returning id into v_party_id;
  insert into public.party_members (party_id, user_id, role, display_name, color)
  values (v_party_id, v_user_id, 'leader', v_nickname, p_color);
  return v_party_id;
end;
$$;

create function public.create_party_invite(p_party_id uuid, p_ttl_minutes integer default 60)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_ttl_minutes not between 5 and 1440 then raise exception 'Invite lifetime must be 5–1440 minutes' using errcode = '22023'; end if;
  if not app_private.is_party_leader(p_party_id, v_user_id) then raise exception 'Party leader required' using errcode = '42501'; end if;

  insert into public.party_invites (party_id, token_hash, created_by, expires_at)
  values (p_party_id, extensions.digest(decode(v_token, 'hex'), 'sha256'), v_user_id, now() + make_interval(mins => p_ttl_minutes));
  return v_token;
end;
$$;
create function public.redeem_party_invite(p_token text, p_nickname text, p_color text default '#a3e635')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_party_id uuid;
  v_invite_id uuid;
  v_existing boolean;
  v_nickname text := btrim(p_nickname);
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_token !~ '^[0-9a-f]{64}$' then raise exception 'Invalid or expired invite' using errcode = '22023'; end if;
  if char_length(v_nickname) not between 1 and 24 or p_color !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'Invalid profile details' using errcode = '22023'; end if;

  select i.id, i.party_id into v_invite_id, v_party_id
  from public.party_invites i
  where i.token_hash = extensions.digest(decode(p_token, 'hex'), 'sha256')
    and i.expires_at > now() and i.uses_remaining > 0
  for update;
  if v_invite_id is null then raise exception 'Invalid or expired invite' using errcode = '22023'; end if;

  perform 1 from public.parties p where p.id = v_party_id for update;
  if not found then raise exception 'Invalid or expired invite' using errcode = '22023'; end if;

  select exists (select 1 from public.party_members m where m.party_id = v_party_id and m.user_id = v_user_id) into v_existing;
  if v_existing then return v_party_id; end if;

  if (select count(*) from public.party_members m where m.party_id = v_party_id) >= 4 then
    raise exception 'Party is full' using errcode = '23514';
  end if;

  insert into public.party_members (party_id, user_id, role, display_name, color)
  values (v_party_id, v_user_id, 'member', v_nickname, p_color);
  update public.party_invites set uses_remaining = 0 where id = v_invite_id;
  return v_party_id;
end;
$$;
create function public.start_party_session(p_party_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_generation bigint;
  v_session_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if not app_private.is_party_leader(p_party_id, v_user_id) then raise exception 'Party leader required' using errcode = '42501'; end if;
  select p.active_generation into v_generation from public.parties p where p.id = p_party_id for update;
  if not found then raise exception 'Party not found' using errcode = 'P0002'; end if;

  delete from public.raid_sessions s where s.party_id = p_party_id and s.expires_at <= now();
  if exists (select 1 from public.raid_sessions s where s.party_id = p_party_id) then
    raise exception 'A party session is already active' using errcode = '23505';
  end if;

  insert into public.raid_sessions (party_id, generation, mode, created_by, expires_at)
  values (p_party_id, v_generation, 'pve', v_user_id, now() + interval '8 hours')
  returning id into v_session_id;
  return v_session_id;
end;
$$;

create function public.end_party_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_party_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  select s.party_id into v_party_id from public.raid_sessions s where s.id = p_session_id;
  if v_party_id is null then return; end if;
  if not app_private.is_party_leader(v_party_id, v_user_id) then raise exception 'Party leader required' using errcode = '42501'; end if;
  delete from public.raid_sessions where id = p_session_id;
end;
$$;

create function public.cleanup_expired_party_sessions()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  delete from public.raid_sessions where expires_at <= now();
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.create_party(text, text),
  public.create_party_invite(uuid, integer), public.redeem_party_invite(text, text, text),
  public.start_party_session(uuid), public.end_party_session(uuid), public.cleanup_expired_party_sessions()
  from public, anon;
grant execute on function public.create_party(text, text),
  public.create_party_invite(uuid, integer), public.redeem_party_invite(text, text, text),
  public.start_party_session(uuid), public.end_party_session(uuid)
  to authenticated;
grant execute on function public.cleanup_expired_party_sessions() to postgres;
