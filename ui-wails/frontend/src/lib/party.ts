import type { SupabaseClient } from '@supabase/supabase-js';
import type { Position } from '../types';

export interface SupabasePartyMember {
  userId: string;
  displayName: string;
  color: string;
  role: 'leader' | 'member';
  joinedAt: string;
  currentMap?: string;
  position?: Position;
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

export interface PartyProfile {
  nickname: string;
  color: string;
}

export async function getPartyProfile(client: SupabaseClient, userId: string): Promise<PartyProfile | null> {
  const { data, error } = await client
    .from('profiles')
    .select('nickname, color')
    .eq('user_id', userId)
    .maybeSingle();
  unwrap(data, error);
  if (!data) return null;
  return { nickname: data.nickname, color: data.color };
}

export async function savePartyProfile(
  client: SupabaseClient,
  userId: string,
  nickname: string,
  color = '#a3e635',
): Promise<PartyProfile> {
  const trimmedNickname = nickname.trim();
  if (!userId) throw new Error('Sign in to save your squad nickname.');
  if (!trimmedNickname || trimmedNickname.length > 24) {
    throw new Error('Display name must contain 1 to 24 characters.');
  }
  const { error } = await client.from('profiles').upsert({
    user_id: userId,
    nickname: trimmedNickname,
    color,
  }, { onConflict: 'user_id' });
  if (error) throw new Error(error.message);
  return { nickname: trimmedNickname, color };
}

async function ensurePartyProfile(client: SupabaseClient, nickname: string, color: string) {
  const { data, error } = await client.auth.getUser();
  if (error) throw new Error(error.message);
  if (!data.user) throw new Error('Sign in to use party features.');
  await savePartyProfile(client, data.user.id, nickname, color);
}

function unwrap<T>(data: T, error: { message: string } | null): T {
  if (error) throw new Error(error.message);
  return data;
}

async function requireUserId(client: SupabaseClient, knownUserId?: string) {
  // Snapshot callers receive this ID from Supabase Auth state. It is only used
  // to scope client queries; RLS still authorizes every database request with
  // auth.uid(). Avoid calling /auth/v1/user on every polling refresh.
  if (knownUserId) return knownUserId;

  const { data, error } = await client.auth.getUser();
  if (error) throw new Error(error.message);
  if (!data.user) throw new Error('Sign in to use party features.');
  return data.user.id;
}

export async function getPartySnapshot(client: SupabaseClient, knownUserId?: string): Promise<SupabasePartySnapshot> {
  const userId = await requireUserId(client, knownUserId);
  const { data: membership, error: membershipError } = await client
    .from('party_members')
    .select('party_id, role')
    .eq('user_id', userId)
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

  const sessionId = sessions?.[0]?.id ?? null;
  let positions: Array<{ user_id: string; map_id: string; x: number; y: number; z: number; rotation: number }> = [];
  if (sessionId) {
    const { data, error } = await client
      .from('party_positions')
      .select('user_id, map_id, x, y, z, rotation')
      .eq('session_id', sessionId);
    unwrap(data, error);
    positions = data ?? [];
  }
  const positionByUser = new Map(positions.map((position) => [position.user_id, position]));

  return {
    partyId: membership.party_id,
    sessionId,
    isLeader: membership.role === 'leader',
    members: (members ?? []).map((member) => {
      const position = positionByUser.get(member.user_id);
      return {
        userId: member.user_id,
        displayName: member.display_name,
        color: member.color,
        role: member.role,
        joinedAt: member.joined_at,
        currentMap: position?.map_id,
        position: position ? { x: position.x, y: position.y, z: position.z, rotation: position.rotation } : undefined,
      };
    }),
  };
}

export async function createParty(
  client: SupabaseClient,
  nickname: string,
  color = '#a3e635',
): Promise<{ partyId: string; inviteCode: string; sessionId: string }> {
  const trimmedNickname = nickname.trim();
  if (!trimmedNickname || trimmedNickname.length > 24) throw new Error('Display name must contain 1 to 24 characters.');
  await ensurePartyProfile(client, trimmedNickname, color);

  const { data, error } = await client.rpc('create_party_with_invite', {
    p_nickname: trimmedNickname,
    p_color: color,
    p_ttl_minutes: 60,
  });
  unwrap(data, error);
  const result = Array.isArray(data) ? data[0] : data;
  if (!result?.party_id || !result?.invite_code || !result?.session_id) {
    throw new Error('Supabase did not return a complete party setup.');
  }
  return { partyId: result.party_id, inviteCode: result.invite_code, sessionId: result.session_id };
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

export async function createPartyInviteForSession(
  client: SupabaseClient,
  partyId: string,
  hasActiveSession: boolean,
): Promise<string> {
  if (!hasActiveSession) await startPartySession(client, partyId);
  return createPartyInvite(client, partyId);
}

export async function joinParty(client: SupabaseClient, inviteCode: string, nickname: string, color = '#a3e635') {
  const enteredCode = inviteCode.trim();
  const compactToken = enteredCode.replace(/-/g, '').toLowerCase();
  const isReadableCode = /^(?:[0-9a-f]{4}(?:-[0-9a-f]{4}){3}|[0-9a-f]{16})$/i.test(enteredCode);
  const isLegacyCode = /^[0-9a-f]{64}$/i.test(enteredCode);
  if (!isReadableCode && !isLegacyCode) {
    throw new Error('Enter the party invite code shown by the party leader.');
  }
  // The hosted RPC accepts the current short code in grouped form; keep its
  // canonical shape at the API boundary. Older 64-character codes stay intact.
  const token = compactToken.length === 16
    ? `${compactToken.slice(0, 4)}-${compactToken.slice(4, 8)}-${compactToken.slice(8, 12)}-${compactToken.slice(12, 16)}`
    : compactToken;
  const trimmedNickname = nickname.trim();
  if (!trimmedNickname || trimmedNickname.length > 24) throw new Error('Display name must contain 1 to 24 characters.');
  await ensurePartyProfile(client, trimmedNickname, color);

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

const mapAliases: Record<string, string> = {
  bigmap: 'customs',
  rezervbase: 'reserve',
  rezerv_base: 'reserve',
  tarkovstreets: 'streets-of-tarkov',
  streets: 'streets-of-tarkov',
  laboratory: 'the-lab',
  labs: 'the-lab',
  groundzero: 'ground-zero',
  sandbox: 'ground-zero',
  sandbox_high: 'ground-zero',
};

export function normalizePartyMapId(name: string): string | null {
  const mapId = name.trim().toLowerCase().replace(/\s+/g, '-');
  if (!mapId) return null;
  const normalized = mapAliases[mapId] ?? (mapId.startsWith('factory') ? 'factory' : mapId);
  return /^[a-z0-9_-]{1,64}$/.test(normalized) ? normalized : null;
}

export async function updatePartyPosition(
  client: SupabaseClient,
  sessionId: string,
  mapName: string,
  position: Position,
): Promise<void> {
  const mapId = normalizePartyMapId(mapName);
  const values = [position.x, position.y, position.z, position.rotation];
  if (!mapId || values.some((value) => !Number.isFinite(value))) return;
  const rotation = ((position.rotation % 360) + 360) % 360;
  const { error } = await client.rpc('update_party_position', {
    p_session_id: sessionId,
    p_map_id: mapId,
    p_x: position.x,
    p_y: position.y,
    p_z: position.z,
    p_rotation: rotation,
  });
  if (error) throw new Error(error.message);
}
