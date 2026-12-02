'use strict';

const mongoose = require('mongoose');
const { AuctionSequence, AuctionLot, TimedAuction, Team, Batch, Bid } = require('../models');
const ApiError = require('../utils/ApiError');

const LIVE_LOT_FIELDS = 'title description problemStatementId category difficulty type minimumBuy openingBid currentBid currentLeaderTeam mvp';
const sequenceStates = ['draft', 'active', 'paused', 'cancelled', 'completed'];

function integer(value, name, min, max) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) throw new ApiError(400, `${name} must be an integer between ${min} and ${max}.`);
  return parsed;
}

async function get(batchId) {
  if (!mongoose.isValidObjectId(batchId)) throw new ApiError(400, 'Invalid batch ID.');
  const sequence = await AuctionSequence.findOne({ batch: batchId })
    .populate({
      path: 'currentAuction',
      populate: {
        path: 'lot',
        select: LIVE_LOT_FIELDS,
        populate: { path: 'currentLeaderTeam', select: 'name' }
      }
    })
    .populate('lotOrder', 'title description problemStatementId status winningTeam winningBid currentBid currentLeaderTeam')
    .populate('completedResults.lot', 'title problemStatementId')
    .populate('completedResults.winningTeam', 'name');
  const eligibleTeams = await Team.countDocuments({ batch: batchId, projectLot: null });
  // A single item auctioned from the Timed auctions panel (outside the sequence) is shown on
  // the same live screen, so students see every running auction in one place.
  const sequenceLive = ['active', 'paused'].includes(sequence?.currentAuction?.state);
  const standalone = sequenceLive ? null : await TimedAuction.findOne({ batch: batchId, sequence: null, state: { $in: ['active', 'paused', 'finalizing'] } })
    .sort({ startsAt: -1 })
    .populate({ path: 'lot', select: LIVE_LOT_FIELDS, populate: { path: 'currentLeaderTeam', select: 'name' } });
  const live = sequenceLive ? sequence.currentAuction : standalone;
  let currentBids = [];
  if (live?._id) {
    const bids = await Bid.find({ auction: live._id }).sort({ createdAt: -1 }).limit(10).populate('team', 'name');
    currentBids = bids.map(bid => ({ id: bid._id, team: bid.team?.name || 'Team', teamId: bid.team?._id || null, amount: bid.amount, createdAt: bid.createdAt }));
  }
  // serverTime lets every browser correct for a wrong phone/laptop clock, so all
  // students see the same countdown.
  const gate = await require('./phaseGate.service').problemAuctionStatus(batchId);
  return { sequence: sequence || null, standaloneAuction: standalone || null, resourcesUnlocked: gate.finished, resourcesManualUnlock: Boolean(gate.manual), resourcesLockedReason: gate.reason || null, eligibleTeams, currentBids, serverTime: Date.now() };
}

async function configure({ batchId, createdBy, lotOrder, ...input }) {
  const batch = await Batch.findById(batchId);
  if (!batch) throw new ApiError(404, 'Batch not found.');
  if (['completed', 'archived'].includes(batch.status)) throw new ApiError(400, 'This batch cannot run a problem-statement auction.');
  const lots = await AuctionLot.find({
    batch: batch._id,
    type: 'project',
    ...(Array.isArray(lotOrder) && lotOrder.length ? { _id: { $in: lotOrder } } : {})
  }).sort({ order: 1, createdAt: 1 });
  if (!lots.length) throw new ApiError(400, 'Add at least one problem statement before configuring the auction.');
  if (Array.isArray(lotOrder) && lotOrder.length !== lots.length) throw new ApiError(400, 'Problem statement order contains an invalid or duplicate lot.');
  const orderedIds = Array.isArray(lotOrder) && lotOrder.length ? lotOrder : lots.map(lot => lot._id);
  const existing = await AuctionSequence.findOne({ batch: batch._id });
  if (existing && !['draft', 'cancelled'].includes(existing.status)) throw new ApiError(409, 'This batch already has a running or completed auction sequence.');
  return AuctionSequence.findOneAndUpdate(
    { batch: batch._id },
    {
      $set: {
        status: 'draft',
        lotOrder: orderedIds,
        durationSeconds: integer(input.durationSeconds ?? 120, 'Auction duration', 5, 86400),
        transitionDelaySeconds: integer(input.transitionDelaySeconds ?? 5, 'Transition delay', 0, 86400),
        startingBid: integer(input.startingBid ?? 10, 'Starting bid', 0, 100000000),
        minimumIncrement: integer(input.minimumIncrement ?? 5, 'Minimum increment', 1, 100000000),
        repeatUnsold: Boolean(input.repeatUnsold),
        pauseOnException: input.pauseOnException !== false,
        pauseCurrentAuction: input.pauseCurrentAuction !== false,
        oneProjectPerTeam: input.oneProjectPerTeam !== false,
        createdBy
      },
      $setOnInsert: { batch: batch._id, completedResults: [], currentIndex: -1 }
    },
    { upsert: true, new: true, runValidators: true }
  );
}

async function createNextAuction(sequence) {
  const nextIndex = sequence.currentIndex + 1;
  if (nextIndex >= sequence.lotOrder.length) {
    await AuctionSequence.updateOne({ _id: sequence._id, status: 'active', currentAuction: null }, { $set: { status: 'completed', completedAt: new Date(), nextStartAt: null } });
    return null;
  }
  const lot = await AuctionLot.findOne({ _id: sequence.lotOrder[nextIndex], batch: sequence.batch, type: 'project', status: 'open' });
  if (!lot) throw new ApiError(409, `Problem statement ${nextIndex + 1} is no longer eligible.`);
  const teams = await Team.find({ batch: sequence.batch, ...(sequence.oneProjectPerTeam ? { projectLot: null } : {}) }).select('_id');
  if (!teams.length) {
    const now = new Date();
    const unsold = await TimedAuction.findOneAndUpdate(
      { sequence: sequence._id, sequenceNumber: nextIndex + 1 },
      { $setOnInsert: { batch: sequence.batch, lot: lot._id, sequence: sequence._id, sequenceNumber: nextIndex + 1, name: lot.title, category: 'project', state: 'unsold', durationSeconds: sequence.durationSeconds, minimumIncrement: sequence.minimumIncrement, startingBid: sequence.startingBid, createdBy: sequence.createdBy, closedAt: now, finalizedAt: now } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    await AuctionSequence.updateOne(
      { _id: sequence._id, status: 'active', currentAuction: null },
      { $set: { currentIndex: nextIndex }, $push: { completedResults: { sequenceNumber: nextIndex + 1, lot: lot._id, auction: unsold._id, status: 'unsold', winningBid: 0, finalizedAt: now } } }
    );
    await AuctionLot.updateOne({ _id: lot._id, status: 'open' }, { $set: { status: 'closed' } });
    return 'continue';
  }
  const now = new Date();
  const auction = await TimedAuction.findOneAndUpdate(
    { sequence: sequence._id, sequenceNumber: nextIndex + 1 },
    {
      $setOnInsert: {
        batch: sequence.batch,
        lot: lot._id,
        sequence: sequence._id,
        sequenceNumber: nextIndex + 1,
        name: lot.title,
        category: 'project',
        state: 'active',
        durationSeconds: sequence.durationSeconds,
        minimumIncrement: sequence.minimumIncrement,
        startingBid: sequence.startingBid,
        eligibleTeams: teams.map(team => team._id),
        transitionDelaySeconds: sequence.transitionDelaySeconds,
        canPause: sequence.pauseCurrentAuction,
        startsAt: now,
        deadline: new Date(now.getTime() + sequence.durationSeconds * 1000),
        createdBy: sequence.createdBy
      }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  await AuctionSequence.updateOne({ _id: sequence._id, status: 'active', currentAuction: null }, { $set: { currentIndex: nextIndex, currentAuction: auction._id, nextStartAt: null } });
  return auction;
}

async function start(batchId) {
  const batch = await Batch.findById(batchId);
  if (!batch || batch.status !== 'active') throw new ApiError(400, 'The batch must be active before starting the auction.');
  const sequence = await AuctionSequence.findOneAndUpdate({ batch: batchId, status: 'draft', currentAuction: null }, { $set: { status: 'active', startedAt: new Date(), currentIndex: -1, completedResults: [], nextStartAt: null } }, { new: true });
  if (!sequence) throw new ApiError(409, 'The problem-statement auction has already started or is not configured.');
  return advance(sequence._id);
}

async function advance(id, now = new Date()) {
  const sequence = await AuctionSequence.findOne({ _id: id, status: 'active', currentAuction: null, $or: [{ nextStartAt: null }, { nextStartAt: { $lte: now } }] });
  if (!sequence) return get((await AuctionSequence.findById(id)).batch);
  const result = await createNextAuction(sequence);
  if (result === 'continue') return advance(id, now);
  return get(sequence.batch);
}

async function afterFinalization(auctionId, result) {
  const auction = await TimedAuction.findById(auctionId).select('sequence sequenceNumber lot batch winningTeam winningBid state');
  if (!auction?.sequence || !['sold', 'unsold'].includes(result?.state)) return;
  const sequence = await AuctionSequence.findOneAndUpdate(
    { _id: auction.sequence, status: 'active', currentAuction: auction._id },
    {
    $set: { currentAuction: null, nextStartAt: new Date(Date.now() + (auction.transitionDelaySeconds || 0) * 1000) },
    $push: {
      completedResults: {
        sequenceNumber: auction.sequenceNumber,
        lot: auction.lot,
        auction: auction._id,
        status: result.state,
        winningTeam: auction.winningTeam || null,
        winningBid: auction.winningBid || 0,
        finalizedAt: new Date()
      }
    }
    },
    { new: true }
  );
  if (sequence) {
    const shouldRequeue = result.state === 'unsold' && sequence.repeatUnsold && !sequence.requeuedLots.some(lotId => lotId.toString() === auction.lot.toString());
    if (shouldRequeue) await AuctionSequence.updateOne({ _id: sequence._id, status: 'active' }, { $push: { lotOrder: auction.lot }, $addToSet: { requeuedLots: auction.lot } });
    await advance(sequence._id);
  }
}

async function pause(batchId) {
  const sequence = await AuctionSequence.findOneAndUpdate({ batch: batchId, status: 'active' }, { $set: { status: 'paused', pausedAt: new Date() } }, { new: true });
  if (!sequence) throw new ApiError(400, 'Only an active auction sequence can be paused.');
  if (sequence.pauseCurrentAuction && sequence.currentAuction) {
    const auction = await TimedAuction.findOne({ _id: sequence.currentAuction, state: 'active', canPause: true });
    if (auction) {
      auction.state = 'paused';
      auction.pausedAt = new Date();
      auction.remainingMilliseconds = Math.max(0, auction.deadline.getTime() - Date.now());
      await auction.save();
    }
  }
  return sequence;
}

async function resume(batchId) {
  const sequence = await AuctionSequence.findOneAndUpdate({ batch: batchId, status: 'paused' }, { $set: { status: 'active', pausedAt: null } }, { new: true });
  if (!sequence) throw new ApiError(400, 'Only a paused auction sequence can be resumed.');
  if (sequence.currentAuction) {
    const auction = await TimedAuction.findOne({ _id: sequence.currentAuction, state: 'paused' });
    if (auction) {
      auction.state = 'active';
      auction.deadline = new Date(Date.now() + (auction.remainingMilliseconds || auction.durationSeconds * 1000));
      auction.pausedAt = undefined;
      auction.remainingMilliseconds = undefined;
      await auction.save();
    }
    const finalized = await TimedAuction.findOne({ _id: sequence.currentAuction, state: { $in: ['sold', 'unsold'] } }).select('state');
    if (finalized) await afterFinalization(sequence.currentAuction, { state: finalized.state });
  }
  return advance(sequence._id);
}

async function cancel(batchId) {
  const sequence = await AuctionSequence.findOneAndUpdate({ batch: batchId, status: { $in: ['active', 'paused'] } }, { $set: { status: 'cancelled', cancelledAt: new Date() } }, { new: true });
  if (!sequence) throw new ApiError(400, 'Only an active or paused auction sequence can be cancelled.');
  if (sequence.currentAuction) await TimedAuction.updateOne({ _id: sequence.currentAuction, state: { $in: ['active', 'paused'] } }, { $set: { state: 'cancelled', closedAt: new Date() } });
  return sequence;
}

// Returns how many sequences changed state, so the caller can push a live update.
async function recover() {
  const sequences = await AuctionSequence.find({ status: 'active' }).select('_id currentAuction currentIndex status');
  let changed = 0;
  for (const sequence of sequences) {
    if (sequence.currentAuction) {
      const auction = await TimedAuction.findById(sequence.currentAuction).select('state');
      if (auction && ['sold', 'unsold'].includes(auction.state)) {
        await afterFinalization(sequence.currentAuction, { state: auction.state });
        changed += 1;
      }
    } else {
      await advance(sequence._id);
      const after = await AuctionSequence.findById(sequence._id).select('currentAuction currentIndex status');
      if (after && (String(after.currentAuction || '') !== '' || after.currentIndex !== sequence.currentIndex || after.status !== sequence.status)) changed += 1;
    }
  }
  return changed;
}

module.exports = { get, configure, start, advance, afterFinalization, pause, resume, cancel, recover, sequenceStates };
