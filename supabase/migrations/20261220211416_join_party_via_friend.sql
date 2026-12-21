-- Preserve the old online-friend Join Party action without exposing a reusable
-- party code: a current friendship resolves the friend's current party server-side.
create or replace function app_private.join_party_via_friend(p_friend_id uuid, p_nickname text, p_color text default '#a3e635')
returns void language plpgsql security definer set search_path = '' as $function$
declare
  v_user_id uuid := auth.uid();
  v_party_id uuid;
  v_nickname text := btrim(p_nickname);
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_friend_id is null or p_friend_id = v_user_id then raise exception 'Invalid friend target' using errcode = '22023'; end if;
  if char_length(v_nickname) not between 1 and 24 or p_color !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'Invalid profile details' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text, 0));
  if exists (select 1 from public.party_members m where m.user_id = v_user_id) then raise exception 'Already in a party' using errcode = '23505'; end if;
  perform 1 from public.friendships f where f.user_low = least(v_user_id,p_friend_id) and f.user_high = greatest(v_user_id,p_friend_id) for key share;
  if not found then
    raise exception 'Friend required' using errcode = '42501';
  end if;
  select m.party_id into v_party_id from public.party_members m where m.user_id = p_friend_id;
  if v_party_id is null then raise exception 'Friend is not in a party' using errcode = 'P0002'; end if;
  perform 1 from public.parties p where p.id = v_party_id for update;
  if not found or not exists (select 1 from public.party_members m where m.party_id = v_party_id and m.user_id = p_friend_id) then
    raise exception 'Friend is not in a party' using errcode = 'P0002';
  end if;
  if (select count(*) from public.party_members m where m.party_id = v_party_id) >= 5 then raise exception 'Party is full' using errcode = '23514'; end if;
  insert into public.party_members (party_id,user_id,role,display_name,color)
  values (v_party_id,v_user_id,'member',v_nickname,p_color);
end;
$function$;

create or replace function public.join_party_via_friend(p_friend_id uuid, p_nickname text, p_color text default '#a3e635')
returns void language sql security invoker set search_path = '' as $function$ select app_private.join_party_via_friend(p_friend_id,p_nickname,p_color) $function$;
revoke all on function app_private.join_party_via_friend(uuid,text,text) from public,anon,authenticated;
revoke all on function public.join_party_via_friend(uuid,text,text) from public,anon;
grant execute on function app_private.join_party_via_friend(uuid,text,text) to authenticated;
grant execute on function public.join_party_via_friend(uuid,text,text) to authenticated;
