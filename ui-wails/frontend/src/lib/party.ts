import type { SupabaseClient } from '@supabase/supabase-js';

export interface SupabasePartyMember {
  userId: string;
  displayName: string;
  color: string;
  role: 'leader' | 'member';
  joinedAt: string;
}

export interface SupabasePartySnapshot {
  partyId: string | null;
  sessionId: string | null;
  isLeader: boolean;
  members: SupabasePartyMember[];
}

const emptySnapshot: SupabasePartySnapshot = {
  partyId: null,
  sessionId: null,
  isLeader: false,
  members: [],
};

function unwrap<T>(data: T, error: { message: string } | null): T {
  if (error) throw new Error(error.message);
  return data;
}

async function requireUser(client: SupabaseClient) {
  const { data, error } = await client.auth.getUser();
  if (error) throw new Error(error.message);
  if (!data.user) throw new Error('Sign in to use party features.');
  return data.user;
}

export async function getPartySnapshot(client: SupabaseClient): Promise<SupabasePartySnapshot> {
  const user = await requireUser(client);
  const { data: membership, error: membershipError } = await client
    .from('party_members')
    .select('party_id, role')
    .eq('user_id', user.id)
    .maybeSingle();
  unwrap(membership, membershipError);
  if (!membership) return emptySnapshot;

  const [{ data: members, error: membersError }, { data: sessions, error: sessionError }] = await Promise.all([
    client
      .from('party_members')
      .select('user_id, display_name, color, role, joined_at')
      .eq('party_id', membership.party_id)
      .order('joined_at', { ascending: true }),
    client
      .from('raid_sessions')
      .select('id')
      .eq('party_id', membership.party_id)
      .gt('expires_at', new Date().toISOString())
      .limit(1),
  ]);
  unwrap(members, membersError);
  unwrap(sessions, sessionError);

  return {
    partyId: membership.party_id,
    sessionId: sessions?.[0]?.id ?? null,
    isLeader: membership.role === 'leader',
    members: (members ?? []).map((member) => ({
      userId: member.user_id,
      displayName: member.display_name,
      color: member.color,
      role: member.role,
      joinedAt: member.joined_at,
    })),
  };
}

export async function createParty(
  client: SupabaseClient,
  nickname: string,
  color = '#a3e635',
): Promise<{ partyId: string; inviteCode: string; sessionId: string }> {
  const trimmedNickname = nickname.trim();
  if (!trimmedNickname || trimmedNickname.length > 24) throw new Error('Display name must contain 1 to 24 characters.');

  const { data: partyId, error: createError } = await client.rpc('create_party', {
    p_nickname: trimmedNickname,
    p_color: color,
  });
  unwrap(partyId, createError);
  if (!partyId) throw new Error('Supabase did not return a party ID.');

  const { data: inviteCode, error: inviteError } = await client.rpc('create_party_invite', {
    p_party_id: partyId,
    p_ttl_minutes: 60,
  });
  unwrap(inviteCode, inviteError);
  if (!inviteCode) throw new Error('Supabase did not return a party invite code.');

  const { data: sessionId, error: sessionError } = await client.rpc('start_party_session', {
    p_party_id: partyId,
  });
  unwrap(sessionId, sessionError);
  if (!sessionId) throw new Error('Supabase did not return a party session.');
  return { partyId, inviteCode, sessionId };
}

export async function createPartyInvite(client: SupabaseClient, partyId: string): Promise<string> {
  const { data, error } = await client.rpc('create_party_invite', {
    p_party_id: partyId,
    p_ttl_minutes: 60,
  });
  unwrap(data, error);
  if (!data) throw new Error('Supabase did not return a party invite code.');
  return data;
}

export async function startPartySession(client: SupabaseClient, partyId: string): Promise<string> {
  const { data, error } = await client.rpc('start_party_session', { p_party_id: partyId });
  unwrap(data, error);
  if (!data) throw new Error('Supabase did not return a party session.');
  return data;
}

export async function joinParty(client: SupabaseClient, inviteCode: string, nickname: string, color = '#a3e635') {
  const token = inviteCode.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(token)) throw new Error('Enter the 64-character party invite code.');
  const trimmedNickname = nickname.trim();
  if (!trimmedNickname || trimmedNickname.length > 24) throw new Error('Display name must contain 1 to 24 characters.');

  const { data, error } = await client.rpc('redeem_party_invite', {
    p_token: token,
    p_nickname: trimmedNickname,
    p_color: color,
  });
  unwrap(data, error);
  if (!data) throw new Error('Supabase did not confirm the party invite.');
  return data as string;
}

export async function leaveParty(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc('leave_party');
  if (error) throw new Error(error.message);
}
