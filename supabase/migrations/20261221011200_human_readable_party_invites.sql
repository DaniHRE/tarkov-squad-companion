-- Keep new one-use codes easy to share while retaining 64 bits of entropy.
-- Existing 64-hex codes remain redeemable until their original expiry.
create or replace function app_private.create_party_invite(p_party_id uuid, p_ttl_minutes integer default 60)
returns text language plpgsql security definer set search_path = '' as $function$
declare
  v_user_id uuid := auth.uid();
  v_raw text := encode(extensions.gen_random_bytes(8), 'hex');
  v_token text;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_ttl_minutes not between 5 and 1440 then raise exception 'Invite lifetime must be 5–1440 minutes' using errcode = '22023'; end if;
  if not app_private.is_party_leader(p_party_id, v_user_id) then raise exception 'Party leader required' using errcode = '42501'; end if;

  v_token := upper(substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4) || '-' || substr(v_raw, 9, 4) || '-' || substr(v_raw, 13, 4));
  insert into public.party_invites (party_id, token_hash, created_by, expires_at)
  values (p_party_id, extensions.digest(decode(v_raw, 'hex'), 'sha256'), v_user_id, now() + make_interval(mins => p_ttl_minutes));
  return v_token;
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
  v_token text;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_token ~* '^[0-9a-f]{4}(-[0-9a-f]{4}){3}$' then
    v_token := lower(replace(p_token, '-', ''));
  elsif p_token ~ '^[0-9a-f]{64}$' then
    v_token := p_token;
  else
    raise exception 'Invalid or expired invite' using errcode = '22023';
  end if;
  if char_length(v_nickname) not between 1 and 24 or p_color !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'Invalid profile details' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text, 0));
  select i.id, i.party_id into v_invite_id, v_party_id
  from public.party_invites i
  where i.token_hash = extensions.digest(decode(v_token, 'hex'), 'sha256')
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
