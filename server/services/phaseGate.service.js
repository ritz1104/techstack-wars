'use strict';

const { AuctionSequence, AuctionLot, TimedAuction, Team, Batch } = require('../models');
const ApiError = require('../utils/ApiError');

const LOCKED_MESSAGE = 'Resource and tech bidding and the pack store open after the problem-statement auction ends, so every team knows its challenge first.';

// The problem-statement auction is "finished" when its sequence is completed or cancelled.
// Without a sequence (problem statements auctioned one by one), it is finished once no
// problem-statement auction is running and every team has a problem or none are left unsold.
async function problemAuctionStatus(batchId) {
  const batch = await Batch.findById(batchId).select('resourcesUnlocked').lean();
  if (batch?.resourcesUnlocked) return { finished: true, manual: true };
  const sequence = await AuctionSequence.findOne({ batch: batchId }).select('status').lean();
  if (sequence) {
    if (['completed', 'cancelled'].includes(sequence.status)) return { finished: true };
    return { finished: false, reason: sequence.status === 'draft' ? 'The problem-statement auction has not started yet.' : 'The problem-statement auction is still running.' };
  }
  const projectLots = await AuctionLot.find({ batch: batchId, type: 'project' }).select('_id status').lean();
  if (!projectLots.length) return { finished: true };
  const running = await TimedAuction.exists({ batch: batchId, lot: { $in: projectLots.map(lot => lot._id) }, state: { $in: ['active', 'paused', 'finalizing'] } });
  if (running) return { finished: false, reason: 'A problem-statement auction is still running.' };
  const openProjects = projectLots.some(lot => lot.status === 'open');
  const [teams, withProject] = await Promise.all([Team.countDocuments({ batch: batchId }), Team.countDocuments({ batch: batchId, projectLot: { $ne: null } })]);
  if (!openProjects || (teams > 0 && withProject === teams)) return { finished: true };
  return { finished: false, reason: 'Some teams still need a problem statement.' };
}

async function assertProblemAuctionFinished(batchId) {
  const status = await problemAuctionStatus(batchId);
  if (!status.finished) throw new ApiError(400, `${LOCKED_MESSAGE} ${status.reason}`);
}

module.exports = { problemAuctionStatus, assertProblemAuctionFinished, LOCKED_MESSAGE };
