-- Preserve invitation state per friend in the renderer without exposing a
-- party identifier. The counterparty UUID is row-scoped by the existing RLS.
drop function public.list_friend_party_invites();
drop function app_private.list_friend_party_invites();

create function app_private.list_friend_party_invites()
returns table (id uuid, other_user_id uuid, direction text, display_name text, status text, created_at timestamptz, expires_at timestamptz)
language sql stable security definer set search_path = '' as $function$
  select i.id,
    case when i.sender_id = auth.uid() then i.recipient_id else i.sender_id end,
    case when i.sender_id = auth.uid() then 'outgoing'::text else 'incoming'::text end,
    p.nickname, i.status, i.created_at, i.expires_at
  from public.friend_party_invites i
  join public.profiles p on p.user_id = case when i.sender_id = auth.uid() then i.recipient_id else i.sender_id end
  where auth.uid() in (i.sender_id, i.recipient_id) and i.expires_at > now()
$function$;

create function public.list_friend_party_invites()
returns table (id uuid, other_user_id uuid, direction text, display_name text, status text, created_at timestamptz, expires_at timestamptz)
language sql security invoker set search_path = '' as $function$
  select * from app_private.list_friend_party_invites()
$function$;
revoke all on function app_private.list_friend_party_invites() from public, anon, authenticated;
revoke all on function public.list_friend_party_invites() from public, anon;
grant execute on function app_private.list_friend_party_invites() to authenticated;
grant execute on function public.list_friend_party_invites() to authenticated;
