'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const batchService = require('../services/batch.service');

test('batch codes are normalized to uppercase', () => {
  assert.equal(batchService.normalizeCode(' fs35 '), 'FS35');
});

test('batch form credit strings are normalized to integers', async () => {
  assert.equal(batchService.normalizeStartingCredits('100'), 100);
  assert.throws(() => batchService.normalizeStartingCredits('100.5'), /non-negative integer/);
});
