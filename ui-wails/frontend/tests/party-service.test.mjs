import assert from 'node:assert/strict';
import test from 'node:test';
import { joinParty, normalizePartyMapId, updatePartyPosition } from '../src/lib/party.ts';

test('normalizes existing Tarkov map identifiers to the hosted map ids', () => {
  assert.equal(normalizePartyMapId('bigmap'), 'customs');
  assert.equal(normalizePartyMapId('Factory Night'), 'factory');
  assert.equal(normalizePartyMapId('tarkovstreets'), 'streets-of-tarkov');
  assert.equal(normalizePartyMapId('groundzero'), 'ground-zero');
  assert.equal(normalizePartyMapId(''), null);
  assert.equal(normalizePartyMapId('Invalid/Map'), null);
});

test('party invite redemption validates and normalizes the one-use token', async () => {
  let rpcArgs;
  const client = {
    rpc: async (_name, args) => {
      rpcArgs = args;
      return { data: 'party-id', error: null };
    },
  };
  await assert.rejects(() => joinParty(client, 'not-a-token', 'Player'), /64-character/);
  await joinParty(client, 'A'.repeat(64), ' Player ');
  assert.equal(rpcArgs.p_token, 'a'.repeat(64));
  assert.equal(rpcArgs.p_nickname, 'Player');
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
