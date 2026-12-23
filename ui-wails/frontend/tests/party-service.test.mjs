import assert from 'node:assert/strict';
import test from 'node:test';
import { createParty, createPartyInviteForSession, getPartyProfile, getPartySnapshot, joinParty, normalizePartyMapId, savePartyProfile, updatePartyPosition } from '../src/lib/party.ts';
import { getSocialSnapshot, requestFriend, watchFriendPresence } from '../src/lib/friends.ts';

test('normalizes existing Tarkov map identifiers to the hosted map ids', () => {
  assert.equal(normalizePartyMapId('bigmap'), 'customs');
  assert.equal(normalizePartyMapId('Factory Night'), 'factory');
  assert.equal(normalizePartyMapId('tarkovstreets'), 'streets-of-tarkov');
  assert.equal(normalizePartyMapId('groundzero'), 'ground-zero');
  assert.equal(normalizePartyMapId(''), null);
  assert.equal(normalizePartyMapId('Invalid/Map'), null);
});

test('party snapshots use the authenticated user id supplied by the app without calling Auth', async () => {
  let authCalls = 0;
  let filteredUserId = '';
  const client = {
    auth: { getUser: async () => { authCalls += 1; return { data: { user: { id: 'server-user' } }, error: null }; } },
    from: (table) => {
      assert.equal(table, 'party_members');
      return {
        select: () => ({
          eq: (_column, value) => {
            filteredUserId = value;
            return { maybeSingle: async () => ({ data: null, error: null }) };
          },
        }),
      };
    },
  };

  const snapshot = await getPartySnapshot(client, 'session-user');
  assert.equal(snapshot.partyId, null);
  assert.equal(filteredUserId, 'session-user');
  assert.equal(authCalls, 0);
});

test('party snapshots still verify the user when no authenticated id is supplied', async () => {
  let authCalls = 0;
  let filteredUserId = '';
  const client = {
    auth: { getUser: async () => { authCalls += 1; return { data: { user: { id: 'verified-user' } }, error: null }; } },
    from: () => ({
      select: () => ({
        eq: (_column, value) => {
          filteredUserId = value;
          return { maybeSingle: async () => ({ data: null, error: null }) };
        },
      }),
    }),
  };

  await getPartySnapshot(client);
  assert.equal(filteredUserId, 'verified-user');
  assert.equal(authCalls, 1);
});

test('party profile loads the saved account nickname without another Auth lookup', async () => {
  let selectedUserId = '';
  const client = {
    from: (table) => {
      assert.equal(table, 'profiles');
      return {
        select: (columns) => {
          assert.equal(columns, 'nickname, color');
          return {
            eq: (_column, userId) => {
              selectedUserId = userId;
              return { maybeSingle: async () => ({ data: { nickname: 'Dino', color: '#123456' }, error: null }) };
            },
          };
        },
      };
    },
  };

  assert.deepEqual(await getPartyProfile(client, 'account-1'), { nickname: 'Dino', color: '#123456' });
  assert.equal(selectedUserId, 'account-1');
});

test('party profile saves a trimmed nickname to the signed-in account row', async () => {
  let saved = null;
  const client = {
    from: (table) => {
      assert.equal(table, 'profiles');
      return {
        upsert: async (row, options) => {
          saved = { row, options };
          return { error: null };
        },
      };
    },
  };

  assert.deepEqual(await savePartyProfile(client, 'account-1', '  Dino  ', '#123456'), {
    nickname: 'Dino',
    color: '#123456',
  });
  assert.deepEqual(saved, {
    row: { user_id: 'account-1', nickname: 'Dino', color: '#123456' },
    options: { onConflict: 'user_id' },
  });
  await assert.rejects(() => savePartyProfile(client, 'account-1', '   '), /1 to 24 characters/);
});

test('party invite redemption sends new short codes in the format accepted by the hosted RPC', async () => {
  const rpcArgs = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) },
    from: () => ({ upsert: async () => ({ error: null }) }),
    rpc: async (name, args) => {
      rpcArgs.push({ name, args });
      return { data: 'party-id', error: null };
    },
  };
  await assert.rejects(() => joinParty(client, 'not-a-token', 'Player'), /party invite code/);
  await joinParty(client, 'ABCD-EF01-2345-6789', ' Player ');
  await joinParty(client, 'ABCDEF0123456789', 'Player');
  await joinParty(client, 'A'.repeat(64), 'Player');
  assert.equal(rpcArgs[0].args.p_token, 'abcd-ef01-2345-6789');
  assert.equal(rpcArgs[0].args.p_nickname, 'Player');
  assert.equal(rpcArgs[1].args.p_token, 'abcd-ef01-2345-6789');
  assert.equal(rpcArgs[2].args.p_token, 'a'.repeat(64));
});

test('party creation uses one authenticated atomic RPC and maps its result', async () => {
  const calls = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) },
    from: () => ({ upsert: async () => ({ error: null }) }),
    rpc: async (name, args) => {
      calls.push({ name, args });
      return { data: [{ party_id: 'party-1', invite_code: 'a'.repeat(64), session_id: 'session-1' }], error: null };
    },
  };
  const created = await createParty(client, ' Player ');
  assert.deepEqual(created, { partyId: 'party-1', inviteCode: 'a'.repeat(64), sessionId: 'session-1' });
  assert.deepEqual(calls, [{
    name: 'create_party_with_invite',
    args: { p_nickname: 'Player', p_color: '#a3e635', p_ttl_minutes: 60 },
  }]);
});

test('party creation reports an incomplete RPC response without making follow-up mutations', async () => {
  const calls = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) },
    from: () => ({ upsert: async () => ({ error: null }) }),
    rpc: async (name) => { calls.push(name); return { data: [], error: null }; },
  };
  await assert.rejects(() => createParty(client, 'Player'), /complete party setup/);
  assert.deepEqual(calls, ['create_party_with_invite']);
});

test('expired party session is restored before a new code is created', async () => {
  const calls = [];
  const client = { rpc: async (name) => {
    calls.push(name);
    return { data: name === 'start_party_session' ? 'session-2' : 'invite-2', error: null };
  } };
  assert.equal(await createPartyInviteForSession(client, 'party-1', false), 'invite-2');
  assert.deepEqual(calls, ['start_party_session', 'create_party_invite']);
});

test('failed session restore does not create an unusable party invite', async () => {
  const calls = [];
  const client = { rpc: async (name) => {
    calls.push(name);
    return { data: null, error: { message: 'session unavailable' } };
  } };
  await assert.rejects(() => createPartyInviteForSession(client, 'party-1', false), /session unavailable/);
  assert.deepEqual(calls, ['start_party_session']);
});

test('position update rejects malformed values and normalizes rotation', async () => {
  const calls = [];
  const client = {
    rpc: async (name, args) => {
      calls.push({ name, args });
      return { error: null };
    },
  };
  await updatePartyPosition(client, 'session-id', 'customs', { x: 1, y: 2, z: 3, rotation: -15 });
  await updatePartyPosition(client, 'session-id', 'customs', { x: Number.NaN, y: 2, z: 3, rotation: 0 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'update_party_position');
  assert.equal(calls[0].args.p_rotation, 345);
  assert.equal(calls[0].args.p_map_id, 'customs');
});

test('social snapshot maps hosted requests and targeted invites into UI records', async () => {
  const client = {
    rpc: async (name) => ({
      data: {
        list_friends: [{ friend_id: 'friend-1', display_name: 'Squadmate', color: '#a3e635' }],
        list_friend_requests: [{ direction: 'incoming', other_user_id: 'requester-1', display_name: 'New Friend', created_at: 'now' }],
        list_friend_party_invites: [{ id: 'invite-1', other_user_id: 'leader-1', direction: 'incoming', display_name: 'Leader', status: 'pending', created_at: 'now', expires_at: 'later' }],
      }[name],
      error: null,
    }),
  };
  const snapshot = await getSocialSnapshot(client);
  assert.equal(snapshot.friends[0].clientId, 'friend-1');
  assert.equal(snapshot.requests[0].direction, 'incoming');
  assert.equal(snapshot.partyInvites[0].id, 'invite-1');
});

test('friend request RPC receives only the selected target user id', async () => {
  let args;
  const client = { rpc: async (_name, callArgs) => { args = callArgs; return { error: null }; } };
  await requestFriend(client, 'friend-2');
  assert.deepEqual(args, { p_target_id: 'friend-2' });
});

test('friend presence waits for subscription before reporting offline and uses private channels', () => {
  const channels = new Map();
  const removedChannels = [];
  const client = {
    removeChannel: async (channel) => { removedChannels.push(channel.topic); return 'ok'; },
    channel: (topic, options) => {
      const channel = {
        topic,
        options,
        handlers: [],
        subscribeCallbacks: [],
        state: {},
        on(_type, _filter, callback) { this.handlers.push(callback); return this; },
        subscribe(callback) { if (callback) this.subscribeCallbacks.push(callback); return this; },
        presenceState() { return this.state; },
        track: async () => 'ok',
        untrack: async () => 'ok',
      };
      channels.set(topic, channel);
      return channel;
    },
  };
  const observations = [];
  const stop = watchFriendPresence(client, 'self-id', 'Player', false, ['friend-id'], (_id, presence) => {
    observations.push(presence);
  }, () => {});

  const ownChannel = channels.get('friend-presence:self-id');
  const socialChannel = channels.get('social-changes-self-id');
  const friendChannel = channels.get('friend-presence:friend-id');
  assert.equal(ownChannel.options.config.private, true);
  assert.equal(socialChannel.options.config.private, true);
  assert.equal(friendChannel.options.config.private, true);
  assert.deepEqual(observations, [], 'an unready channel must not establish a false offline baseline');

  friendChannel.subscribeCallbacks[0]('SUBSCRIBED');
  assert.deepEqual(observations, [{ online: false, inParty: false }]);
  friendChannel.state = { 'friend-id': [{ inParty: true }] };
  friendChannel.handlers[0]();
  assert.deepEqual(observations.at(-1), { online: true, inParty: true });
  stop();
  assert.deepEqual(new Set(removedChannels), new Set(['friend-presence:self-id', 'social-changes-self-id', 'friend-presence:friend-id']));
});
