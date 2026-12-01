'use strict';

const mongoose = require('mongoose');
const { Team, AuctionLot, TechPack } = require('../models');
const ApiError = require('../utils/ApiError');

// Compulsory tech pack. When a team wins a problem statement, the server reserves `minimumBuy`
// credits for it. The team lead must then BUY the required pack (all "Must" tech items) —
// the reserve is released and the pack price is charged instead. Optional items can be bought
// afterwards from the team's free credits.

const PURCHASE_PHASES = ['registration', 'registration_closed', 'problem_auction', 'resource_auction', 'build_sprint'];

// The required pack for a problem statement: its Must items, or — if the statement has no
// item list — a single "core tech stack pack" priced at its minimumBuy reserve.
function packFor(lot) {
  const items = (lot.techItems || []).map(item => ({ name: item.name, price: Number(item.price) || 0, need: item.need === 'Optional' ? 'Optional' : 'Must' }));
  let required = items.filter(item => item.need === 'Must');
  if (!required.length && lot.minimumBuy > 0) required = [{ name: 'Core tech stack pack', price: lot.minimumBuy, need: 'Must' }];
  return {
    required,
    requiredTotal: required.reduce((sum, item) => sum + item.price, 0),
    optional: items.filter(item => item.need === 'Optional')
  };
}

// Credits held by open lots the team currently leads (same rule as bidding).
async function leadReserve(teamId, session) {
  const lots = await AuctionLot.find({ status: 'open', currentLeaderTeam: teamId }).select('currentBid type minimumBuy').session(session || null);
  return lots.reduce((sum, lot) => sum + lot.currentBid + (lot.type === 'project' ? lot.minimumBuy : 0), 0);
}

async function loadTeam(teamId, session) {
  const team = await Team.findById(teamId).populate('batch').session(session || null);
  if (!team) throw new ApiError(400, 'Your account is not linked to a team.');
  if (!team.projectLot) throw new ApiError(400, 'Your team has not won a problem statement yet.');
  if (!team.batch || !PURCHASE_PHASES.includes(team.batch.phase)) throw new ApiError(400, 'Tech purchases are closed for this batch.');
  const lot = await AuctionLot.findById(team.projectLot).session(session || null);
  if (!lot) throw new ApiError(404, 'Problem statement not found.');
  return { team, lot };
}

async function inTransaction(work) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await work(session); });
    return result;
  } finally {
    await session.endSession();
  }
}

async function buyRequired(teamId, userId = null, { auto = false } = {}) {
  return inTransaction(async session => {
    const { team, lot } = await loadTeam(teamId, session);
    const existing = await TechPack.findOne({ team: team._id }).session(session);
    if (existing?.requiredPurchasedAt) throw new ApiError(409, 'Your team has already bought its required tech pack.');
    const pack = packFor(lot);
    const reserved = await leadReserve(team._id, session);
    // The reserve was held for this pack, so it is released as the pack is paid for.
    const free = team.startingCredits - team.spent - reserved;
    if (free < pack.requiredTotal) throw new ApiError(400, `Not enough credits for the required pack (${pack.requiredTotal} TC needed, ${Math.max(0, free)} TC available).`);
    const now = new Date();
    team.spent += pack.requiredTotal;
    team.projectReserve = 0;
    await team.save({ session });
    await TechPack.findOneAndUpdate(
      { team: team._id },
      {
        $set: { batch: team.batch._id, lot: lot._id, requiredItems: pack.required.map(item => ({ ...item, purchasedAt: now })), requiredTotal: pack.requiredTotal, requiredPurchasedAt: now, requiredPurchasedBy: userId, autoPurchased: auto },
        $inc: { totalSpent: pack.requiredTotal },
        $setOnInsert: { optionalItems: [] }
      },
      { upsert: true, new: true, session }
    );
    return { teamId: team._id, total: pack.requiredTotal };
  });
}

async function buyOptional(teamId, userId, itemName) {
  return inTransaction(async session => {
    const { team, lot } = await loadTeam(teamId, session);
    const pack = await TechPack.findOne({ team: team._id }).session(session);
    if (!pack?.requiredPurchasedAt) throw new ApiError(400, 'Buy the required tech pack first.');
    const item = packFor(lot).optional.find(candidate => candidate.name === String(itemName || ''));
    if (!item) throw new ApiError(404, 'That optional item is not part of your problem statement.');
    if (pack.optionalItems.some(bought => bought.name === item.name)) throw new ApiError(409, `${item.name} is already in your toolkit.`);
    const free = team.startingCredits - team.spent - team.projectReserve - await leadReserve(team._id, session);
    if (free < item.price) throw new ApiError(400, `Not enough credits for ${item.name} (${item.price} TC needed, ${Math.max(0, free)} TC available).`);
    team.spent += item.price;
    await team.save({ session });
    await TechPack.updateOne({ _id: pack._id }, { $push: { optionalItems: { ...item, purchasedAt: new Date() } }, $inc: { totalSpent: item.price } }, { session });
    return { teamId: team._id, item: item.name, price: item.price };
  });
}

// Team lead / member view.
async function status(teamId) {
  const team = await Team.findById(teamId);
  if (!team?.projectLot) return null;
  const [lot, purchase] = await Promise.all([AuctionLot.findById(team.projectLot), TechPack.findOne({ team: team._id })]);
  if (!lot) return null;
  const pack = packFor(lot);
  const bought = new Set((purchase?.optionalItems || []).map(item => item.name));
  return {
    required: { items: pack.required, total: pack.requiredTotal, purchased: Boolean(purchase?.requiredPurchasedAt), purchasedAt: purchase?.requiredPurchasedAt || null, auto: Boolean(purchase?.autoPurchased) },
    optional: pack.optional.map(item => ({ ...item, purchased: bought.has(item.name) })),
    totalSpent: purchase?.totalSpent || 0
  };
}

// Teams that won a problem statement but have not bought its required pack.
async function missing(batchId) {
  const teams = await Team.find({ batch: batchId, projectLot: { $ne: null } }).select('name');
  if (!teams.length) return [];
  const done = new Set((await TechPack.find({ team: { $in: teams.map(t => t._id) }, requiredPurchasedAt: { $ne: null } }).select('team')).map(p => String(p.team)));
  return teams.filter(team => !done.has(String(team._id)));
}

// Admin: buy the required pack for every team that has not done it yet.
async function buyMissingForAll(batchId) {
  const results = { bought: [], failed: [] };
  for (const team of await missing(batchId)) {
    try { await buyRequired(team._id, null, { auto: true }); results.bought.push(team.name); }
    catch (error) { results.failed.push(`${team.name}: ${error.message}`); }
  }
  return results;
}

async function statusByTeam(batchId) {
  const packs = await TechPack.find({ batch: batchId });
  return new Map(packs.map(pack => [String(pack.team), pack]));
}

module.exports = { packFor, buyRequired, buyOptional, status, missing, buyMissingForAll, statusByTeam, PURCHASE_PHASES };
