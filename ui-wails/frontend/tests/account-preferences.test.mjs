import assert from 'node:assert/strict';
import test from 'node:test';
import {
  accountPreferencesFromConfig,
  applyAccountPreferences,
  saveAccountPreferences,
  syncAccountPreferences,
} from '../src/lib/accountPreferences.ts';

function config() {
  return {
    remoteId: 'private-remote-id', screenshotDir: 'C:/private/screens', logsDir: 'C:/private/logs',
    autoConnect: true, autoProcessExisting: false, positionUpdateThrottleMs: 1000, debugLogging: false,
    darkMode: true, enableQuestTracking: true, tarkovTrackerUrl: 'https://provider.invalid',
    tarkovTrackerToken: 'private-provider-token', tarkovTrackerGameMode: 'pve',
    monitorOptions: { debounceTimeMs: 200, ignoreInitial: true },
    reconnectOptions: { reconnectIntervalMs: 1000, maxReconnectAttempts: 5 },
    updateSettings: { enableAutoCheck: true, checkIntervalHours: 24, updateChannel: 'beta' },
    partySettings: { enabled: true, serverUrl: 'wss://legacy.invalid', clientId: 'private-client-id', displayName: 'Player' },
    setupComplete: true,
  };
}

test('account preference payload excludes device paths, IDs, and provider secrets', () => {
  const payload = accountPreferencesFromConfig(config());
  assert.deepEqual(Object.keys(payload).sort(), [
    'autoProcessExisting', 'enableQuestTracking', 'positionUpdateThrottleMs', 'tarkovTrackerGameMode', 'updateSettings', 'version',
  ]);
  assert.equal(payload.tarkovTrackerGameMode, 'pve');
  assert.equal(payload.updateSettings.updateChannel, 'beta');
});

test('restored preferences are validated and preserve device-local configuration', () => {
  const local = config();
  const restored = applyAccountPreferences(local, {
    version: 1,
    autoProcessExisting: true,
    positionUpdateThrottleMs: 99,
    tarkovTrackerGameMode: 'invalid',
    updateSettings: { checkIntervalHours: 999, updateChannel: 'invalid' },
    screenshotDir: 'C:/attacker/path',
    tarkovTrackerToken: 'attacker-token',
  });
  assert.equal(restored.autoProcessExisting, true);
  assert.equal(restored.positionUpdateThrottleMs, 1000);
  assert.equal(restored.tarkovTrackerGameMode, 'pve');
  assert.equal(restored.updateSettings.checkIntervalHours, 24);
  assert.equal(restored.updateSettings.updateChannel, 'stable');
  assert.equal(restored.screenshotDir, local.screenshotDir);
  assert.equal(restored.tarkovTrackerToken, local.tarkovTrackerToken);
});

test('missing account preferences seed only the authenticated user row', async () => {
  let written;
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'auth-user-id' } }, error: null }) },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      upsert: async (row, options) => { written = { row, options }; return { error: null }; },
    }),
  };
  const local = config();
  assert.equal(await syncAccountPreferences(client, local), local);
  assert.equal(written.row.user_id, 'auth-user-id');
  assert.equal(written.options.onConflict, 'user_id');
  assert.equal('remoteId' in written.row.settings, false);
  assert.equal('tarkovTrackerToken' in written.row.settings, false);
});

test('existing account preferences restore only the versioned safe subset', async () => {
  let written = false;
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'auth-user-id' } }, error: null }) },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({
        data: { settings: { version: 1, autoProcessExisting: true, updateSettings: { updateChannel: 'stable' }, screenshotDir: 'remote-path' } },
        error: null,
      }) }) }),
      upsert: async () => { written = true; return { error: null }; },
    }),
  };
  const local = config();
  const restored = await syncAccountPreferences(client, local);
  assert.equal(restored.autoProcessExisting, true);
  assert.equal(restored.updateSettings.updateChannel, 'stable');
  assert.equal(restored.screenshotDir, local.screenshotDir);
  assert.equal(restored.tarkovTrackerToken, local.tarkovTrackerToken);
  assert.equal(written, false);
});

test('saving account preferences writes a safe payload under the authenticated UID', async () => {
  let written;
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'auth-user-id' } }, error: null }) },
    from: () => ({ upsert: async (row, options) => { written = { row, options }; return { error: null }; } }),
  };
  assert.equal(await saveAccountPreferences(client, config()), true);
  assert.equal(written.row.user_id, 'auth-user-id');
  assert.equal(written.options.onConflict, 'user_id');
  assert.equal(written.row.settings.version, 1);
  assert.equal('remoteId' in written.row.settings, false);
  assert.equal('tarkovTrackerToken' in written.row.settings, false);
});

test('preference writes do not run without an authenticated account', async () => {
  const client = { auth: { getUser: async () => ({ data: { user: null }, error: null }) } };
  assert.equal(await saveAccountPreferences(client, config()), false);
});
