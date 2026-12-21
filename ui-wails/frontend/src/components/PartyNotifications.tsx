import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from './ToastNotification';
import { getSupabaseClient } from '../lib/supabase';
import { GetConfig } from '../../wailsjs/go/main/App';
import {
  getSocialSnapshot,
  respondFriendPartyInvite,
  respondFriendRequest,
  type FriendPartyInviteRecord,
  type FriendRequestRecord,
  type SocialSnapshot,
} from '../lib/friends';
import { generateDisplayName } from '../utils';
import { CheckIcon, XMarkIcon, ArrowRightOnRectangleIcon } from '@heroicons/react/24/outline';

export function PartyNotifications() {
  const { addToast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    let stopped = false;
    let channel: ReturnType<ReturnType<typeof getSupabaseClient>['channel']> | undefined;
    let lastSnapshot: SocialSnapshot | undefined;
    let currentUserId = '';
    let syncing = false;
    let syncAgain = false;
    let pendingNotify = false;
    let displayName = generateDisplayName();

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
          const snapshot = await getSocialSnapshot(getSupabaseClient());
          if (stopped) return;
          if (!lastSnapshot || !shouldNotify) {
            lastSnapshot = snapshot;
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
        lastSnapshot = snapshot;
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
      if (channel) void client.removeChannel(channel);
      channel = undefined;
      if (!currentUserId) return;

      void sync(false).then(() => {
        if (!currentUserId || stopped) return;
        channel = client.channel(`social-notifications-${currentUserId}`);
        for (const table of ['friend_requests', 'friendships', 'friend_party_invites']) {
          channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => { void sync(true); });
        }
        channel.subscribe();
      });
    });

    return () => {
      stopped = true;
      data.subscription.unsubscribe();
      if (channel) void client.removeChannel(channel);
    };
  }, [addToast, navigate]);

  return null;
}

export default PartyNotifications;
