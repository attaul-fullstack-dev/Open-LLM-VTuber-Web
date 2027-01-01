import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { isPeerMemoryInvalidation } from '../src/renderer/src/utils/memory-refresh-events';

test('another client memory invalidation requests a fresh overview', () => {
  assert.equal(isPeerMemoryInvalidation('character-memory-changed'), true);
});

test('ordinary socket and snapshot events do not cause a refresh loop', () => {
  for (const type of ['memory-overview', 'character-memory', 'audio', '']) {
    assert.equal(isPeerMemoryInvalidation(type), false, type);
  }
});
