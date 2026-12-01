'use strict';

const { AuctionLot, Team, Bid, User } = require('../models');
const ApiError = require('../utils/ApiError');
const { presentLot } = require('./auction.service');
const batchService = require('./batch.service');

async function closeLot(id) {
  const lot = await AuctionLot.findById(id);
  if (!lot) throw new ApiError(404, 'Auction item not found.');
  if (lot.status === 'closed') throw new ApiError(400, 'This lot is already closed.');
  lot.status = 'closed';
  if (lot.currentLeaderTeam) {
    const team = await Team.findById(lot.currentLeaderTeam);
    if (team) {
      if (lot.type === 'project') {
        if (team.projectLot && team.projectLot.toString() !== lot._id.toString()) throw new ApiError(400, 'This team already owns a different project.');
        team.projectLot = lot._id; team.projectReserve = lot.minimumBuy;
      }
      team.spent += lot.currentBid;
      await team.save();
    }
    lot.winningTeam = lot.currentLeaderTeam; lot.winningBid = lot.currentBid;
  }
  await lot.save();
  return presentLot(await AuctionLot.findById(lot._id).populate('winningTeam', 'name'));
}

async function reopenLot(id) {
  const lot = await AuctionLot.findById(id);
  if (!lot) throw new ApiError(404, 'Auction item not found.');
  if (lot.status !== 'closed') throw new ApiError(400, 'Lot is already open.');
  if (lot.winningTeam) {
    const team = await Team.findById(lot.winningTeam);
    if (team) {
      team.spent = Math.max(0, team.spent - lot.winningBid);
      if (lot.type === 'project' && team.projectLot?.toString() === lot._id.toString()) {
        team.projectLot = null; team.projectReserve = 0;
        // Refund the tech pack bought for this problem statement and remove it.
        const { TechPack } = require('../models');
        const pack = await TechPack.findOneAndDelete({ team: team._id, lot: lot._id });
        if (pack) team.spent = Math.max(0, team.spent - pack.totalSpent);
      }
      await team.save();
    }
  }
  lot.status = 'open'; lot.winningTeam = null; lot.winningBid = 0;
  await lot.save();
  return presentLot(lot);
}

async function summary() {
  const [teams, users, openLots, closedLots, bids] = await Promise.all([Team.countDocuments(), User.countDocuments({ role: { $ne: 'admin' } }), AuctionLot.countDocuments({ status: 'open' }), AuctionLot.countDocuments({ status: 'closed' }), Bid.countDocuments()]);
  return { teams, users, openLots, closedLots, bids };
}

async function resetAuction(batchId = null) {
  if (batchId) return batchService.reset(batchId);
  return batchService.reset((await batchService.getDefaultBatch())._id);
}

module.exports = { closeLot, reopenLot, resetAuction, summary };
