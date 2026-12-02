'use strict';

const { AuctionLot, Team, Bid, User, TimedAuction } = require('../models');
const ApiError = require('../utils/ApiError');
const { presentLot } = require('./auction.service');
const batchService = require('./batch.service');

async function closeLot(id) {
  const lot = await AuctionLot.findById(id);
  if (!lot) throw new ApiError(404, 'Auction item not found.');
  if (lot.status === 'closed') throw new ApiError(400, 'This lot is already closed.');
  // A running auction owns this lot: closing it by hand would later be finalized again and
  // charge the winner twice. Sequence auctions are controlled from the live auction panel.
  const running = await TimedAuction.findOne({ lot: lot._id, state: { $in: ['scheduled', 'active', 'paused', 'finalizing'] } });
  if (running?.sequence && running.state !== 'scheduled') throw new ApiError(400, 'This problem statement is in the running live auction. Use the live auction controls (pause or cancel) instead.');
  if (running) await TimedAuction.updateOne({ _id: running._id }, { $set: { state: 'cancelled', closedAt: new Date() } });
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
        // Refund the packs bought for this problem statement and return them to stock.
        const refunded = await require('./packStore.service').refundTeam(team._id);
        team.spent = Math.max(0, team.spent - refunded);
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
