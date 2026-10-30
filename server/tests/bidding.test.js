'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { bidBody } = require('../validators/bidding.validator');

test('bids must be positive multiples of five', () => {
  assert.deepEqual(bidBody({ body: { amount: 10 } }), []);
  assert.notDeepEqual(bidBody({ body: { amount: 11 } }), []);
  assert.notDeepEqual(bidBody({ body: { amount: 0 } }), []);
});
