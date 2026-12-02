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

// Give a problem statement nobody won (or that went unsold) to a team that has none,
// at a price the admin chooses (default: its opening bid; 0 is allowed).
async function assignLot({ batchId, lotId, teamId, price }) {
  const lot = await AuctionLot.findOne({ _id: lotId, batch: batchId });
  if (!lot) throw new ApiError(404, 'Problem statement not found in this batch.');
  if (lot.type !== 'project') throw new ApiError(400, 'Only problem statements can be assigned to a team.');
  if (lot.winningTeam) throw new ApiError(400, 'This problem statement already belongs to a team. Reopen it first.');
  const running = await TimedAuction.findOne({ lot: lot._id, state: { $in: ['active', 'paused', 'finalizing'] } });
  if (running) throw new ApiError(400, 'This problem statement is being auctioned right now. Wait for it to finish.');
  const team = await Team.findOne({ _id: teamId, batch: batchId });
  if (!team) throw new ApiError(404, 'Team not found in this batch.');
  if (team.projectLot) throw new ApiError(400, `${team.name} already has a problem statement.`);
  const amount = price === undefined || price === null || price === '' ? lot.openingBid : Number(price);
  if (!Number.isInteger(amount) || amount < 0) throw new ApiError(400, 'Price must be a whole number of TechCoins (0 or more).');
  const { available } = await require('./team.service').getTeamBalance(team._id);
  if (amount + lot.minimumBuy > available) throw new ApiError(400, `${team.name} has ${available} TC available. ${amount} TC plus the ${lot.minimumBuy} TC stack reserve is too much; lower the price (0 is allowed).`);
  const claimed = await Team.updateOne({ _id: team._id, projectLot: null }, { $set: { projectLot: lot._id, projectReserve: lot.minimumBuy }, $inc: { spent: amount } });
  if (!claimed.modifiedCount) throw new ApiError(409, `${team.name} just got another problem statement.`);
  const taken = await AuctionLot.updateOne({ _id: lot._id, winningTeam: null }, { $set: { status: 'closed', winningTeam: team._id, winningBid: amount, currentLeaderTeam: team._id, currentBid: amount } });
  if (!taken.modifiedCount) {
    await Team.updateOne({ _id: team._id, projectLot: lot._id }, { $set: { projectLot: null, projectReserve: 0 }, $inc: { spent: -amount } });
    throw new ApiError(409, 'This problem statement was just taken by another team.');
  }
  await TimedAuction.updateMany({ lot: lot._id, state: 'scheduled' }, { $set: { state: 'cancelled', closedAt: new Date() } });
  return { team: team.name, lot: lot.title, price: amount };
}

async function summary() {
  const [teams, users, openLots, closedLots, bids] = await Promise.all([Team.countDocuments(), User.countDocuments({ role: { $ne: 'admin' } }), AuctionLot.countDocuments({ status: 'open' }), AuctionLot.countDocuments({ status: 'closed' }), Bid.countDocuments()]);
  return { teams, users, openLots, closedLots, bids };
}

async function resetAuction(batchId = null) {
  if (batchId) return batchService.reset(batchId);
  return batchService.reset((await batchService.getDefaultBatch())._id);
}

module.exports = { closeLot, reopenLot, assignLot, resetAuction, summary };
