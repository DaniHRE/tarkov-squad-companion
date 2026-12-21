-- Match the previous party server: a request sent back to an existing incoming
-- request accepts it atomically. Identity and current-party checks stay intact.
create or replace function app_private.request_friend(p_target_id uuid)
returns void language plpgsql security definer set search_path = '' as $function$
declare
  v_user_id uuid := auth.uid();
  v_low uuid;
  v_high uuid;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_target_id is null or p_target_id = v_user_id then raise exception 'Invalid friend target' using errcode = '22023'; end if;
  v_low := least(v_user_id, p_target_id);
  v_high := greatest(v_user_id, p_target_id);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_low::text, 2));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_high::text, 2));

  if not exists (select 1 from public.profiles p where p.user_id = p_target_id) then
    raise exception 'Friend target not found' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.party_members mine
    join public.party_members theirs on theirs.party_id = mine.party_id
    where mine.user_id = v_user_id and theirs.user_id = p_target_id
  ) then
    raise exception 'Friend requests are limited to current party members' using errcode = '42501';
  end if;
  if exists (select 1 from public.friendships f where f.user_low = v_low and f.user_high = v_high) then
    raise exception 'Already friends' using errcode = '23505';
  end if;
  if exists (select 1 from public.friend_requests r where r.requester_id = v_user_id and r.recipient_id = p_target_id) then
    raise exception 'Friend request already sent' using errcode = '23505';
  end if;

  delete from public.friend_requests r where r.requester_id = p_target_id and r.recipient_id = v_user_id;
  if found then
    insert into public.friendships (user_low, user_high) values (v_low, v_high) on conflict do nothing;
    return;
  end if;

  insert into public.friend_requests (requester_id, recipient_id)
  values (v_user_id, p_target_id) on conflict do nothing;
end;
$function$;
