-- Keep public RPC routes invoker-rights. Privileged implementations remain
-- in app_private, which is not an exposed PostgREST schema.
alter function public.create_party(text, text) set schema app_private;
alter function public.create_party_invite(uuid, integer) set schema app_private;
alter function public.redeem_party_invite(text, text, text) set schema app_private;
alter function public.start_party_session(uuid) set schema app_private;
alter function public.end_party_session(uuid) set schema app_private;
alter function public.cleanup_expired_party_sessions() set schema app_private;

create function public.create_party(p_nickname text, p_color text default '#a3e635')
returns uuid language sql security invoker set search_path = ''
as $$ select app_private.create_party(p_nickname, p_color); $$;
create function public.create_party_invite(p_party_id uuid, p_ttl_minutes integer default 60)
returns text language sql security invoker set search_path = ''
as $$ select app_private.create_party_invite(p_party_id, p_ttl_minutes); $$;
create function public.redeem_party_invite(p_token text, p_nickname text, p_color text default '#a3e635')
returns uuid language sql security invoker set search_path = ''
as $$ select app_private.redeem_party_invite(p_token, p_nickname, p_color); $$;
create function public.start_party_session(p_party_id uuid)
returns uuid language sql security invoker set search_path = ''
as $$ select app_private.start_party_session(p_party_id); $$;
create function public.end_party_session(p_session_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select app_private.end_party_session(p_session_id); $$;

revoke all on function public.create_party(text, text), public.create_party_invite(uuid, integer),
  public.redeem_party_invite(text, text, text), public.start_party_session(uuid),
  public.end_party_session(uuid)
  from public, anon;
grant execute on function public.create_party(text, text), public.create_party_invite(uuid, integer),
  public.redeem_party_invite(text, text, text), public.start_party_session(uuid),
  public.end_party_session(uuid)
  to authenticated;

create policy party_invites_deny_clients on public.party_invites
  for all to anon, authenticated using (false) with check (false);

create index parties_owner_id_idx on public.parties (owner_id);
create index party_invites_created_by_idx on public.party_invites (created_by);
create index party_invites_party_id_idx on public.party_invites (party_id);
create index raid_sessions_created_by_idx on public.raid_sessions (created_by);
create index raid_map_state_updated_by_idx on public.raid_map_state (updated_by);
