import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeStartupDirectoryState } from '../src/features/startup/directory-checks.ts';

test('accessible startup directories count as successful checks', () => {
  assert.equal(normalizeStartupDirectoryState('ready'), 'done');
});

test('startup directory problems keep their specific state', () => {
  for (const state of ['missing', 'not_configured', 'not_directory', 'unreadable', 'unavailable']) {
    assert.equal(normalizeStartupDirectoryState(state), state);
  }
});

test('unknown startup directory responses are reported as unavailable checks', () => {
  assert.equal(normalizeStartupDirectoryState(undefined), 'issue');
  assert.equal(normalizeStartupDirectoryState('unexpected'), 'issue');
});
