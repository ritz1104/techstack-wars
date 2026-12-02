'use strict';

const mongoose = require('mongoose');
const { TimedAuction, AuctionLot, Bid, Team, Resource, ResourceAllocation } = require('../models');
const batchService = require('./batch.service');
const ApiError = require('../utils/ApiError');

const activeStates = ['scheduled', 'active', 'paused'];

function assertNumber(value, name, { min = 0, max } = {}) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || (max !== undefined && number > max)) {
    throw new ApiError(400, `${name} must be an integer between ${min} and ${max === undefined ? 'the allowed maximum' : max}.`);
  }
  return number;
}

async function getAuction(id) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid auction ID.');
  const auction = await TimedAuction.findById(id).populate('lot').populate('winningTeam', 'name');
  if (!auction) throw new ApiError(404, 'Timed auction not found.');
  return auction;
}
async function list(batchId) {
  return TimedAuction.find({ batch: batchId }).populate('lot', 'title type currentBid currentLeaderTeam').populate('winningTeam', 'name').sort({ createdAt: -1 });
}

async function configure({ batchId, lotId, createdBy, ...input }) {
  const batch = await batchService.getById(batchId);
  if (['completed', 'archived'].includes(batch.status)) throw new ApiError(400, 'This batch cannot accept new auctions.');
  const lot = await AuctionLot.findOne({ _id: lotId, batch: batch._id });
  if (!lot || lot.status !== 'open') throw new ApiError(400, 'The selected lot is unavailable.');
  if (lot.type !== 'project') throw new ApiError(400, 'Tech & resources are not auctioned; teams buy them at their listed price.');
  const existing = await TimedAuction.findOne({ lot: lot._id, state: { $in: activeStates } });
  if (existing) throw new ApiError(409, 'This lot already has a scheduled or active auction.');
  const category = input.category || lot.type;
  if (category !== lot.type) throw new ApiError(400, 'Auction category must match the selected lot.');
  return TimedAuction.create({
    batch: batch._id,
    lot: lot._id,
    createdBy,
    name: String(input.name || lot.title).trim(),
    category,
    durationSeconds: assertNumber(input.durationSeconds || 300, 'Duration', { min: 5, max: 86400 }),
    minimumIncrement: assertNumber(input.minimumIncrement || 5, 'Minimum increment', { min: 1, max: 100000 }),
    startingBid: assertNumber(input.startingBid ?? lot.openingBid, 'Starting bid', { min: 0, max: 100000000 }),
    eligibleTeams: Array.isArray(input.eligibleTeams) ? input.eligibleTeams : [],
    transitionDelaySeconds: assertNumber(input.transitionDelaySeconds || 0, 'Transition delay', { min: 0, max: 86400 }),
    autoStartNext: Boolean(input.autoStartNext),
    canPause: input.canPause !== false
  });
}

async function start(id) {
  const auction = await TimedAuction.findOne({ _id: id, state: 'scheduled' });
  if (!auction) throw new ApiError(400, 'Only scheduled auctions can be started.');
  const batch = await batchService.getById(auction.batch);
  if (!['active'].includes(batch.status)) throw new ApiError(400, 'The batch must be active before an auction can start.');
  const lot = await AuctionLot.findOne({ _id: auction.lot, batch: auction.batch, status: 'open' });
  if (!lot) throw new ApiError(400, 'The auction lot is no longer eligible.');
  if (lot.type !== 'project') throw new ApiError(400, 'Tech & resources are not auctioned; teams buy them at their listed price.');
  const now = new Date();
  const updated = await TimedAuction.findOneAndUpdate(
    { _id: auction._id, state: 'scheduled' },
    { $set: { state: 'active', startsAt: now, deadline: new Date(now.getTime() + auction.durationSeconds * 1000) } },
    { new: true }
  );
  if (!updated) throw new ApiError(409, 'The auction changed while it was starting.');
  return getAuction(updated._id);
}

async function pause(id) {
  const auction = await TimedAuction.findOne({ _id: id, state: 'active', canPause: true });
  if (!auction) throw new ApiError(400, 'Only pausable active auctions can be paused.');
  const remainingMilliseconds = Math.max(0, auction.deadline.getTime() - Date.now());
  auction.state = 'paused';
  auction.pausedAt = new Date();
  auction.remainingMilliseconds = remainingMilliseconds;
  await auction.save();
  return getAuction(auction._id);
}

async function resume(id) {
  const auction = await TimedAuction.findOne({ _id: id, state: 'paused' });
  if (!auction) throw new ApiError(400, 'Only paused auctions can be resumed.');
  auction.state = 'active';
  auction.deadline = new Date(Date.now() + (auction.remainingMilliseconds || auction.durationSeconds * 1000));
  auction.startsAt = auction.startsAt || new Date();
  auction.pausedAt = undefined;
  auction.remainingMilliseconds = undefined;
  await auction.save();
  return getAuction(auction._id);
}

async function cancel(id) {
  const auction = await TimedAuction.findOneAndUpdate({ _id: id, state: { $in: ['scheduled', 'paused'] } }, { $set: { state: 'cancelled', closedAt: new Date() } }, { new: true });
  if (!auction) throw new ApiError(400, 'Only scheduled or paused auctions can be cancelled.');
  return getAuction(auction._id);
}

async function finalize(id, now = new Date()) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      const auction = await TimedAuction.findOneAndUpdate(
        { _id: id, $or: [{ state: 'active', deadline: { $lte: now } }, { state: 'finalizing' }] },
        { $set: { state: 'finalizing' } },
        { new: true, session }
      );
      if (!auction) return;
      const lot = await AuctionLot.findOne({ _id: auction.lot, batch: auction.batch }).session(session);
      if (!lot) throw new ApiError(404, 'Auction lot not found during finalization.');
      if (lot.status === 'closed' && lot.winningTeam && auction.winningTeam) {
        await TimedAuction.updateOne({ _id: auction._id, state: 'finalizing' }, { $set: { state: 'sold', closedAt: lot.updatedAt || now, finalizedAt: now } }, { session });
        result = { state: 'sold', auctionId: auction._id, winningTeam: auction.winningTeam, winningBid: auction.winningBid };
        return;
      }
      const bids = await Bid.find({ lot: lot._id, batch: auction.batch, ...(auction.sequence ? { auction: auction._id } : {}) }).sort({ amount: -1, createdAt: 1 }).session(session);
      let winningBid = null;
      let winningTeam = null;
      for (const candidate of bids) {
        const candidateTeam = await Team.findOne({ _id: candidate.team, batch: auction.batch }).session(session);
        if (!candidateTeam) continue;
        if (auction.eligibleTeams.length && !auction.eligibleTeams.some(id => id.toString() === candidateTeam._id.toString())) continue;
        if (lot.type === 'project' && candidateTeam.projectLot) continue;
        const activeLots = await AuctionLot.find({ batch: auction.batch, status: 'open', currentLeaderTeam: candidateTeam._id, _id: { $ne: lot._id } }).select('currentBid type minimumBuy').session(session);
        const reserved = activeLots.reduce((sum, item) => sum + item.currentBid + (item.type === 'project' ? item.minimumBuy : 0), 0) + candidateTeam.projectReserve;
        const required = candidate.amount + (lot.type === 'project' ? lot.minimumBuy : 0);
        if (candidateTeam.startingCredits - candidateTeam.spent - reserved < required) continue;
        winningBid = candidate;
        winningTeam = candidateTeam;
        break;
      }
      if (!winningBid) {
        await TimedAuction.updateOne({ _id: auction._id, state: 'finalizing' }, { $set: { state: 'unsold', closedAt: now, finalizedAt: now } }, { session });
        await AuctionLot.updateOne({ _id: lot._id, status: 'open' }, { $set: { status: 'closed' } }, { session });
        result = { state: 'unsold', auctionId: auction._id };
        return;
      }
      const team = winningTeam;
      if (lot.type === 'project') {
        team.projectLot = lot._id;
        team.projectReserve = lot.minimumBuy;
      }
      team.spent += winningBid.amount;
      await team.save({ session });
      await AuctionLot.updateOne({ _id: lot._id, status: 'open' }, { $set: { status: 'closed', winningTeam: team._id, winningBid: winningBid.amount, currentLeaderTeam: team._id, currentBid: winningBid.amount } }, { session });
      if (lot.resource) {
        const resource = await Resource.findOneAndUpdate({ _id: lot.resource, batch: auction.batch, availabilityStatus: 'available', $expr: { $lt: ['$allocatedQuantity', '$quantityAvailable'] } }, { $inc: { allocatedQuantity: 1 } }, { new: true, session });
        if (!resource) throw new ApiError(409, 'Resource inventory is exhausted.');
        await ResourceAllocation.create([{ resource: resource._id, batch: auction.batch, team: team._id, auction: auction._id, finalizedBid: winningBid.amount, quantity: 1, usageLimits: resource.usageLimits }], { session });
        if (resource.allocatedQuantity >= resource.quantityAvailable) await Resource.updateOne({ _id: resource._id }, { $set: { availabilityStatus: 'exhausted' } }, { session });
      }
      await TimedAuction.updateOne({ _id: auction._id, state: 'finalizing' }, { $set: { state: 'sold', winningTeam: team._id, winningBid: winningBid.amount, closedAt: now, finalizedAt: now } }, { session });
      result = { state: 'sold', auctionId: auction._id, winningTeam: team._id, winningBid: winningBid.amount };
    });
    if (result) {
      const sequenceService = require('./auctionSequence.service');
      await sequenceService.afterFinalization(id, result);
    }
    return result || getAuction(id);
  } finally {
    await session.endSession();
  }
}

async function finalizeExpired() {
  const expired = await TimedAuction.find({ $or: [{ state: 'active', deadline: { $lte: new Date() } }, { state: 'finalizing' }] }).select('_id').limit(100);
  const results = [];
  for (const auction of expired) results.push(await finalize(auction._id));
  return results;
}

module.exports = { configure, getAuction, list, start, pause, resume, cancel, finalize, finalizeExpired };
