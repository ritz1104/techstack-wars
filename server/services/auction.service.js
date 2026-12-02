'use strict';

const { AuctionLot, TimedAuction } = require('../models');
const { projectLots, techLots } = require('../constants/catalog');
const auctionStatus = require('../constants/auctionStatus');

function presentLot(lot) {
  const value = lot.toObject ? lot.toObject() : lot;
  return {
    ...value,
    currentLeaderTeam: value.currentLeaderTeam ? { id: value.currentLeaderTeam._id || value.currentLeaderTeam, name: value.currentLeaderTeam.name } : null,
    winningTeam: value.winningTeam ? { id: value.winningTeam._id || value.winningTeam, name: value.winningTeam.name } : null
  };
}

async function listLots(batchId = null) {
  if (!batchId) batchId = (await require('./batch.service').getDefaultBatch())._id;
  const query = batchId ? { batch: batchId } : {};
  const [lots, running] = await Promise.all([
    AuctionLot.find(query).populate('currentLeaderTeam', 'name').populate('winningTeam', 'name').sort({ type: 1, order: 1, createdAt: 1 }),
    TimedAuction.find({ ...query, state: { $in: ['scheduled', 'active', 'paused', 'finalizing'] } }).select('lot state deadline').lean()
  ]);
  // "open" only means not sold yet; auctionState says whether bidding is actually running.
  // Resource and tech items stay "locked" until the problem-statement auction is over.
  const { finished } = await require('./phaseGate.service').problemAuctionStatus(batchId);
  const byLot = new Map(running.map(auction => [String(auction.lot), auction]));
  return lots.map(lot => {
    const auction = byLot.get(String(lot._id));
    const auctionState = lot.status !== 'open' ? 'closed' : auction?.state === 'active' ? 'live' : auction?.state === 'paused' ? 'paused' : auction?.state === 'finalizing' ? 'closing' : lot.type !== 'project' && !finished ? 'locked' : 'waiting';
    return { ...presentLot(lot), auctionState, auctionDeadline: auction?.state === 'active' ? auction.deadline : null };
  });
}

async function seedLots(batchId = null) {
  const batch = batchId || (await require('./batch.service').getDefaultBatch())._id;
  for (const item of projectLots) {
    const { _id, ...data } = item;
    await AuctionLot.updateOne({ batch, slug: data.slug }, { $setOnInsert: { ...data, batch, problemStatementId: data.problemStatementId || data.slug } }, { upsert: true });
  }
  for (let i = 0; i < techLots.length; i += 1) {
    const [slug, title, type, category, description, openingBid] = techLots[i];
    await AuctionLot.updateOne({ batch, slug }, { $setOnInsert: { batch, slug, title, type, category, description, openingBid, order: 20 + i, status: auctionStatus.OPEN } }, { upsert: true });
  }
}

module.exports = { listLots, presentLot, seedLots };
