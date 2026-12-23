import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from './ToastNotification';
import { getSupabaseClient } from '../lib/supabase';
import { GetConfig, SyncPartyOverlay } from '../../wailsjs/go/main/App';
import {
  getSocialSnapshot,
  respondFriendPartyInvite,
  respondFriendRequest,
  watchFriendPresence,
  type FriendPartyInviteRecord,
  type FriendRequestRecord,
  type SocialSnapshot,
} from '../lib/friends';
import { getPartySnapshot, updatePartyPosition, type SupabasePartySnapshot } from '../lib/party';
import { generateDisplayName } from '../utils';
import type { Position } from '../types';
import { EventsOn } from '../../wailsjs/runtime/runtime';
import { CheckIcon, XMarkIcon, ArrowRightOnRectangleIcon } from '@heroicons/react/24/outline';

export function PartyNotifications() {
  const { addToast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    let stopped = false;
    let channel: ReturnType<ReturnType<typeof getSupabaseClient>['channel']> | undefined;
    let lastSnapshot: SocialSnapshot | undefined;
    let lastPartySnapshot: SupabasePartySnapshot | undefined;
    let currentUserId = '';
    let syncing = false;
    let syncAgain = false;
    let pendingNotify = false;
    let displayName = generateDisplayName();
    let stopPresence: (() => void) | undefined;
    let snapshotInterval: ReturnType<typeof setInterval> | undefined;
    let lastPositionSendAt = 0;
    let queuedPosition: { sessionId: string; point: Position & { map: string } } | undefined;
    let publishingPosition = false;
    let presenceConfigKey = '';
    let onlineByFriend = new Map<string, boolean>();
    let overlaySyncing = false;
    let overlaySyncAgain = false;

    const syncOverlay = async () => {
      if (!currentUserId || stopped) return;
      if (overlaySyncing) {
        overlaySyncAgain = true;
        return;
      }
      overlaySyncing = true;
      try {
        do {
          overlaySyncAgain = false;
          const snapshot = await getPartySnapshot(getSupabaseClient(), currentUserId);
          if (stopped) return;
          const overlayMembers = snapshot.members
            .filter((member) => member.userId !== currentUserId && member.currentMap && member.position)
            .map((member) => ({
              userId: member.userId,
              displayName: member.displayName,
              map: member.currentMap!,
              x: member.position!.x,
              y: member.position!.y,
              z: member.position!.z,
              rotation: member.position!.rotation,
            }));
          void SyncPartyOverlay(overlayMembers).catch(() => {});
        } while (overlaySyncAgain && !stopped);
      } catch {
        // The party page surfaces sync errors; overlay refresh should not interrupt local app use.
      } finally {
        overlaySyncing = false;
      }
    };

    // Position publishing belongs to the persistent app shell. PartyCentral is
    // only mounted while its route is active, so listening there silently
    // stopped position sharing whenever the player switched to Dashboard,
    // Settings, or Logs.
    const publishQueuedPosition = async () => {
      if (publishingPosition || stopped) return;
      publishingPosition = true;
      try {
        while (queuedPosition && !stopped) {
          const current = queuedPosition;
          queuedPosition = undefined;
          for (let attempt = 0; attempt < 3 && !stopped; attempt += 1) {
            if (lastPartySnapshot?.sessionId !== current.sessionId) break;
            try {
              await updatePartyPosition(client, current.sessionId, current.point.map, current.point);
              break;
            } catch (error) {
              if (attempt === 2) {
                console.warn('Could not publish the latest squad map position:', error);
              } else {
                await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
              }
            }
          }
          // A newer screenshot may have arrived while this request was in
          // flight; the loop will publish that newer point next.
        }
      } finally {
        publishingPosition = false;
      }
    };

    const stopPositionEvents = EventsOn('integration:screenshotProcessed', (event: {
      success?: boolean;
      positionData?: Position & { map?: string };
    }) => {
      const point = event?.positionData;
      const sessionId = lastPartySnapshot?.sessionId;
      if (!event?.success || !point?.map || !sessionId) return;
      const now = Date.now();
      if (now - lastPositionSendAt < 750) return;
      lastPositionSendAt = now;
      queuedPosition = { sessionId, point: point as Position & { map: string } };
      void publishQueuedPosition();
    });

    const sync = async (notify: boolean) => {
      if (!currentUserId || stopped) return;
      if (syncing) {
        syncAgain = true;
        pendingNotify ||= notify;
        return;
      }
      syncing = true;
      pendingNotify = notify;
      try {
        do {
          syncAgain = false;
          const shouldNotify = pendingNotify;
          pendingNotify = false;
          const [snapshot, partySnapshot] = await Promise.all([
            getSocialSnapshot(getSupabaseClient()),
            getPartySnapshot(getSupabaseClient(), currentUserId),
          ]);
          if (stopped) return;
          const overlayMembers = partySnapshot.members
            .filter((member) => member.userId !== currentUserId && member.currentMap && member.position)
            .map((member) => ({ userId: member.userId, displayName: member.displayName, map: member.currentMap!, ...member.position! }));
          void SyncPartyOverlay(overlayMembers).catch(() => {});
          if (!lastSnapshot || !shouldNotify) {
            lastSnapshot = snapshot;
            lastPartySnapshot = partySnapshot;
            continue;
          }

        const previousRequestKeys = new Set(lastSnapshot.requests.map((request) => `${request.direction}:${request.clientId}`));
        const currentRequestKeys = new Set(snapshot.requests.map((request) => `${request.direction}:${request.clientId}`));
        for (const request of snapshot.requests) {
          if (request.direction !== 'incoming' || previousRequestKeys.has(`incoming:${request.clientId}`)) continue;
          showFriendRequest(request);
        }

        const previousInvites = new Map(lastSnapshot.partyInvites.map((invite) => [invite.id, invite]));
        for (const invite of snapshot.partyInvites) {
          const previous = previousInvites.get(invite.id);
          if (invite.direction === 'incoming' && invite.status === 'pending' && !previous) showPartyInvite(invite);
          if (invite.direction === 'outgoing' && previous?.status === 'pending' && invite.status === 'accepted') {
            addToast({ type: 'success', title: 'Invite accepted', message: `${invite.displayName} joined your party.`, duration: 5000 });
          }
          if (invite.direction === 'outgoing' && previous?.status === 'pending' && invite.status === 'declined') {
            addToast({ type: 'info', title: 'Invite declined', message: `${invite.displayName} declined your party invite.`, duration: 5000 });
          }
        }

        for (const previous of lastSnapshot.requests) {
          if (previous.direction !== 'outgoing' || currentRequestKeys.has(`outgoing:${previous.clientId}`)) continue;
          const becameFriend = snapshot.friends.some((friend) => friend.clientId === previous.clientId);
          addToast({
            type: becameFriend ? 'success' : 'info',
            title: becameFriend ? 'Friend added' : 'Request declined',
            message: becameFriend ? `${previous.displayName} accepted your friend request.` : `${previous.displayName} declined your friend request.`,
            duration: 5000,
          });
        }
        const previousMembers = new Map((lastPartySnapshot?.members ?? []).map((member) => [member.userId, member]));
        const currentMembers = new Map(partySnapshot.members.map((member) => [member.userId, member]));
        if (lastPartySnapshot?.partyId === partySnapshot.partyId) {
          for (const member of partySnapshot.members) {
            if (!previousMembers.has(member.userId)) {
              addToast({ type: 'info', title: 'Member joined', message: `${member.displayName} joined the party.`, duration: 4000 });
            }
          }
          for (const [userId, member] of previousMembers) {
            if (!currentMembers.has(userId)) {
              addToast({ type: 'info', title: 'Member left', message: `${member.displayName} left the party.`, duration: 4000 });
            }
          }
        }
        lastSnapshot = snapshot;
        lastPartySnapshot = partySnapshot;
        } while (syncAgain && !stopped);
      } catch {
        // The party page surfaces sync errors; notifications should not interrupt local app use.
      } finally {
        syncing = false;
      }
    };

    const showFriendRequest = (request: FriendRequestRecord) => {
      addToast({
        type: 'friendRequest',
        title: 'Friend request',
        message: `${request.displayName} wants to be friends.`,
        duration: 15000,
        actions: [
          {
            label: 'Accept',
            icon: React.createElement(CheckIcon, { className: 'h-4 w-4' }),
            onClick: async () => { await respondFriendRequest(getSupabaseClient(), request.clientId, true); },
            variant: 'primary',
          },
          {
            label: 'Decline',
            icon: React.createElement(XMarkIcon, { className: 'h-4 w-4' }),
            onClick: async () => { await respondFriendRequest(getSupabaseClient(), request.clientId, false); },
            variant: 'secondary',
          },
        ],
        data: request,
      });
    };

    const showPartyInvite = (invite: FriendPartyInviteRecord) => {
      addToast({
        type: 'partyInvite',
        title: 'Party invite',
        message: `${invite.displayName} invited you to their party.`,
        duration: 20000,
        actions: [
          {
            label: 'Join party',
            icon: React.createElement(ArrowRightOnRectangleIcon, { className: 'h-4 w-4' }),
            onClick: async () => {
              await respondFriendPartyInvite(getSupabaseClient(), invite.id, true, displayName);
              navigate('/party');
            },
            variant: 'primary',
          },
          {
            label: 'Decline',
            icon: React.createElement(XMarkIcon, { className: 'h-4 w-4' }),
            onClick: async () => { await respondFriendPartyInvite(getSupabaseClient(), invite.id, false, displayName); },
            variant: 'secondary',
          },
        ],
        data: invite,
      });
    };

    const client = getSupabaseClient();
    void GetConfig().then((config) => {
      const configuredName = config?.partySettings?.displayName?.trim();
      if (configuredName) displayName = configuredName;
    }).catch(() => {});
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      const nextUserId = session?.user.id ?? '';
      if (nextUserId === currentUserId) return;
      currentUserId = nextUserId;
      lastSnapshot = undefined;
      lastPartySnapshot = undefined;
      onlineByFriend.clear();
      stopPresence?.();
      stopPresence = undefined;
      presenceConfigKey = '';
      if (snapshotInterval) clearInterval(snapshotInterval);
      snapshotInterval = undefined;
      if (channel) void client.removeChannel(channel);
      channel = undefined;
      if (!currentUserId) {
        void SyncPartyOverlay([]).catch(() => {});
        return;
      }

      const refreshPresence = () => {
        if (!currentUserId || stopped || !lastSnapshot) return;
        const friendIds = (lastSnapshot.friends ?? []).map((friend) => friend.clientId).sort();
        const inParty = Boolean(lastPartySnapshot?.partyId);
        const nextConfigKey = JSON.stringify([displayName, inParty, friendIds]);
        if (stopPresence && nextConfigKey === presenceConfigKey) return;
        stopPresence?.();
        if (!currentUserId || stopped) return;
        presenceConfigKey = nextConfigKey;
        stopPresence = watchFriendPresence(client, currentUserId, displayName, Boolean(lastPartySnapshot?.partyId), friendIds, (friendId, state) => {
          const wasOnline = onlineByFriend.get(friendId);
          onlineByFriend.set(friendId, state.online);
          // The first presence observation establishes a baseline. It is not
          // an online transition and should not emit a popup on every remount.
          if (wasOnline === false && state.online) {
            const friend = lastSnapshot?.friends.find((item) => item.clientId === friendId);
            if (friend) addToast({ type: 'info', title: 'Friend online', message: `${friend.displayName} is now online.`, duration: 4000 });
          }
        }, () => { void sync(true); });
      };

      // Start the recovery poll and Realtime channel independently of the
      // first snapshot. A temporary Auth/REST failure during initial sync must
      // not leave this app shell permanently without party refreshes.
      channel = client.channel(`social-notifications-${currentUserId}`, { config: { private: true } });
      for (const table of ['friend_requests', 'friendships', 'friend_party_invites']) {
        channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => { void sync(true).then(refreshPresence); });
      }
      channel.on('postgres_changes', { event: '*', schema: 'public', table: 'party_members' }, () => { void sync(true).then(refreshPresence); });
      channel.on('postgres_changes', { event: '*', schema: 'public', table: 'party_positions' }, () => { void syncOverlay(); });
      channel.subscribe((status, error) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('Party/social Realtime subscription failed:', error);
        }
      });
      snapshotInterval = setInterval(() => { void sync(false).then(refreshPresence); }, 5000);
      void sync(false).then(refreshPresence);
    });

    return () => {
      stopped = true;
      if (typeof stopPositionEvents === 'function') stopPositionEvents();
      data.subscription.unsubscribe();
      stopPresence?.();
      if (snapshotInterval) clearInterval(snapshotInterval);
      if (channel) void client.removeChannel(channel);
    };
  }, [addToast, navigate]);

  return null;
}

export default PartyNotifications;
