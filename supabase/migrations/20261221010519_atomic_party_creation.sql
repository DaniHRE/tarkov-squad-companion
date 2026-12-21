-- Create the party, one-use invite and initial PvE session as one transaction.
-- The caller supplies profile values only; identity always comes from auth.uid().
create or replace function app_private.create_party_with_invite(
  p_nickname text,
  p_color text default '#a3e635',
  p_ttl_minutes integer default 60
)
returns table (party_id uuid, invite_code text, session_id uuid)
language plpgsql security definer set search_path = '' as $function$
declare
  v_party_id uuid;
  v_invite_code text;
  v_session_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_ttl_minutes not between 5 and 1440 then
    raise exception 'Invite lifetime must be 5–1440 minutes' using errcode = '22023';
  end if;

  v_party_id := app_private.create_party(p_nickname, p_color);
  v_invite_code := app_private.create_party_invite(v_party_id, p_ttl_minutes);
  v_session_id := app_private.start_party_session(v_party_id);
  return query select v_party_id, v_invite_code, v_session_id;
end;
$function$;

create or replace function public.create_party_with_invite(
  p_nickname text,
  p_color text default '#a3e635',
  p_ttl_minutes integer default 60
)
returns table (party_id uuid, invite_code text, session_id uuid)
language sql security invoker set search_path = '' as $function$
  select * from app_private.create_party_with_invite(p_nickname, p_color, p_ttl_minutes)
$function$;

revoke all on function app_private.create_party_with_invite(text, text, integer) from public, anon, authenticated;
revoke all on function public.create_party_with_invite(text, text, integer) from public, anon;
grant execute on function app_private.create_party_with_invite(text, text, integer) to authenticated;
grant execute on function public.create_party_with_invite(text, text, integer) to authenticated;
