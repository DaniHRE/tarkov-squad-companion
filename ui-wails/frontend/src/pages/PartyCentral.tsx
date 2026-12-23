import React, { useState, useEffect, useCallback, useRef } from 'react';
import type { User } from '@supabase/supabase-js';
import { getSupabaseClient } from '../lib/supabase';
import { createParty, createPartyInviteForSession, getPartyProfile, getPartySnapshot, joinParty, leaveParty, savePartyProfile, type SupabasePartySnapshot } from '../lib/party';
import {
  cancelFriendPartyInvite,
  cancelFriendRequest,
  getSocialSnapshot,
  joinPartyViaFriend,
  removeFriend,
  requestFriend,
  respondFriendPartyInvite,
  respondFriendRequest,
  sendFriendPartyInvite,
  watchFriendPresence,
  type FriendPartyInviteRecord,
} from '../lib/friends';
import { GetConfig } from '../../wailsjs/go/main/App';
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
import type { CentralPartyStatus, PartyMemberInfo, Friend } from '../types';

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
  const [pendingInvites, setPendingInvites] = useState<FriendPartyInviteRecord[]>([]);
  const [partyInvites, setPartyInvites] = useState<FriendPartyInviteRecord[]>([]);
  const presenceByFriend = useRef<Record<string, { online: boolean; inParty: boolean }>>({});
  const [incomingFriendRequests, setIncomingFriendRequests] = useState<FriendRequest[]>([]);
  const [outgoingFriendRequests, setOutgoingFriendRequests] = useState<FriendRequest[]>([]);
  const [joinCode, setJoinCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<'party' | 'friends'>('party');
  const [sentInvites, setSentInvites] = useState<Set<string>>(new Set());
  const [displayName, setDisplayName] = useState('');
  const [savedDisplayName, setSavedDisplayName] = useState('');
  const [profileColor, setProfileColor] = useState('#a3e635');
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);
  const [profileLoadFailed, setProfileLoadFailed] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState('');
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

  const refreshStatus = useCallback(async () => {
    if (!authClient || !authUser) return;
    try {
      const [snapshot, social] = await Promise.all([
        getPartySnapshot(authClient, authUser.id),
        getSocialSnapshot(authClient),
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
        registered: true,
        inParty: Boolean(snapshot.partyId),
        partyCode: partyInviteCode,
        isHost: snapshot.isLeader,
        memberCount: snapshot.members.length,
        serverUrl: 'Supabase',
        clientId: authUser.id,
      });
      setFriends(social.friends.map((friend) => ({
        clientId: friend.clientId,
        displayName: friend.displayName,
        online: presenceByFriend.current[friend.clientId]?.online ?? false,
        inParty: presenceByFriend.current[friend.clientId]?.inParty ?? false,
      })));
      setIncomingFriendRequests(social.requests.filter((request) => request.direction === 'incoming').map((request) => ({ clientId: request.clientId, displayName: request.displayName, timestamp: request.createdAt })));
      setOutgoingFriendRequests(social.requests.filter((request) => request.direction === 'outgoing').map((request) => ({ clientId: request.clientId, displayName: request.displayName, timestamp: request.createdAt })));
      setPartyInvites(social.partyInvites);
      setPendingInvites(social.partyInvites.filter((invite) => invite.direction === 'incoming' && invite.status === 'pending'));
      setSentInvites(new Set(social.partyInvites.filter((invite) => invite.direction === 'outgoing' && invite.status === 'pending').map((invite) => invite.otherUserId)));
    } catch (err) {
      console.error('Failed to refresh status:', err);
    }
  }, [authClient, authUser, partyInviteCode]);

  useEffect(() => {
    if (!authClient || !partySnapshot?.partyId) return;
    const partyId = partySnapshot.partyId;
    const channel = authClient
      .channel(`party-roster-${partyId}`, { config: { private: true } })
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'party_members', filter: `party_id=eq.${partyId}`,
      }, () => { void refreshStatus(); })
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'raid_sessions', filter: `party_id=eq.${partyId}`,
      }, () => { void refreshStatus(); })
      .subscribe((status, error) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('Party roster Realtime subscription failed:', error);
        }
      });
    return () => { void authClient.removeChannel(channel); };
  }, [authClient, partySnapshot?.partyId, refreshStatus]);

  const friendIdsKey = friends.map((friend) => friend.clientId).sort().join(',');
  useEffect(() => {
    if (!authClient || !authUser) return;
    return watchFriendPresence(
      authClient,
      authUser.id,
      displayName || generateDisplayName(),
      Boolean(partySnapshot?.partyId),
      friendIdsKey ? friendIdsKey.split(',') : [],
      (friendId, presence) => {
        presenceByFriend.current = { ...presenceByFriend.current, [friendId]: presence };
        setFriends((current) => current.map((friend) => friend.clientId === friendId
          ? { ...friend, online: presence.online, inParty: presence.inParty }
          : friend));
      },
      () => { void refreshStatus(); },
    );
  }, [authClient, authUser, displayName, friendIdsKey, partySnapshot?.partyId, refreshStatus]);

  useEffect(() => {
    if (!authClient || !partySnapshot?.sessionId) return;
    const sessionId = partySnapshot.sessionId;
    const channel = authClient
      .channel(`party-positions-${sessionId}`, { config: { private: true } })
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
      .subscribe((status, error) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('Party position Realtime subscription failed:', error);
        }
      });
    return () => { void authClient.removeChannel(channel); };
  }, [authClient, partySnapshot?.sessionId]);

  // Keep local config as a migration fallback, then prefer the nickname tied
  // to this authenticated Supabase account across devices.
  useEffect(() => {
    setIsLoadingProfile(Boolean(authClient && authUser));
    setProfileLoadFailed(false);
    let active = true;
    const loadProfile = async () => {
      let localName = '';
      try {
        const cfg = await GetConfig();
        const saved = cfg?.partySettings?.displayName;
        if (saved && saved !== 'Player') localName = saved.slice(0, 24);
      } catch {
        // Local settings are only a fallback when no account profile exists.
      }

      if (!active) return;
      const fallbackName = localName || generateDisplayName();
      setDisplayName(fallbackName);
      setSavedDisplayName('');
      setProfileMessage('');
      if (!authClient || !authUser) {
        setIsLoadingProfile(false);
        return;
      }

      try {
        const profile = await getPartyProfile(authClient, authUser.id);
        if (!active) return;
        if (profile) {
          setDisplayName(profile.nickname);
          setSavedDisplayName(profile.nickname);
          setProfileColor(profile.color);
        } else {
          setProfileColor('#a3e635');
        }
      } catch (err) {
        if (!active) return;
        setProfileLoadFailed(true);
        setProfileMessage(err instanceof Error ? `Could not load saved nickname: ${err.message}` : 'Could not load saved nickname.');
      } finally {
        if (active) setIsLoadingProfile(false);
      }
    };
    void loadProfile();
    return () => { active = false; };
  }, [authClient, authUser]);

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
    return () => clearInterval(interval);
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
      const { error: signOutError } = await authClient.auth.signOut();
      if (signOutError) throw signOutError;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not sign out.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!authClient || !authUser || isLoadingProfile) return;
    const nickname = displayName.trim();
    if (!nickname || nickname.length > 24) {
      setProfileMessage('Choose a nickname with 1 to 24 characters.');
      return;
    }
    setIsSavingProfile(true);
    setProfileMessage('');
    try {
      const profile = await savePartyProfile(authClient, authUser.id, nickname, profileColor);
      setProfileLoadFailed(false);
      setDisplayName(profile.nickname);
      setSavedDisplayName(profile.nickname);
      setProfileMessage(status.inParty
        ? 'Nickname saved to your account. Your current party keeps its existing name until you join another party.'
        : 'Nickname saved to your account and will be reused for your parties.');
    } catch (err) {
      setProfileMessage(err instanceof Error ? err.message : 'Could not save your nickname.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleCreateParty = async () => {
    if (!authClient) return;
    if (isLoadingProfile) return;
    if (profileLoadFailed) {
      setError('Save your account nickname before creating or joining a party.');
      return;
    }
    setIsLoading(true);
    setError('');
    try {
      const nickname = displayName.trim() || generateDisplayName();
      const created = await createParty(authClient, nickname, profileColor);
      setDisplayName(nickname);
      setSavedDisplayName(nickname);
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
    if (isLoadingProfile) return;
    if (profileLoadFailed) {
      setError('Save your account nickname before creating or joining a party.');
      return;
    }
    if (!joinCode.trim()) {
      setError('Please enter a party code');
      return;
    }
    setIsLoading(true);
    setError('');
    try {
      const nickname = displayName.trim() || generateDisplayName();
      await joinParty(authClient, joinCode, nickname, profileColor);
      setDisplayName(nickname);
      setSavedDisplayName(nickname);
      setPartyInviteCode('');
      setJoinCode('');
      await refreshStatus();
    } catch (err: any) {
      const message = err instanceof Error ? err.message : 'Failed to join party';
      setError(/already in a party/i.test(message)
        ? 'Leave your current party before joining this one.'
        : /invalid or expired invite/i.test(message)
          ? 'This code is invalid, expired, or already used. Ask the party leader for a fresh code.'
          : message);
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
      const inviteCode = await createPartyInviteForSession(authClient, partySnapshot.partyId, Boolean(partySnapshot.sessionId));
      setPartyInviteCode(inviteCode);
      await refreshStatus();
    } catch (err: any) {
      setError(err.message || 'Failed to create party invite');
      await refreshStatus();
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
    if (!authClient) return;
    try {
      await sendFriendPartyInvite(authClient, friendId);
      await refreshStatus();
    } catch (err: any) {
      setError(err.message || 'Failed to invite friend');
    }
  };

  const handleCancelInvite = async (friendId: string) => {
    if (!authClient) return;
    try {
      const invite = partyInvites.find((item) => item.direction === 'outgoing' && item.otherUserId === friendId && item.status === 'pending');
      if (invite) await cancelFriendPartyInvite(authClient, invite.id);
      await refreshStatus();
    } catch (err: any) {
      setError(err.message || 'Failed to cancel invite');
    }
  };

  const handleAcceptInvite = async (inviteId: string) => {
    if (!authClient) return;
    if (isLoadingProfile) return;
    if (profileLoadFailed) {
      setError('Save your account nickname before accepting a party invite.');
      setActiveTab('party');
      return;
    }
    setIsLoading(true);
    setError('');
    try {
      const nickname = displayName.trim() || generateDisplayName();
      await respondFriendPartyInvite(authClient, inviteId, true, nickname, profileColor);
      setDisplayName(nickname);
      setSavedDisplayName(nickname);
      setPartyInviteCode('');
      setActiveTab('party');
      await refreshStatus();
    } catch (err: any) {
      setError(err.message || 'Failed to accept invite');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeclineInvite = async (inviteId: string) => {
    if (!authClient) return;
    try {
      await respondFriendPartyInvite(authClient, inviteId, false, displayName || generateDisplayName());
      await refreshStatus();
    } catch (err: any) {
      setError(err.message || 'Failed to decline invite');
    }
  };

  const handleAddFriend = async (clientId: string) => {
    if (!authClient) return;
    try {
      await requestFriend(authClient, clientId);
      await refreshStatus();
    } catch (err: any) {
      setError(err.message || 'Failed to send friend request');
    }
  };

  const handleRemoveFriend = async (clientId: string) => {
    if (!authClient) return;
    try {
      await removeFriend(authClient, clientId);
      await refreshStatus();
    } catch (err: any) {
      setError(err.message || 'Failed to remove friend');
    }
  };

  const handleAcceptFriendRequest = async (clientId: string) => {
    if (!authClient) return;
    try {
      await respondFriendRequest(authClient, clientId, true);
      await refreshStatus();
    } catch (err: any) {
      setError(err.message || 'Failed to accept friend request');
    }
  };

  const handleDeclineFriendRequest = async (clientId: string) => {
    if (!authClient) return;
    try {
      await respondFriendRequest(authClient, clientId, false);
      await refreshStatus();
    } catch (err: any) {
      setError(err.message || 'Failed to decline friend request');
    }
  };

  const handleCancelFriendRequest = async (clientId: string) => {
    if (!authClient) return;
    try {
      await cancelFriendRequest(authClient, clientId);
      await refreshStatus();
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
            <UserGroupIcon className="h-7 w-7 text-brand-teal" />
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
            {authMode === 'sign-in' ? 'New to Tarkov Squad Companion?' : 'Already have an account?'}{' '}
            <button
              type="button"
              className="text-brand-teal hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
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
                  <span className="font-medium">{invite.displayName}</span>
                  <span className="text-text-secondary text-sm ml-2">invited you to party</span>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => handleAcceptInvite(invite.id)} disabled={isLoading || isLoadingProfile} title="Accept party invite">
                    <CheckIcon className="h-4 w-4" />
                    Accept
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => handleDeclineInvite(invite.id)} disabled={isLoading} title="Decline party invite">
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
              ? 'bg-brand-teal text-white'
              : 'text-text-muted hover:text-text-primary'
          }`}
        >
          Party
        </button>
        <button
          onClick={() => setActiveTab('friends')}
          className={`flex-1 py-2 px-4 rounded-md text-sm font-medium transition ${
            activeTab === 'friends'
              ? 'bg-brand-teal text-white'
              : 'text-text-muted hover:text-text-primary'
          }`}
        >
          Friends ({friends.filter(f => f.online).length}/{friends.length})
        </button>
      </div>

      {activeTab === 'party' && (
        <>
        <Card className="mb-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold">Squad nickname</h2>
              <p className="mt-1 text-sm text-text-secondary">
                Shown to your squad and friends, then reused whenever you create or join a party.
              </p>
            </div>
            <Button
              onClick={handleSaveProfile}
              disabled={isLoadingProfile || isSavingProfile || isLoading || !displayName.trim() || displayName.trim() === savedDisplayName}
              loading={isLoadingProfile || isSavingProfile}
              variant="secondary"
              size="sm"
              icon={<CheckIcon className="h-4 w-4" />}
            >
              {isLoadingProfile ? 'Loading nickname…' : 'Save nickname'}
            </Button>
          </div>
          <label className="mt-4 block text-sm font-medium text-text-secondary">
            Account nickname
            <input
              type="text"
              value={displayName}
              maxLength={24}
              autoComplete="nickname"
              onChange={(event) => { setDisplayName(event.target.value.slice(0, 24)); setProfileMessage(''); }}
              className="glass-input mt-2 w-full px-3 py-2 text-text-primary"
            />
          </label>
          {status.inParty && (
            <p className="mt-2 text-xs text-text-muted">
              Your current party keeps its current name. This nickname is used the next time you join a party.
            </p>
          )}
          {profileMessage && <p role="status" aria-live="polite" className="mt-2 text-sm text-text-secondary">{profileMessage}</p>}
        </Card>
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
                  <Button onClick={handleCreateParty} disabled={isLoading || isLoadingProfile} className="w-full">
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
                      placeholder="XXXX-XXXX-XXXX-XXXX invite code"
                      className="flex-1 glass-input px-3 py-2 text-white placeholder-text-muted"
                    />
                    <Button onClick={handleJoinParty} disabled={isLoading || isLoadingProfile || !joinCode.trim()}>
                      <ArrowRightOnRectangleIcon className="h-5 w-5" />
                      Join
                    </Button>
                  </div>
                  <p className="mt-3 text-xs text-text-muted">
                    Each account can be in one party at a time. Leave another party before joining this one.
                  </p>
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
                    <span className="bg-brand-teal/20 text-brand-teal px-2 py-1 rounded text-sm">
                      {status.memberCount} / 5 members
                    </span>
                  </div>

                  {status.partyCode ? (
                    <div className="glass-panel p-4 mb-4">
                      <div className="text-text-secondary text-sm mb-1">One-use invite code</div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="min-w-0 break-all text-sm font-mono font-bold text-brand-teal">
                          {status.partyCode}
                        </span>
                        <Button size="sm" variant="secondary" onClick={handleCopyCode} title="Copy party invite code">
                          {copied ? <><CheckIcon className="h-4 w-4 text-brand-teal" />Copied!</> : <><ClipboardDocumentIcon className="h-4 w-4" />Copy</>}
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

                  <p className="mb-3 text-xs text-text-muted">
                    To join a different party, leave this one first.
                  </p>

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
        </>
      )}

      {activeTab === 'friends' && !status.registered && (
        <Card>
          <h2 className="text-lg font-semibold mb-2">Friends</h2>
          <p className="text-sm text-text-secondary">Sign in to manage friends, presence and targeted party invites. The party invite code is available from the Party tab.</p>
        </Card>
      )}

      {activeTab === 'friends' && status.registered && (
        <div className="space-y-6">
          {/* Incoming Friend Requests */}
          {incomingFriendRequests.length > 0 && (
            <Card>
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                <BellIcon className="h-5 w-5 text-brand-teal" />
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
                            friend.online ? 'bg-brand-teal' : 'bg-text-muted'
                          }`}
                        />
                      </div>
                      <div>
                        <div className="font-medium">{friend.displayName}</div>
                        <div className="text-sm text-text-secondary">
                          {friend.online
                            ? friend.inParty
                              ? 'In a party'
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
                      {friend.online && friend.inParty && !status.inParty && (
                        <Button
                          size="sm"
                          onClick={async () => {
                            if (isLoadingProfile) return;
                            if (profileLoadFailed) {
                              setError('Save your account nickname before joining a party.');
                              setActiveTab('party');
                              return;
                            }
                            setIsLoading(true);
                            setError('');
                            try {
                              const nickname = displayName.trim() || generateDisplayName();
                              await joinPartyViaFriend(authClient!, friend.clientId, nickname, profileColor);
                              setDisplayName(nickname);
                              setSavedDisplayName(nickname);
                              setActiveTab('party');
                              await refreshStatus();
                            } catch (err: any) {
                              setError(err.message || 'Failed to join party');
                            } finally {
                              setIsLoading(false);
                            }
                          }}
                          disabled={isLoading || isLoadingProfile}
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
