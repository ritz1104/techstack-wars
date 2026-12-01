'use strict';

const { Batch, Team, AuctionLot } = require('../models');
const ApiError = require('../utils/ApiError');

const transitions = {
  registration: ['registration_closed'],
  registration_closed: ['problem_auction'],
  problem_auction: ['resource_auction'],
  resource_auction: ['build_sprint'],
  build_sprint: ['submission_closed'],
  submission_closed: ['judging'],
  judging: ['results_published'],
  results_published: ['completed'],
  completed: []
};

async function transition(batchId, phase, { override = false } = {}) {
  const batch = await Batch.findById(batchId);
  if (!batch) throw new ApiError(404, 'Batch not found.');
  if (!Object.prototype.hasOwnProperty.call(transitions, phase)) throw new ApiError(400, 'Invalid competition phase.');
  if (!override && !transitions[batch.phase].includes(phase)) throw new ApiError(400, `Cannot transition from ${batch.phase} to ${phase}.`);
  if (!override && phase === 'build_sprint') {
    const incomplete = await Team.countDocuments({ batch: batch._id, projectLot: null });
    if (incomplete) throw new ApiError(400, 'Every team must have a problem statement before the build sprint starts.');
  }
  batch.phase = phase;
  if (phase === 'results_published') batch.resultsPublishedAt = new Date();
  await batch.save();
  return batch;
}

async function getState(batchId) {
  const batch = await Batch.findById(batchId);
  if (!batch) throw new ApiError(404, 'Batch not found.');
  const [teams, openLots] = await Promise.all([
    Team.countDocuments({ batch: batch._id }),
    AuctionLot.countDocuments({ batch: batch._id, status: 'open' })
  ]);
  return { batch, teams, openLots };
}

module.exports = { transition, getState, transitions };
