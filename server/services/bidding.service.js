'use strict';

const mongoose = require('mongoose');
const { AuctionLot, Bid, Team } = require('../models');
const ApiError = require('../utils/ApiError');
const { getTeamBalance } = require('./team.service');
const { presentLot } = require('./auction.service');

async function placeBid({ userId, teamId, lotId, amount }) {
  if (!Number.isInteger(amount) || amount <= 0 || amount % 5 !== 0) throw new ApiError(400, 'Bid must be a positive multiple of 5 TechCoins.');
  const session = await mongoose.startSession();
  let placedLot;
  try {
    await session.withTransaction(async () => {
      await Team.updateOne({ _id: teamId }, { $inc: { bidRevision: 1 } }, { session });
      const lot = await AuctionLot.findById(lotId).session(session);
      if (!lot) throw new ApiError(404, 'Auction item not found.');
      if (lot.status !== 'open') throw new ApiError(400, 'This auction lot is closed.');
      const team = await Team.findById(teamId).session(session);
      if (!team) throw new ApiError(400, 'Your account is not linked to a team.');
      if (lot.currentLeaderTeam?.toString() === team._id.toString() && amount <= lot.currentBid) throw new ApiError(400, 'Your new bid must exceed your current bid.');
      if (amount < (lot.currentBid ? lot.currentBid + 5 : lot.openingBid)) throw new ApiError(400, `The next valid bid is ${lot.currentBid ? lot.currentBid + 5 : lot.openingBid} TC.`);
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
      await Bid.create([{ lot: lot._id, team: team._id, user: userId, amount }], { session });
      placedLot = lot._id;
    });
  } finally {
    await session.endSession();
  }
  return { lot: presentLot(await AuctionLot.findById(placedLot).populate('currentLeaderTeam', 'name')), available: (await getTeamBalance(teamId)).available };
}

module.exports = { placeBid };
