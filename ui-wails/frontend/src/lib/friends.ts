import type { SupabaseClient } from '@supabase/supabase-js';

export interface FriendRecord {
  clientId: string;
  displayName: string;
  color: string;
  online: boolean;
  inParty: boolean;
}

export interface FriendRequestRecord {
  clientId: string;
  displayName: string;
  direction: 'incoming' | 'outgoing';
  createdAt: string;
}

export interface FriendPartyInviteRecord {
  id: string;
  otherUserId: string;
  direction: 'incoming' | 'outgoing';
  displayName: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  createdAt: string;
  expiresAt: string;
}

export interface SocialSnapshot {
  friends: FriendRecord[];
  requests: FriendRequestRecord[];
  partyInvites: FriendPartyInviteRecord[];
}

export async function ensureProfile(client: SupabaseClient, nickname: string, color: string) {
  const displayName = nickname.trim();
  if (!displayName || displayName.length > 24) throw new Error('Display name must contain 1 to 24 characters.');
  const { data, error } = await client.auth.getUser();
  if (error) throw new Error(error.message);
  if (!data.user) throw new Error('Sign in to use party features.');
  const { error: profileError } = await client.from('profiles').upsert({
    user_id: data.user.id,
    nickname: displayName,
    color,
  }, { onConflict: 'user_id' });
  if (profileError) throw new Error(profileError.message);
}

export async function getSocialSnapshot(client: SupabaseClient): Promise<SocialSnapshot> {
  const [friendsResult, requestsResult, invitesResult] = await Promise.all([
    client.rpc('list_friends'),
    client.rpc('list_friend_requests'),
    client.rpc('list_friend_party_invites'),
  ]);
  if (friendsResult.error) throw new Error(friendsResult.error.message);
  if (requestsResult.error) throw new Error(requestsResult.error.message);
  if (invitesResult.error) throw new Error(invitesResult.error.message);

  const friendRows = (friendsResult.data ?? []) as Array<{ friend_id: string; display_name: string; color: string }>;
  const requestRows = (requestsResult.data ?? []) as Array<{ other_user_id: string; display_name: string; direction: 'incoming' | 'outgoing'; created_at: string }>;
  const inviteRows = (invitesResult.data ?? []) as Array<{ id: string; other_user_id: string; direction: 'incoming' | 'outgoing'; display_name: string; status: FriendPartyInviteRecord['status']; created_at: string; expires_at: string }>;

  return {
    friends: friendRows.map((friend) => ({
      clientId: friend.friend_id,
      displayName: friend.display_name,
      color: friend.color,
      online: false,
      inParty: false,
    })),
    requests: requestRows.map((request) => ({
      clientId: request.other_user_id,
      displayName: request.display_name,
      direction: request.direction,
      createdAt: request.created_at,
    })),
    partyInvites: inviteRows.map((invite) => ({
      id: invite.id,
      otherUserId: invite.other_user_id,
      direction: invite.direction,
      displayName: invite.display_name,
      status: invite.status,
      createdAt: invite.created_at,
      expiresAt: invite.expires_at,
    })),
  };
}

export async function requestFriend(client: SupabaseClient, friendId: string) {
  const { error } = await client.rpc('request_friend', { p_target_id: friendId });
  if (error) throw new Error(error.message);
}

export async function respondFriendRequest(client: SupabaseClient, requesterId: string, accept: boolean) {
  const { error } = await client.rpc(accept ? 'accept_friend_request' : 'decline_friend_request', { p_requester_id: requesterId });
  if (error) throw new Error(error.message);
}

export async function cancelFriendRequest(client: SupabaseClient, targetId: string) {
  const { error } = await client.rpc('cancel_friend_request', { p_target_id: targetId });
  if (error) throw new Error(error.message);
}

export async function removeFriend(client: SupabaseClient, friendId: string) {
  const { error } = await client.rpc('remove_friend', { p_friend_id: friendId });
  if (error) throw new Error(error.message);
}

export async function sendFriendPartyInvite(client: SupabaseClient, friendId: string) {
  const { data, error } = await client.rpc('send_friend_party_invite', { p_friend_id: friendId });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function respondFriendPartyInvite(client: SupabaseClient, inviteId: string, accept: boolean, nickname: string, color = '#a3e635') {
  if (accept) await ensureProfile(client, nickname, color);
  const { error } = await client.rpc('respond_friend_party_invite', { p_invite_id: inviteId, p_accept: accept });
  if (error) throw new Error(error.message);
}

export async function cancelFriendPartyInvite(client: SupabaseClient, inviteId: string) {
  const { error } = await client.rpc('cancel_friend_party_invite', { p_invite_id: inviteId });
  if (error) throw new Error(error.message);
}

export async function joinPartyViaFriend(client: SupabaseClient, friendId: string, nickname: string, color = '#a3e635') {
  await ensureProfile(client, nickname, color);
  const { error } = await client.rpc('join_party_via_friend', {
    p_friend_id: friendId,
    p_nickname: nickname.trim(),
    p_color: color,
  });
  if (error) throw new Error(error.message);
}

interface PresenceWatcher {
  friendIds: Set<string>;
  onPresence: (friendId: string, presence: { online: boolean; inParty: boolean }) => void;
  onSocialChange: () => void;
  nickname: string;
  inParty: boolean;
  active: boolean;
}

interface SharedFriendPresenceChannel {
  channel: ReturnType<SupabaseClient['channel']>;
  watchers: Set<PresenceWatcher>;
  ready: boolean;
}

interface SharedPresenceSession {
  userId: string;
  watchers: Set<PresenceWatcher>;
  ownChannel: ReturnType<SupabaseClient['channel']>;
  ownChannelSubscribed: boolean;
  socialChannel: ReturnType<SupabaseClient['channel']>;
  friendChannels: Map<string, SharedFriendPresenceChannel>;
}

// Several mounted surfaces (the global notifications and Party page) observe
// the same user through the same SupabaseClient. Supabase returns the existing
// RealtimeChannel for a topic, so callbacks must be attached exactly once and
// fanned out locally to all mounted consumers.
const sharedPresenceSessions = new WeakMap<SupabaseClient, Map<string, SharedPresenceSession>>();

function trackSharedPresence(session: SharedPresenceSession) {
  if (!session.ownChannelSubscribed) return;
  if (session.watchers.size === 0) {
    void session.ownChannel.untrack().catch((error) => {
      console.warn('Could not untrack friend presence:', error);
    });
    return;
  }
  const watchers = [...session.watchers];
  const nickname = watchers.find((watcher) => watcher.nickname)?.nickname ?? 'Player';
  void session.ownChannel.track({
    userId: session.userId,
    nickname,
    inParty: watchers.some((watcher) => watcher.inParty),
  }).catch((error) => {
    console.warn('Could not publish friend presence:', error);
  });
}

function getSharedPresenceSession(client: SupabaseClient, userId: string): SharedPresenceSession {
  let userSessions = sharedPresenceSessions.get(client);
  if (!userSessions) {
    userSessions = new Map();
    sharedPresenceSessions.set(client, userSessions);
  }

  const existing = userSessions.get(userId);
  if (existing) return existing;

  const session: SharedPresenceSession = {
    userId,
    watchers: new Set(),
    ownChannel: client.channel(`friend-presence:${userId}`, {
      config: { private: true, presence: { key: userId } },
    }),
    ownChannelSubscribed: false,
    socialChannel: client.channel(`social-changes-${userId}`, { config: { private: true } }),
    friendChannels: new Map(),
  };
  userSessions.set(userId, session);

  session.ownChannel.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      session.ownChannelSubscribed = true;
      trackSharedPresence(session);
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      console.error('Own friend presence subscription failed:', status);
    }
  });

  for (const table of ['friend_requests', 'friendships', 'friend_party_invites']) {
    session.socialChannel.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
      for (const watcher of session.watchers) watcher.onSocialChange();
    });
  }
  session.socialChannel.subscribe((status, error) => {
    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      console.error('Social Realtime subscription failed:', error);
    }
  });
  return session;
}

export function watchFriendPresence(
  client: SupabaseClient,
  userId: string,
  nickname: string,
  inParty: boolean,
  friendIds: string[],
  onPresence: (friendId: string, state: { online: boolean; inParty: boolean }) => void,
  onSocialChange: () => void,
) {
  const session = getSharedPresenceSession(client, userId);
  const watcher: PresenceWatcher = {
    friendIds: new Set(friendIds),
    onPresence,
    onSocialChange,
    nickname,
    inParty,
    active: true,
  };
  session.watchers.add(watcher);

  for (const friendId of watcher.friendIds) {
    let shared = session.friendChannels.get(friendId);
    if (!shared) {
      const channel = client.channel(`friend-presence:${friendId}`, {
        config: { private: true, presence: { key: userId } },
      });
      shared = { channel, watchers: new Set(), ready: false };
      const publishPresence = () => {
        shared!.ready = true;
        const states = Object.values(channel.presenceState()).flat() as Array<{ inParty?: boolean }>;
        const presence = { online: states.length > 0, inParty: states.some((state) => state.inParty === true) };
        for (const activeWatcher of shared!.watchers) activeWatcher.onPresence(friendId, presence);
      };
      session.friendChannels.set(friendId, shared);
      channel.on('presence', { event: 'sync' }, publishPresence);
      channel.subscribe((status, error) => {
        if (status === 'SUBSCRIBED') publishPresence();
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn(`Friend presence channel ${friendId} failed to subscribe:`, error);
        }
      });
    }
    shared.watchers.add(watcher);
    if (shared.ready) {
      const states = Object.values(shared.channel.presenceState()).flat() as Array<{ inParty?: boolean }>;
      watcher.onPresence(friendId, { online: states.length > 0, inParty: states.some((state) => state.inParty === true) });
    }
  }

  trackSharedPresence(session);
  return () => {
    if (!watcher.active) return;
    watcher.active = false;
    session.watchers.delete(watcher);
    for (const friendId of watcher.friendIds) {
      const shared = session.friendChannels.get(friendId);
      shared?.watchers.delete(watcher);
      if (shared && shared.watchers.size === 0) {
        session.friendChannels.delete(friendId);
        void client.removeChannel(shared.channel).catch((error) => {
          console.warn(`Could not remove friend presence channel ${friendId}:`, error);
        });
      }
    }

    if (session.watchers.size > 0) {
      trackSharedPresence(session);
      return;
    }

    const userSessions = sharedPresenceSessions.get(client);
    userSessions?.delete(userId);
    if (userSessions?.size === 0) sharedPresenceSessions.delete(client);
    for (const channel of [session.ownChannel, session.socialChannel]) {
      void client.removeChannel(channel).catch((error) => {
        console.warn('Could not remove friend presence session channel:', error);
      });
    }
  };
}
