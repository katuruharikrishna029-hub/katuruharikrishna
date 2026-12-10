// global-search.test.js – tests for MusicProviderManager.globalSearch
import assert from 'node:assert/strict';
import test from 'node:test';
import manager from '../backend/providers/index.js';

test('MusicProviderManager.globalSearch returns results array', async (t) => {
  const res = await manager.globalSearch('test');
  assert.ok(res);
  assert.ok(Array.isArray(res.results), 'results should be an array');
});
