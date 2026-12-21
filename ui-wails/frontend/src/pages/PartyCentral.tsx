import React, { useState, useEffect, useCallback, useRef } from 'react';
import type { User } from '@supabase/supabase-js';
import { getSupabaseClient } from '../lib/supabase';
import { createParty, createPartyInvite, getPartySnapshot, joinParty, leaveParty, startPartySession, updatePartyPosition, type SupabasePartySnapshot } from '../lib/party';
import {
  DisconnectFromPartyServer,
  JoinCentralParty,
  GetCentralPartyStatus,
  GetFriends,
  AddFriend,
  RemoveFriend,
  InviteFriendToParty,
  AcceptPartyInvite,
  DeclinePartyInvite,
  CancelPartyInvite,
  GetPendingInvites,
  AcceptFriendRequest,
  DeclineFriendRequest,
  CancelFriendRequest,
  GetPendingFriendRequests,
  GetIncomingFriendRequests,
  GetOutgoingFriendRequests,
  GetConfig,
} from '../../wailsjs/go/main/App';
import { EventsOn } from '../../wailsjs/runtime/runtime';
import { Button, Card } from '../components/ui';
import { generateDisplayName } from '../utils';
import {
  UserGroupIcon,
  ClipboardDocumentIcon,
  CheckIcon,
  XMarkIcon,
  MapPinIcon,
  UserPlusIcon,
  UserMinusIcon,
  BellIcon,
  ArrowRightOnRectangleIcon,
  PlusIcon,
} from '@heroicons/react/24/outline';
import type { CentralPartyStatus, PartyMemberInfo, Friend, PartyInvite, Position } from '../types';

interface FriendRequest {
  clientId: string;
  displayName: string;
  timestamp?: string;
  sentAt?: string;
}

export default function PartyCentral() {
  const [status, setStatus] = useState<CentralPartyStatus>({
    connected: false,
    registered: false,
    inParty: false,
    partyCode: '',
    isHost: false,
    memberCount: 0,
    serverUrl: '',
    clientId: '',
  });
  const [members, setMembers] = useState<PartyMemberInfo[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [pendingInvites, setPendingInvites] = useState<PartyInvite[]>([]);
  const [incomingFriendRequests, setIncomingFriendRequests] = useState<FriendRequest[]>([]);
  const [outgoingFriendRequests, setOutgoingFriendRequests] = useState<FriendRequest[]>([]);
  const [joinCode, setJoinCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<'party' | 'friends'>('party');
  const [sentInvites, setSentInvites] = useState<Set<string>>(new Set());
  const [displayName, setDisplayName] = useState('');
  const [authReady, setAuthReady] = useState(false);
  const [authClient, setAuthClient] = useState<ReturnType<typeof getSupabaseClient> | null>(null);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authMode, setAuthMode] = useState<'sign-in' | 'sign-up'>('sign-in');
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [partySnapshot, setPartySnapshot] = useState<SupabasePartySnapshot | null>(null);
  const [partyInviteCode, setPartyInviteCode] = useState('');
  const positionSendAt = useRef(0);

  const refreshStatus = useCallback(async () => {
    if (!authClient || !authUser) return;
    try {
      const [snapshot, legacyStatus] = await Promise.all([
        getPartySnapshot(authClient),
        GetCentralPartyStatus().catch(() => ({ registered: false } as CentralPartyStatus)),
      ]);
      setPartySnapshot(snapshot);
      setMembers(snapshot.members.map((member) => ({
        clientId: member.userId,
        displayName: member.displayName,
        currentMap: member.currentMap,
        position: member.position,
        isHost: member.role === 'leader',
      })));
      setStatus({
        connected: true,
        registered: Boolean(legacyStatus.registered),
        inParty: Boolean(snapshot.partyId),
        partyCode: partyInviteCode,
        isHost: snapshot.isLeader,
        memberCount: snapshot.members.length,
        serverUrl: 'Supabase',
        clientId: authUser.id,
      });

      if (legacyStatus.registered) {
        const friendsList = await GetFriends();
        if (friendsList) {
          setFriends(friendsList as Friend[]);
        }
        const invites = await GetPendingInvites();
        if (invites) {
          setPendingInvites(invites as PartyInvite[]);
        }
        // Fetch friend requests
        const incoming = await GetIncomingFriendRequests();
        if (incoming) {
          setIncomingFriendRequests(incoming as FriendRequest[]);
        }
        const outgoing = await GetOutgoingFriendRequests();
        if (outgoing) {
          setOutgoingFriendRequests(outgoing as FriendRequest[]);
        }
        // Also request fresh data from server
        await GetPendingFriendRequests().catch(() => {});
      }
    } catch (err) {
      console.error('Failed to refresh status:', err);
    }
  }, [authClient, authUser, partyInviteCode]);

  useEffect(() => {
    if (!authClient || !partySnapshot?.sessionId) return;
    const sessionId = partySnapshot.sessionId;
    const channel = authClient
      .channel(`party-positions-${sessionId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'party_positions',
        filter: `session_id=eq.${sessionId}`,
      }, (payload) => {
        const row = (payload.eventType === 'DELETE' ? payload.old : payload.new) as {
          user_id?: string;
          map_id?: string;
          x?: number;
          y?: number;
          z?: number;
          rotation?: number;
        };
        if (!row.user_id) return;
        if (payload.eventType === 'DELETE') {
          setMembers((current) => current.map((member) => member.clientId === row.user_id
            ? { ...member, currentMap: undefined, position: undefined }
            : member));
          return;
        }
        if (!row.map_id || !Number.isFinite(row.x) || !Number.isFinite(row.y) || !Number.isFinite(row.z) || !Number.isFinite(row.rotation)) return;
        setMembers((current) => current.map((member) => member.clientId === row.user_id
          ? { ...member, currentMap: row.map_id, position: { x: row.x!, y: row.y!, z: row.z!, rotation: row.rotation! } }
          : member));
      })
      .subscribe();
    return () => { void authClient.removeChannel(channel); };
  }, [authClient, partySnapshot?.sessionId]);

  useEffect(() => {
    if (!authClient || !partySnapshot?.sessionId) return;
    const stop = EventsOn('integration:screenshotProcessed', (event: {
      success?: boolean;
      positionData?: Position;
    } & { positionData?: Position & { map?: string } }) => {
      const point = event?.positionData;
      if (!event?.success || !point?.map) return;
      const now = Date.now();
      if (now - positionSendAt.current < 750) return;
      positionSendAt.current = now;
      void updatePartyPosition(authClient, partySnapshot.sessionId!, point.map, point).catch(() => {});
    });
    return () => { if (typeof stop === 'function') stop(); };
  }, [authClient, partySnapshot?.sessionId]);

  // Load display name from config
  useEffect(() => {
    GetConfig().then((cfg: any) => {
      const saved = cfg?.partySettings?.displayName;
      if (saved && saved !== 'Player') {
        setDisplayName(saved.slice(0, 16));
      } else {
        // Unset (or legacy "Player" default): prefill a random one so users
        // don't all collide on "Player"
        setDisplayName(generateDisplayName());
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    try {
      const client = getSupabaseClient();
      setAuthClient(client);
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        if (active) {
          const user = session?.user ?? null;
          setAuthUser(user);
          setStatus((previous) => ({ ...previous, connected: Boolean(user) }));
        }
      });
      unsubscribe = () => data.subscription.unsubscribe();
      void client.auth.getSession().then(({ data: sessionData, error: sessionError }) => {
        if (!active) return;
        if (sessionError) setAuthError(sessionError.message);
        setAuthUser(sessionData.session?.user ?? null);
        setStatus((previous) => ({ ...previous, connected: Boolean(sessionData.session?.user) }));
        setAuthReady(true);
      }).catch(() => {
        if (!active) return;
        setAuthError('Could not restore the saved account session. Sign in again.');
        setAuthReady(true);
      });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Supabase is not configured.');
      setAuthReady(true);
    }
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    refreshStatus();
    const interval = setInterval(refreshStatus, 3000);

    // Event listeners
    const cleanups = [
      EventsOn('centralParty:connected', refreshStatus),
      EventsOn('centralParty:disconnected', refreshStatus),
      EventsOn('centralParty:registered', refreshStatus),
      EventsOn('centralParty:created', refreshStatus),
      EventsOn('centralParty:joined', refreshStatus),
      EventsOn('centralParty:left', refreshStatus),
      EventsOn('centralParty:memberJoined', refreshStatus),
      EventsOn('centralParty:memberLeft', refreshStatus),
      EventsOn('centralParty:positionUpdate', (data: any) => {
        setMembers(prev => prev.map(m =>
          m.clientId === data.clientId
            ? { ...m, currentMap: data.map, position: data.position as Position }
            : m
        ));
      }),
      EventsOn('centralParty:friendsList', (data: Friend[]) => setFriends(data)),
      EventsOn('centralParty:friendOnline', refreshStatus),
      EventsOn('centralParty:friendOffline', refreshStatus),
      EventsOn('centralParty:friendAdded', refreshStatus),
      EventsOn('centralParty:friendRemoved', refreshStatus),
      EventsOn('centralParty:invite', (data: PartyInvite) => {
        setPendingInvites(prev => [...prev, data]);
      }),
      EventsOn('centralParty:error', (data: { code: string; message: string }) => {
        setError(data.message);
        setTimeout(() => setError(''), 5000);
      }),
      EventsOn('centralParty:inviteCancelled', (data: { fromClientId: string; partyCode: string }) => {
        // Remove the cancelled invite from the pending list
        setPendingInvites(prev => prev.filter(i => i.partyCode !== data.partyCode));
      }),
      EventsOn('centralParty:inviteAccepted', (data: { clientId: string }) => {
        // Remove from sent invites when accepted
        setSentInvites(prev => {
          const newSet = new Set(prev);
          newSet.delete(data.clientId);
          return newSet;
        });
      }),
      EventsOn('centralParty:inviteDeclined', (data: { clientId: string }) => {
        // Remove from sent invites when declined
        setSentInvites(prev => {
          const newSet = new Set(prev);
          newSet.delete(data.clientId);
          return newSet;
        });
      }),
      EventsOn('centralParty:left', () => {
        // Clear sent invites when leaving party
        setSentInvites(new Set());
      }),
      // Friend request events
      EventsOn('centralParty:friendRequest', (data: FriendRequest) => {
        setIncomingFriendRequests(prev => {
          // Avoid duplicates
          if (prev.some(r => r.clientId === data.clientId)) return prev;
          return [...prev, data];
        });
      }),
      EventsOn('centralParty:friendRequestSent', (data: FriendRequest) => {
        setOutgoingFriendRequests(prev => {
          // Avoid duplicates
          if (prev.some(r => r.clientId === data.clientId)) return prev;
          return [...prev, data];
        });
      }),
      EventsOn('centralParty:friendRequestAccepted', (data: { clientId: string }) => {
        // Remove from outgoing requests
        setOutgoingFriendRequests(prev => prev.filter(r => r.clientId !== data.clientId));
      }),
      EventsOn('centralParty:friendRequestDeclined', (data: { clientId: string }) => {
        // Remove from outgoing requests
        setOutgoingFriendRequests(prev => prev.filter(r => r.clientId !== data.clientId));
      }),
      EventsOn('centralParty:friendRequestCancelled', (data: { fromClientId: string }) => {
        // Remove from incoming requests
        setIncomingFriendRequests(prev => prev.filter(r => r.clientId !== data.fromClientId));
      }),
      EventsOn('centralParty:friendRequestsList', (data: { incoming: FriendRequest[]; outgoing: FriendRequest[] }) => {
        setIncomingFriendRequests(data.incoming || []);
        setOutgoingFriendRequests(data.outgoing || []);
      }),
    ];

    return () => {
      clearInterval(interval);
      cleanups.forEach(cleanup => {
        if (typeof cleanup === 'function') cleanup();
      });
    };
  }, [refreshStatus]);

  const handleAuthSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!authClient) return;
    setIsLoading(true);
    setAuthError('');
    setAuthNotice('');
    try {
      if (authMode === 'sign-in') {
        const { error: signInError } = await authClient.auth.signInWithPassword({
          email: authEmail.trim(),
          password: authPassword,
        });
        if (signInError) throw signInError;
      } else {
        const { data, error: signUpError } = await authClient.auth.signUp({
          email: authEmail.trim(),
          password: authPassword,
        });
        if (signUpError) throw signUpError;
        if (!data.session) {
          setAuthNotice('Check your email to confirm the account, then return here to sign in.');
          setAuthMode('sign-in');
        }
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Account authentication failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignOut = async () => {
    if (!authClient) return;
    setIsLoading(true);
    setAuthError('');
    try {
      if (status.registered) await DisconnectFromPartyServer();
      const { error: signOutError } = await authClient.auth.signOut();
      if (signOutError) throw signOutError;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not sign out.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateParty = async () => {
    if (!authClient) return;
    setIsLoading(true);
    setError('');
    try {
      const created = await createParty(authClient, displayName.trim() || generateDisplayName());
      setPartyInviteCode(created.inviteCode);
      await refreshStatus();
    } catch (err: any) {
      setError(err.message || 'Failed to create party');
      await refreshStatus();
    } finally {
      setIsLoading(false);
    }
  };

  const handleJoinParty = async () => {
    if (!authClient) return;
    if (!joinCode.trim()) {
      setError('Please enter a party code');
      return;
    }
    setIsLoading(true);
    setError('');
    try {
      await joinParty(authClient, joinCode, displayName.trim() || generateDisplayName());
      setPartyInviteCode('');
      setJoinCode('');
      await refreshStatus();
    } catch (err: any) {
      setError(err.message || 'Failed to join party');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLeaveParty = async () => {
    if (!authClient) return;
    setIsLoading(true);
    try {
      await leaveParty(authClient);
      setPartyInviteCode('');
      await refreshStatus();
    } catch (err: any) {
      setError(err.message || 'Failed to leave party');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateInvite = async () => {
    if (!authClient || !partySnapshot?.partyId || !partySnapshot.isLeader) return;
    setIsLoading(true);
    setError('');
    try {
      setPartyInviteCode(await createPartyInvite(authClient, partySnapshot.partyId));
      if (!partySnapshot.sessionId) {
        await startPartySession(authClient, partySnapshot.partyId);
      }
      await refreshStatus();
    } catch (err: any) {
      setError(err.message || 'Failed to create party invite');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(status.partyCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleInviteFriend = async (friendId: string) => {
    try {
      await InviteFriendToParty(friendId);
      // Track that we sent an invite to this friend
      setSentInvites(prev => new Set(prev).add(friendId));
    } catch (err: any) {
      setError(err.message || 'Failed to invite friend');
    }
  };

  const handleCancelInvite = async (friendId: string) => {
    try {
      await CancelPartyInvite(friendId);
      // Remove from sent invites
      setSentInvites(prev => {
        const newSet = new Set(prev);
        newSet.delete(friendId);
        return newSet;
      });
    } catch (err: any) {
      setError(err.message || 'Failed to cancel invite');
    }
  };

  const handleAcceptInvite = async (partyCode: string) => {
    setIsLoading(true);
    setError('');
    try {
      await AcceptPartyInvite(partyCode);
      setPendingInvites(prev => prev.filter(i => i.partyCode !== partyCode));
    } catch (err: any) {
      setError(err.message || 'Failed to accept invite');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeclineInvite = async (partyCode: string) => {
    try {
      await DeclinePartyInvite(partyCode);
      setPendingInvites(prev => prev.filter(i => i.partyCode !== partyCode));
    } catch (err: any) {
      setError(err.message || 'Failed to decline invite');
    }
  };

  const handleAddFriend = async (clientId: string) => {
    try {
      await AddFriend(clientId);
    } catch (err: any) {
      setError(err.message || 'Failed to send friend request');
    }
  };

  const handleRemoveFriend = async (clientId: string) => {
    try {
      await RemoveFriend(clientId);
    } catch (err: any) {
      setError(err.message || 'Failed to remove friend');
    }
  };

  const handleAcceptFriendRequest = async (clientId: string) => {
    try {
      await AcceptFriendRequest(clientId);
      setIncomingFriendRequests(prev => prev.filter(r => r.clientId !== clientId));
    } catch (err: any) {
      setError(err.message || 'Failed to accept friend request');
    }
  };

  const handleDeclineFriendRequest = async (clientId: string) => {
    try {
      await DeclineFriendRequest(clientId);
      setIncomingFriendRequests(prev => prev.filter(r => r.clientId !== clientId));
    } catch (err: any) {
      setError(err.message || 'Failed to decline friend request');
    }
  };

  const handleCancelFriendRequest = async (clientId: string) => {
    try {
      await CancelFriendRequest(clientId);
      setOutgoingFriendRequests(prev => prev.filter(r => r.clientId !== clientId));
    } catch (err: any) {
      setError(err.message || 'Failed to cancel friend request');
    }
  };

  if (!authReady) {
    return <div className="p-6 max-w-xl mx-auto"><Card><h1 className="text-2xl font-bold">Party</h1><p className="mt-3 text-text-secondary">Restoring your Supabase account session…</p></Card></div>;
  }

  if (!authUser) {
    return (
      <div className="p-6 max-w-xl mx-auto">
        <Card>
          <div className="flex items-center gap-3 mb-5">
            <UserGroupIcon className="h-7 w-7 text-primary-purple" />
            <div>
              <h1 className="text-2xl font-bold">Party account</h1>
              <p className="text-sm text-text-secondary">Sign in to connect with your squad.</p>
            </div>
          </div>

          {authError && <div role="alert" className="bg-red-900/30 border border-red-700 rounded p-3 mb-4"><p className="text-red-300 text-sm">{authError}</p></div>}
          {authNotice && <div role="status" className="bg-green-900/30 border border-green-700 rounded p-3 mb-4"><p className="text-green-300 text-sm">{authNotice}</p></div>}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <label className="block text-sm font-medium text-text-secondary">
              Email address
              <input
                type="email"
                autoComplete="email"
                required
                value={authEmail}
                onChange={(event) => setAuthEmail(event.target.value)}
                className="glass-input w-full px-4 py-3 mt-2 text-text-primary"
              />
            </label>
            <label className="block text-sm font-medium text-text-secondary">
              Password
              <input
                type="password"
                autoComplete={authMode === 'sign-in' ? 'current-password' : 'new-password'}
                minLength={8}
                required
                value={authPassword}
                onChange={(event) => setAuthPassword(event.target.value)}
                className="glass-input w-full px-4 py-3 mt-2 text-text-primary"
              />
            </label>
            <Button type="submit" disabled={!authClient || isLoading} loading={isLoading} className="w-full" size="lg">
              {authMode === 'sign-in' ? 'Sign in' : 'Create account'}
            </Button>
          </form>

          <p className="text-sm text-text-secondary mt-5 text-center">
            {authMode === 'sign-in' ? 'New to Tarkov Nexus?' : 'Already have an account?'}{' '}
            <button
              type="button"
              className="text-primary-purple hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
              onClick={() => { setAuthMode(authMode === 'sign-in' ? 'sign-up' : 'sign-in'); setAuthError(''); setAuthNotice(''); }}
            >
              {authMode === 'sign-in' ? 'Create an account' : 'Sign in'}
            </button>
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <UserGroupIcon className="h-7 w-7" />
          Party
        </h1>

        <div className="flex items-center gap-3">
          <span className="text-sm text-text-secondary">{authUser.email}</span>
          <Button variant="secondary" size="sm" onClick={handleSignOut} disabled={isLoading}>Sign out</Button>
          {/* Connection Status */}
          <div className="flex items-center gap-2 text-sm">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
            </span>
            <span className="text-green-400">Account connected</span>
          </div>

        </div>
      </div>

      {authError && <div role="alert" className="bg-red-900/30 border border-red-700 rounded p-3 mb-4"><p className="text-red-300 text-sm">{authError}</p></div>}

      {/* Pending Invites */}
      {pendingInvites.length > 0 && (
        <div className="bg-blue-900/30 border border-blue-700 rounded-lg p-4 mb-6">
          <h3 className="font-semibold flex items-center gap-2 mb-3">
            <BellIcon className="h-5 w-5" />
            Party Invites ({pendingInvites.length})
          </h3>
          <div className="space-y-2">
            {pendingInvites.map((invite, i) => (
              <div key={i} className="flex items-center justify-between glass-panel p-3">
                <div>
                  <span className="font-medium">{invite.fromDisplayName}</span>
                  <span className="text-text-secondary text-sm ml-2">invited you to party</span>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => handleAcceptInvite(invite.partyCode)} disabled={isLoading} title="Accept party invite">
                    <CheckIcon className="h-4 w-4" />
                    Accept
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => handleDeclineInvite(invite.partyCode)} disabled={isLoading} title="Decline party invite">
                    <XMarkIcon className="h-4 w-4" />
                    Decline
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="bg-red-900/30 border border-red-700 rounded p-3 mb-4">
          <p className="text-red-400 text-sm">{error}</p>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 mb-6 glass-panel p-1 max-w-xs">
        <button
          onClick={() => setActiveTab('party')}
          className={`flex-1 py-2 px-4 rounded-md text-sm font-medium transition ${
            activeTab === 'party'
              ? 'bg-primary-purple text-white'
              : 'text-text-muted hover:text-text-primary'
          }`}
        >
          Party
        </button>
        <button
          onClick={() => setActiveTab('friends')}
          className={`flex-1 py-2 px-4 rounded-md text-sm font-medium transition ${
            activeTab === 'friends'
              ? 'bg-primary-purple text-white'
              : 'text-text-muted hover:text-text-primary'
          }`}
        >
          Friends ({friends.filter(f => f.online).length}/{friends.length})
        </button>
      </div>

      {activeTab === 'party' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left: Party Controls */}
          <div className="space-y-6">
            {!status.inParty ? (
              <>
                {/* Create Party */}
                <Card>
                  <h2 className="text-lg font-semibold mb-4">Create a Party</h2>
                  <p className="text-text-secondary text-sm mb-4">
                    Create a new party and share the code with your squad.
                  </p>
                  <label className="block text-sm font-medium text-text-secondary mb-4">
                    Display name
                    <input
                      type="text"
                      value={displayName}
                      maxLength={24}
                      onChange={(event) => setDisplayName(event.target.value.slice(0, 24))}
                      className="glass-input w-full px-3 py-2 mt-2 text-text-primary"
                    />
                  </label>
                  <Button onClick={handleCreateParty} disabled={isLoading} className="w-full">
                    <PlusIcon className="h-5 w-5 mr-2" />
                    {isLoading ? 'Creating...' : 'Create Party'}
                  </Button>
                </Card>

                {/* Join Party */}
                <Card>
                  <h2 className="text-lg font-semibold mb-4">Join a Party</h2>
                  <p className="text-text-secondary text-sm mb-4">
                    Enter the party code shared by your squad leader.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      maxLength={64}
                      placeholder="64-character invite code"
                      className="flex-1 glass-input px-3 py-2 text-white placeholder-text-muted"
                    />
                    <Button onClick={handleJoinParty} disabled={isLoading || !joinCode.trim()}>
                      <ArrowRightOnRectangleIcon className="h-5 w-5" />
                      Join
                    </Button>
                  </div>
                </Card>
              </>
            ) : (
              <>
                {/* Active Party */}
                <Card>
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-lg font-semibold">
                      {status.isHost ? 'Your Party' : 'In Party'}
                    </h2>
                    <span className="bg-neon-green/20 text-neon-green px-2 py-1 rounded text-sm">
                      {status.memberCount} / 5 members
                    </span>
                  </div>

                  {status.partyCode ? (
                    <div className="glass-panel p-4 mb-4">
                      <div className="text-text-secondary text-sm mb-1">One-use invite code</div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="min-w-0 break-all text-sm font-mono font-bold text-primary-purple">
                          {status.partyCode}
                        </span>
                        <Button size="sm" variant="secondary" onClick={handleCopyCode} title="Copy party invite code">
                          {copied ? <><CheckIcon className="h-4 w-4 text-neon-green" />Copied!</> : <><ClipboardDocumentIcon className="h-4 w-4" />Copy</>}
                        </Button>
                      </div>
                    </div>
                  ) : partySnapshot?.isLeader ? (
                    <Button size="sm" variant="secondary" onClick={handleCreateInvite} disabled={isLoading} className="w-full mb-4">
                      Create invite code
                    </Button>
                  ) : (
                    <p className="text-sm text-text-secondary mb-4">Ask the party leader for a fresh invite code.</p>
                  )}

                  <Button variant="danger" onClick={handleLeaveParty} disabled={isLoading} className="w-full">
                    {isLoading ? 'Leaving...' : 'Leave Party'}
                  </Button>
                </Card>
              </>
            )}
          </div>

          {/* Right: Members List */}
          <Card>
            <h2 className="text-lg font-semibold mb-4">
              Party Members
            </h2>

            {!status.inParty ? (
              <div className="text-center py-8 text-text-muted">
                <UserGroupIcon className="h-12 w-12 mx-auto mb-3 opacity-50" />
                <p>Join or create a party to see members</p>
              </div>
            ) : members.length === 0 ? (
              <div className="text-center py-8 text-text-muted">
                <p>No members yet</p>
              </div>
            ) : (
              <div className="space-y-3">
                {members.map((member) => (
                  <div
                    key={member.clientId}
                    className="flex items-center justify-between glass-panel p-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-bg-hover rounded-full flex items-center justify-center">
                        {member.displayName.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-medium flex items-center gap-2">
                          {member.displayName}
                          {member.isHost && (
                            <span className="bg-warning/20 text-warning text-xs px-1.5 py-0.5 rounded">
                              Host
                            </span>
                          )}
                          {member.clientId === status.clientId && (
                            <span className="text-text-muted text-xs">(You)</span>
                          )}
                        </div>
                        {member.currentMap && (
                          <div className="text-sm text-text-secondary flex items-center gap-1">
                            <MapPinIcon className="h-3 w-3" />
                            {member.currentMap}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Add Friend button (if not self and not already friend) */}
                    {member.clientId !== status.clientId && !friends.some(f => f.clientId === member.clientId) && (
                      outgoingFriendRequests.some(r => r.clientId === member.clientId) ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleCancelFriendRequest(member.clientId)}
                          title="Cancel friend request"
                          className="text-yellow-400 border-yellow-500/30 hover:bg-yellow-500/20"
                        >
                          <XMarkIcon className="h-4 w-4" />
                          Cancel Request
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleAddFriend(member.clientId)}
                          title="Send friend request"
                        >
                          <UserPlusIcon className="h-4 w-4" />
                          Add Friend
                        </Button>
                      )
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'friends' && !status.registered && (
        <Card>
          <h2 className="text-lg font-semibold mb-2">Friends</h2>
          <p className="text-sm text-text-secondary">Friend requests, presence and targeted invites are being migrated to Supabase. The party invite code is available from the Party tab.</p>
        </Card>
      )}

      {activeTab === 'friends' && status.registered && (
        <div className="space-y-6">
          {/* Incoming Friend Requests */}
          {incomingFriendRequests.length > 0 && (
            <Card>
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                <BellIcon className="h-5 w-5 text-primary-purple" />
                Friend Requests ({incomingFriendRequests.length})
              </h2>
              <div className="space-y-3">
                {incomingFriendRequests.map((request) => (
                  <div
                    key={request.clientId}
                    className="flex items-center justify-between glass-panel p-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-bg-hover rounded-full flex items-center justify-center">
                        {request.displayName.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-medium">{request.displayName}</div>
                        <div className="text-sm text-text-secondary">Wants to be friends!</div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => handleAcceptFriendRequest(request.clientId)} title="Accept friend request">
                        <CheckIcon className="h-4 w-4" />
                        Accept
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => handleDeclineFriendRequest(request.clientId)} title="Decline friend request">
                        <XMarkIcon className="h-4 w-4" />
                        Decline
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Outgoing Friend Requests */}
          {outgoingFriendRequests.length > 0 && (
            <Card>
              <h2 className="text-lg font-semibold mb-4 text-text-secondary">
                Pending Requests ({outgoingFriendRequests.length})
              </h2>
              <div className="space-y-3">
                {outgoingFriendRequests.map((request) => (
                  <div
                    key={request.clientId}
                    className="flex items-center justify-between glass-panel p-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-bg-hover rounded-full flex items-center justify-center">
                        {request.displayName.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-medium">{request.displayName}</div>
                        <div className="text-sm text-text-secondary">Request pending.</div>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleCancelFriendRequest(request.clientId)}
                      title="Cancel friend request"
                      className="text-yellow-400 border-yellow-500/30 hover:bg-yellow-500/20"
                    >
                      <XMarkIcon className="h-4 w-4" />
                      Cancel Request
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Friends List */}
          <Card>
            <h2 className="text-lg font-semibold mb-4">Friends</h2>

            {friends.length === 0 ? (
            <div className="text-center py-8 text-text-muted">
              <UserGroupIcon className="h-12 w-12 mx-auto mb-3 opacity-50" />
              <p>No friends yet</p>
              <p className="text-sm mt-2">Add party members as friends to see them here</p>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Online friends first */}
              {friends
                .sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0))
                .map((friend) => (
                  <div
                    key={friend.clientId}
                    className="flex items-center justify-between glass-panel p-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <div className="w-8 h-8 bg-bg-hover rounded-full flex items-center justify-center">
                          {friend.displayName.charAt(0).toUpperCase()}
                        </div>
                        <span
                          className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-bg-card ${
                            friend.online ? 'bg-neon-green' : 'bg-text-muted'
                          }`}
                        />
                      </div>
                      <div>
                        <div className="font-medium">{friend.displayName}</div>
                        <div className="text-sm text-text-secondary">
                          {friend.online
                            ? friend.inParty
                              ? `In Party: ${friend.partyCode}`
                              : 'Online'
                            : 'Offline'}
                        </div>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      {/* Invite to party button (if online and we're in a party and not already invited) */}
                      {friend.online && status.inParty && !friend.inParty && !sentInvites.has(friend.clientId) && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleInviteFriend(friend.clientId)}
                          title="Invite to your party"
                        >
                          <UserPlusIcon className="h-4 w-4" />
                          Invite
                        </Button>
                      )}

                      {/* Cancel invite button (if we've sent an invite) */}
                      {friend.online && status.inParty && !friend.inParty && sentInvites.has(friend.clientId) && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleCancelInvite(friend.clientId)}
                          title="Cancel party invite"
                          className="text-yellow-400 border-yellow-500/30 hover:bg-yellow-500/20"
                        >
                          <XMarkIcon className="h-4 w-4" />
                          Cancel Invite
                        </Button>
                      )}

                      {/* Join their party button */}
                      {friend.online && friend.inParty && !status.inParty && friend.partyCode && (
                        <Button
                          size="sm"
                          onClick={async () => {
                            setIsLoading(true);
                            setError('');
                            try {
                              await JoinCentralParty(friend.partyCode!.trim().toUpperCase());
                            } catch (err: any) {
                              setError(err.message || 'Failed to join party');
                            } finally {
                              setIsLoading(false);
                            }
                          }}
                          disabled={isLoading}
                          title="Join their party"
                        >
                          <ArrowRightOnRectangleIcon className="h-4 w-4" />
                          Join Party
                        </Button>
                      )}

                      {/* Remove friend */}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleRemoveFriend(friend.clientId)}
                        title="Remove from friends list"
                        className="text-error hover:text-error/80"
                      >
                        <UserMinusIcon className="h-4 w-4" />
                        Remove
                      </Button>
                    </div>
                  </div>
                ))}
            </div>
          )}
          </Card>
        </div>
      )}

      {/* Info Box */}
      <Card className="mt-6">
        <h3 className="font-semibold text-sm mb-2">How it works</h3>
        <ul className="text-sm text-text-secondary space-y-1">
          <li>1. Create a party or join one with a code</li>
          <li>2. Your position is shared with party members in real-time</li>
          <li>3. Add party members as friends for quick invites next time</li>
          <li>4. Friends can see when you're online and in a party</li>
        </ul>
      </Card>
    </div>
  );
}
