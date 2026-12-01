'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { TimedAuction, Evaluation, Submission, Batch, AuctionSequence, Bid } = require('../models');
const lifecycle = require('../services/lifecycle.service');

test('timed auction exposes the persistent state machine', () => {
  assert.deepEqual(TimedAuction.schema.path('state').enumValues, ['scheduled', 'active', 'paused', 'finalizing', 'sold', 'unsold', 'cancelled']);
  assert.equal(TimedAuction.schema.path('deadline').instance, 'Date');
});

test('competition lifecycle only allows declared transitions', () => {
  assert.deepEqual(lifecycle.transitions.registration, ['registration_closed']);
  assert.deepEqual(lifecycle.transitions.judging, ['results_published']);
  assert.deepEqual(lifecycle.transitions.completed, []);
});

test('submission and evaluation schemas protect ownership and score bounds', () => {
  assert.equal(Submission.schema.indexes().some(([, options]) => options.unique), true);
  assert.equal(Evaluation.schema.path('scores.relevance').options.max, 25);
  assert.equal(Evaluation.schema.path('scores.presentation').options.max, 10);
  assert.ok(Batch.schema.path('submissionDeadline'));
});

test('sequential auctions persist ordering, retry policy, and auction-scoped bids', () => {
  assert.ok(AuctionSequence.schema.path('lotOrder'));
  assert.ok(AuctionSequence.schema.path('completedResults'));
  assert.equal(AuctionSequence.schema.path('repeatUnsold').defaultValue, false);
  assert.ok(Bid.schema.path('auction'));
});
