import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileCoverage } from '../scripts/coverage-inventory.mjs';

test('browser inventory pairs nested tests and captures by ID even with equal totals', () => {
  const spec = (id, status = 'expected') => ({ id, title: 'same label', file: 'a.spec.mjs', line: 12,
    tests: [{ status, results: [{ status: 'passed' }] }] });
  const suites = [{ specs: [spec('a'), spec('ignored', 'skipped')], suites: [{ specs: [spec('b')] }] }];
  const inventory = reconcileCoverage(suites, ['b', 'a'], ['a.spec.mjs', 'other.spec.mjs']);
  assert.deepEqual(inventory.tests.map(t => t.id), ['a', 'b']);
  assert.deepEqual(inventory.skipped.map(t => t.id), ['ignored']);
  assert.deepEqual(inventory.excludedFiles, ['other.spec.mjs']);
  assert.throws(() => reconcileCoverage(suites, ['a', 'a'], []), /Duplicate/);
  assert.throws(() => reconcileCoverage(suites, ['b', 'wrong'], []), /Missing capture/);
  assert.throws(() => reconcileCoverage(suites, ['b', 'a', 'extra'], []), /Unexpected/);
  assert.throws(() => reconcileCoverage([{ specs: [spec('flaky', 'flaky')] }], ['flaky'], []), /clean pass/);
});
