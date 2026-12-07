import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AUDIO_PREFERENCE_KEY, createAudioPreference } from '../infrastructure/persistence/audioPreference';
import { SCHEMA_VERSION } from '../kernel/ports/officeSave';
import { OfficeAudioManager, audioManager } from '../world/engine/audioManager';
import { useWorldStore } from '../world/store/useWorldStore';

test('audio toggle restores mute and then unmute in a fresh manager without unlocking audio', () => {
  const values = new Map<string, string>();
  const storage = () => ({
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  });
  const first = new OfficeAudioManager(createAudioPreference(storage));
  assert.equal(first.isEnabled(), true);
  assert.equal(values.size, 0, 'Loading a missing preference must not write anything');
  assert.equal(first.toggleEnabled(), false);
  assert.deepEqual(JSON.parse(values.get(AUDIO_PREFERENCE_KEY)!), { schemaVersion: SCHEMA_VERSION, enabled: false });

  const reloaded = new OfficeAudioManager(createAudioPreference(storage));
  assert.equal(reloaded.isEnabled(), false);
  assert.equal(reloaded.isUnlocked(), false, 'Preference restoration must not start or unlock audio');
  reloaded.playFootstep(1_000);
  assert.deepEqual(reloaded.getRecentPlayedSounds(), [], 'A restored mute must suppress gameplay effects');
  assert.equal(reloaded.toggleEnabled(), true);

  const enabledReload = new OfficeAudioManager(createAudioPreference(storage));
  assert.equal(enabledReload.isEnabled(), true);
  assert.equal(enabledReload.isUnlocked(), false);
  assert.equal(
    useWorldStore.getState().audioEnabled,
    audioManager.isEnabled(),
    'HUD state starts from actual audio state',
  );
});

test('malformed, non-boolean, and wrong-version audio settings default enabled without being rewritten', () => {
  for (const raw of [
    null,
    '{broken',
    'null',
    JSON.stringify({ schemaVersion: SCHEMA_VERSION, enabled: 'false' }),
    JSON.stringify({ schemaVersion: SCHEMA_VERSION + 1, enabled: false }),
  ]) {
    const preference = createAudioPreference(() => ({
      getItem: () => raw,
      setItem: () => assert.fail('Reading invalid storage must not rewrite it'),
    }));
    assert.equal(preference.load(), true);
  }
});

test('blocked or unwritable browser storage still allows changing audio for the current page', () => {
  for (const storage of [
    () => undefined,
    () => {
      throw new Error('Storage is blocked');
    },
    () => ({
      getItem: () => null,
      setItem: () => {
        throw new Error('Quota exceeded');
      },
    }),
  ]) {
    const preference = createAudioPreference(storage);
    const manager = new OfficeAudioManager(preference);
    assert.equal(manager.isEnabled(), true);
    assert.equal(manager.toggleEnabled(), false);
    assert.equal(manager.isEnabled(), false);
    assert.equal(preference.load(), true, 'A new page falls back to enabled when nothing can persist');
  }
});
