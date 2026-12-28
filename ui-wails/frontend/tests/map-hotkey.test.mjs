import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shouldToggleMapOnKeyDown } from '../src/utils/map-hotkey.js';

function keyEvent(overrides = {}) {
  return { repeat: false, key: 'm', ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, target: null, ...overrides };
}

test('M toggles only on a fresh unmodified keydown', () => {
  assert.equal(shouldToggleMapOnKeyDown(keyEvent()), true);
  assert.equal(shouldToggleMapOnKeyDown(keyEvent({ repeat: true })), false);
  assert.equal(shouldToggleMapOnKeyDown(keyEvent({ key: 'M', shiftKey: true })), false);
  assert.equal(shouldToggleMapOnKeyDown(keyEvent({ key: 'm', ctrlKey: true })), false);
});

test('M does not toggle while a text control owns focus', () => {
  const target = { closest: selector => selector.includes('input') ? {} : null };
  assert.equal(shouldToggleMapOnKeyDown(keyEvent({ target })), false);
  assert.equal(shouldToggleMapOnKeyDown(keyEvent({ target: { closest: () => null } })), true);
});
