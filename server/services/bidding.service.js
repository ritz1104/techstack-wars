'use strict';

const mongoose = require('mongoose');
const { AuctionLot, Bid, Team, TimedAuction } = require('../models');
const ApiError = require('../utils/ApiError');
const { getTeamBalance } = require('./team.service');
const { presentLot } = require('./auction.service');
const { assertProblemAuctionFinished } = require('./phaseGate.service');

async function placeBid({ userId, teamId, lotId, amount }) {
  if (!Number.isInteger(amount) || amount <= 0 || amount % 5 !== 0) throw new ApiError(400, 'Bid must be a positive multiple of 5 TechCoins.');
  const session = await mongoose.startSession();
  let placedLot;
  try {
    await session.withTransaction(async () => {
      await Team.updateOne({ _id: teamId }, { $inc: { bidRevision: 1 } }, { session });
      const lot = await AuctionLot.findOne({ _id: lotId, batch: (await Team.findById(teamId).session(session))?.batch }).session(session);
      if (!lot) throw new ApiError(404, 'Auction item not found.');
      if (lot.status !== 'open') throw new ApiError(400, 'This auction lot is closed.');
      if (lot.type !== 'project') await assertProblemAuctionFinished(lot.batch);
      const timedAuction = await TimedAuction.findOne({ lot: lot._id, state: { $in: ['scheduled', 'active', 'paused'] } }).session(session);
      // Bids are only accepted while an auction for this item is running: no bidding on a lot
      // just because it is "open" before the instructor starts its live auction.
      if (!timedAuction) throw new ApiError(400, 'Bidding has not started for this item. Wait for your instructor to start its live auction.');
      if (timedAuction) {
        if (timedAuction.state !== 'active') throw new ApiError(400, 'This timed auction is not accepting bids.');
        if (!timedAuction.deadline || timedAuction.deadline <= new Date()) throw new ApiError(400, 'The auction deadline has passed.');
        if (amount < lot.currentBid + timedAuction.minimumIncrement && lot.currentBid > 0) throw new ApiError(400, `The next valid bid is ${lot.currentBid + timedAuction.minimumIncrement} TC.`);
        if (amount < timedAuction.startingBid && lot.currentBid === 0) throw new ApiError(400, `The opening bid is ${timedAuction.startingBid} TC.`);
        if (timedAuction.eligibleTeams.length && !timedAuction.eligibleTeams.some(id => id.toString() === teamId.toString())) throw new ApiError(403, 'Your team is not eligible for this auction.');
      }
      const team = await Team.findById(teamId).session(session).populate('batch');
      if (!team) throw new ApiError(400, 'Your account is not linked to a team.');
      if (!team.batch || ['completed', 'archived'].includes(team.batch.status)) throw new ApiError(400, 'This batch is not accepting bids.');
      const minimumIncrement = timedAuction?.minimumIncrement || 5;
      const openingBid = timedAuction?.startingBid ?? lot.openingBid;
      if (lot.currentLeaderTeam?.toString() === team._id.toString() && amount <= lot.currentBid) throw new ApiError(400, 'Your new bid must exceed your current bid.');
      if (amount < (lot.currentBid ? lot.currentBid + minimumIncrement : openingBid)) throw new ApiError(400, `The next valid bid is ${lot.currentBid ? lot.currentBid + minimumIncrement : openingBid} TC.`);
      if (lot.type === 'project') {
        if (team.projectLot && team.projectLot.toString() !== lot._id.toString()) throw new ApiError(400, 'Your team already owns a project idea.');
        const other = await AuctionLot.findOne({ _id: { $ne: lot._id }, type: 'project', status: 'open', currentLeaderTeam: team._id }).session(session);
        if (other) throw new ApiError(400, `Your team is already leading ${other.title}. Drop that lead before bidding on another idea.`);
      }
      const existing = lot.currentLeaderTeam?.toString() === team._id.toString() ? lot.currentBid : 0;
      const balance = await getTeamBalance(team._id, lot._id, session);
      const available = balance.available + existing + (lot.type === 'project' && lot.currentLeaderTeam?.toString() === team._id.toString() ? lot.minimumBuy : 0);
      const reserve = lot.type === 'project' ? lot.minimumBuy : 0;
      if (amount + reserve > available) throw new ApiError(400, lot.type === 'project' ? `Your bid must leave at least ${lot.minimumBuy} TC available for the required tech stack. You have ${available} TC available for this lot.` : `Not enough available credits. You have ${available} TC available for this lot.`);
      const updated = await AuctionLot.updateOne({ _id: lot._id, status: 'open', currentBid: lot.currentBid, currentLeaderTeam: lot.currentLeaderTeam }, { $set: { currentBid: amount, currentLeaderTeam: team._id, currentLeaderUser: userId } }, { session });
      if (updated.modifiedCount !== 1) throw new ApiError(409, 'The lot changed while you were bidding. Please try again.');
      await Bid.create([{ batch: team.batch._id, lot: lot._id, auction: timedAuction?._id || null, team: team._id, user: userId, amount }], { session });
      placedLot = lot._id;
    });
  } finally {
    await session.endSession();
  }
  return { lot: presentLot(await AuctionLot.findById(placedLot).populate('currentLeaderTeam', 'name')), available: (await getTeamBalance(teamId)).available };
}

// Tech & resources "Buy now": the first team lead to buy an unsold item takes it at its listed
// price (the opening bid), exactly as if it had won the item's auction.
async function buyNow({ userId, teamId, lotId }) {
  const { Resource, ResourceAllocation } = require('../models');
  const session = await mongoose.startSession();
  let bought;
  try {
    await session.withTransaction(async () => {
      const team = await Team.findById(teamId).session(session).populate('batch');
      if (!team) throw new ApiError(400, 'Your account is not linked to a team.');
      if (!team.batch || ['completed', 'archived'].includes(team.batch.status)) throw new ApiError(400, 'This batch is not accepting purchases.');
      const lot = await AuctionLot.findOne({ _id: lotId, batch: team.batch._id }).session(session);
      if (!lot) throw new ApiError(404, 'Item not found.');
      if (lot.type === 'project') throw new ApiError(400, 'Problem statements are won in the live auction, not bought.');
      if (lot.status !== 'open' || lot.winningTeam) throw new ApiError(409, 'Someone already got this item.');
      await assertProblemAuctionFinished(team.batch._id);
      const running = await TimedAuction.findOne({ lot: lot._id, state: { $in: ['active', 'paused', 'finalizing'] } }).session(session);
      if (running) throw new ApiError(400, 'This item is being auctioned right now. Bid in the live auction instead.');
      const price = lot.openingBid;
      const { available } = await getTeamBalance(team._id, null, session);
      if (price > available) throw new ApiError(400, `${lot.title} costs ${price} TC. You have ${available} TC free after your required pack reserve.`);
      const taken = await AuctionLot.updateOne({ _id: lot._id, status: 'open', winningTeam: null }, { $set: { status: 'closed', winningTeam: team._id, winningBid: price, currentLeaderTeam: team._id, currentLeaderUser: userId, currentBid: price } }, { session });
      if (!taken.modifiedCount) throw new ApiError(409, 'Someone bought this item a moment ago.');
      team.spent += price;
      await team.save({ session });
      if (lot.resource) {
        const resource = await Resource.findOneAndUpdate({ _id: lot.resource, batch: team.batch._id, availabilityStatus: 'available', $expr: { $lt: ['$allocatedQuantity', '$quantityAvailable'] } }, { $inc: { allocatedQuantity: 1 } }, { new: true, session });
        if (!resource) throw new ApiError(409, 'This resource is out of stock.');
        await ResourceAllocation.create([{ resource: resource._id, batch: team.batch._id, team: team._id, finalizedBid: price, quantity: 1, usageLimits: resource.usageLimits }], { session });
        if (resource.allocatedQuantity >= resource.quantityAvailable) await Resource.updateOne({ _id: resource._id }, { $set: { availabilityStatus: 'exhausted' } }, { session });
      }
      await TimedAuction.updateMany({ lot: lot._id, state: 'scheduled' }, { $set: { state: 'cancelled', closedAt: new Date() } }, { session });
      bought = { title: lot.title, price };
    });
  } finally {
    await session.endSession();
  }
  return { ...bought, available: (await getTeamBalance(teamId)).available };
}

module.exports = { placeBid, buyNow };
