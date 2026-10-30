'use strict';

const { AuctionLot } = require('../models');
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

async function listLots() {
  const lots = await AuctionLot.find().populate('currentLeaderTeam', 'name').populate('winningTeam', 'name').sort({ type: 1, order: 1, createdAt: 1 });
  return lots.map(presentLot);
}

async function seedLots() {
  for (const item of projectLots) {
    const { _id, ...data } = item;
    await AuctionLot.updateOne({ slug: data.slug }, { $setOnInsert: data }, { upsert: true });
  }
  for (let i = 0; i < techLots.length; i += 1) {
    const [slug, title, type, category, description, openingBid] = techLots[i];
    await AuctionLot.updateOne({ slug }, { $setOnInsert: { slug, title, type, category, description, openingBid, order: 20 + i, status: auctionStatus.OPEN } }, { upsert: true });
  }
}

module.exports = { listLots, presentLot, seedLots };
