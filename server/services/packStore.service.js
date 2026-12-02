'use strict';

const mongoose = require('mongoose');
const { Team, AuctionLot, Pack, PackPurchase } = require('../models');
const ApiError = require('../utils/ApiError');
const { problemAuctionStatus, assertProblemAuctionFinished, LOCKED_MESSAGE } = require('./phaseGate.service');
const { CATEGORIES, defaultPacks, requiredCategoriesBySlug, DEFAULT_REQUIRED, LEGACY_PLACEHOLDER } = require('../constants/packs');

// Pack store. After winning a problem statement a team must buy at least one pack in every
// category that statement requires (Tech stack, Database, Storage & media, …), choosing which
// pack. Extra packs in any category can be bought with free credits.
//
// Money rules: when a team wins, `minimumBuy` credits are reserved (team.projectReserve). Each
// purchase is charged to `spent`, and the reserve is re-set to the cheapest cost of finishing the
// still-missing required categories — so a team can never spend itself into a dead end.

const PURCHASE_PHASES = ['registration', 'registration_closed', 'problem_auction', 'resource_auction', 'build_sprint'];

function requiredFor(lot) {
  if (lot?.requiredCategories?.length) return [...new Set(lot.requiredCategories)];
  const key = String(lot?.slug || '').toLowerCase().replace(/^ps-/, '');
  return requiredCategoriesBySlug[key] || requiredCategoriesBySlug[String(lot?.problemStatementId || '').toLowerCase()] || DEFAULT_REQUIRED;
}

// Cheapest way to cover `categories` with the given packs (only active, in-stock packs count).
function cheapestCost(packs, categories) {
  let total = 0;
  const impossible = [];
  for (const category of categories) {
    const options = packs.filter(p => p.category === category && p.active !== false && (p.stock === null || p.stock === undefined || p.sold < p.stock));
    if (!options.length) { impossible.push(category); continue; }
    total += Math.min(...options.map(p => p.price));
  }
  return { total, impossible };
}

const categoryOrder = name => { const i = CATEGORIES.indexOf(name); return i === -1 ? 99 : i; };

async function inTransaction(work) {
  const session = await mongoose.startSession();
  try { let result; await session.withTransaction(async () => { result = await work(session); }); return result; }
  finally { await session.endSession(); }
}

async function leadReserve(teamId, session) {
  const lots = await AuctionLot.find({ status: 'open', currentLeaderTeam: teamId }).select('currentBid type minimumBuy').session(session || null);
  return lots.reduce((sum, lot) => sum + lot.currentBid + (lot.type === 'project' ? lot.minimumBuy : 0), 0);
}

async function loadTeam(teamId, session) {
  const team = await Team.findById(teamId).populate('batch').session(session || null);
  if (!team) throw new ApiError(400, 'Your account is not linked to a team.');
  if (!team.projectLot) throw new ApiError(400, 'Win a problem statement first. Packs are bought for the challenge you will build.');
  if (!team.batch || !PURCHASE_PHASES.includes(team.batch.phase)) throw new ApiError(400, 'The pack store is closed for this batch.');
  const lot = await AuctionLot.findById(team.projectLot).session(session || null);
  if (!lot) throw new ApiError(404, 'Problem statement not found.');
  return { team, lot };
}

async function buy(teamId, userId, packId, { auto = false } = {}) {
  if (!mongoose.isValidObjectId(packId)) throw new ApiError(400, 'Invalid pack.');
  return inTransaction(async session => {
    const { team, lot } = await loadTeam(teamId, session);
    // Teams shop only once every team knows its challenge (the admin's auto-buy is exempt).
    if (!auto) await assertProblemAuctionFinished(team.batch._id);
    const pack = await Pack.findOne({ _id: packId, batch: team.batch._id, active: true }).session(session);
    if (!pack) throw new ApiError(404, 'That pack is not available in your store.');
    const owned = await PackPurchase.find({ team: team._id }).session(session);
    if (owned.some(p => String(p.pack) === String(pack._id))) throw new ApiError(409, `You already own ${pack.name}.`);
    const required = requiredFor(lot);
    const coveredAfter = new Set([...owned.map(p => p.category), pack.category]);
    const stillMissing = required.filter(category => !coveredAfter.has(category));
    const storePacks = await Pack.find({ batch: team.batch._id, active: true }).session(session);
    const remaining = cheapestCost(storePacks.filter(p => String(p._id) !== String(pack._id)), stillMissing);
    const freeAfter = team.startingCredits - team.spent - pack.price - await leadReserve(team._id, session);
    if (freeAfter < 0) throw new ApiError(400, `Not enough credits for ${pack.name} (${pack.price} TC).`);
    if (freeAfter < remaining.total) throw new ApiError(400, `Buying ${pack.name} would leave ${freeAfter} TC, but you still need at least ${remaining.total} TC for: ${stillMissing.join(', ')}. Pick a cheaper pack or cover those categories first.`);
    // Atomic stock check.
    const stocked = await Pack.updateOne({ _id: pack._id, $or: [{ stock: null }, { $expr: { $lt: ['$sold', '$stock'] } }] }, { $inc: { sold: 1 } }, { session });
    if (!stocked.modifiedCount) throw new ApiError(409, `${pack.name} is sold out. Choose another pack in ${pack.category}.`);
    team.spent += pack.price;
    team.projectReserve = remaining.total;
    await team.save({ session });
    await PackPurchase.create([{ batch: team.batch._id, team: team._id, pack: pack._id, projectLot: lot._id, name: pack.name, category: pack.category, price: pack.price, purchasedBy: userId, auto }], { session });
    return { pack: pack.name, category: pack.category, price: pack.price, stillMissing };
  });
}

// Everything the team sees in its store.
async function storeFor(teamId) {
  const team = await Team.findById(teamId).populate('batch');
  if (!team) throw new ApiError(400, 'Your account is not linked to a team.');
  const lot = team.projectLot ? await AuctionLot.findById(team.projectLot).select('title slug problemStatementId requiredCategories') : null;
  const [packs, owned] = await Promise.all([
    Pack.find({ batch: team.batch?._id, active: true }).sort({ order: 1, price: 1 }),
    PackPurchase.find({ team: team._id }).sort({ createdAt: 1 })
  ]);
  const required = lot ? requiredFor(lot) : [];
  const ownedIds = new Set(owned.map(p => String(p.pack)));
  const ownedCategories = new Set(owned.map(p => p.category));
  const names = [...new Set([...required, ...packs.map(p => p.category)])].sort((a, b) => (required.includes(b) - required.includes(a)) || categoryOrder(a) - categoryOrder(b) || a.localeCompare(b));
  const missing = required.filter(category => !ownedCategories.has(category));
  const gate = team.batch ? await problemAuctionStatus(team.batch._id) : { finished: false };
  return {
    open: Boolean(lot) && PURCHASE_PHASES.includes(team.batch?.phase) && gate.finished,
    lockedReason: gate.finished ? null : `${LOCKED_MESSAGE} ${gate.reason || ''}`.trim(),
    project: lot ? { title: lot.title } : null,
    required, missing,
    cheapestToFinish: cheapestCost(packs, missing).total,
    spentOnPacks: owned.reduce((sum, p) => sum + p.price, 0),
    categories: names.map(name => ({
      name,
      required: required.includes(name),
      satisfied: ownedCategories.has(name),
      packs: packs.filter(p => p.category === name).map(p => {
        const purchased = ownedIds.has(String(p._id));
        return {
          id: p._id, name: p.name, description: p.description, price: p.price, contents: p.contents, docsUrl: p.docsUrl,
          stockLeft: p.stock === null || p.stock === undefined ? null : Math.max(0, p.stock - p.sold),
          purchased,
          // What's inside is revealed only to buyers.
          access: purchased ? { url: p.accessUrl, instructions: p.accessInstructions } : null
        };
      })
    })),
    owned: owned.map(p => ({ id: p._id, pack: p.pack, name: p.name, category: p.category, price: p.price, auto: p.auto, at: p.createdAt }))
  };
}

// Teams that won a problem statement but have not covered every required category.
async function missingTeams(batchId) {
  const teams = await Team.find({ batch: batchId, projectLot: { $ne: null } }).select('name projectLot');
  if (!teams.length) return [];
  const [lots, purchases] = await Promise.all([
    AuctionLot.find({ _id: { $in: teams.map(t => t.projectLot) } }).select('slug problemStatementId requiredCategories'),
    PackPurchase.find({ team: { $in: teams.map(t => t._id) } }).select('team category')
  ]);
  const lotById = new Map(lots.map(l => [String(l._id), l]));
  return teams.map(team => {
    const have = new Set(purchases.filter(p => String(p.team) === String(team._id)).map(p => p.category));
    return { _id: team._id, name: team.name, missing: requiredFor(lotById.get(String(team.projectLot))).filter(c => !have.has(c)) };
  }).filter(team => team.missing.length);
}

// Admin: for every team still missing a required category, buy the cheapest available pack in it.
async function autoBuyMissing(batchId) {
  const result = { bought: [], failed: [] };
  for (const team of await missingTeams(batchId)) {
    for (const category of team.missing) {
      const packs = await Pack.find({ batch: batchId, category, active: true }).sort({ price: 1, order: 1 });
      const pack = packs.find(p => p.stock === null || p.stock === undefined || p.sold < p.stock);
      if (!pack) { result.failed.push(`${team.name}: no ${category} pack in stock`); continue; }
      try { await buy(team._id, null, pack._id, { auto: true }); result.bought.push(`${team.name}: ${pack.name}`); }
      catch (error) { result.failed.push(`${team.name}: ${error.message}`); }
    }
  }
  return result;
}

// When a won problem statement is reopened, the team's packs are refunded and returned to stock.
async function refundTeam(teamId, session) {
  const owned = await PackPurchase.find({ team: teamId }).session(session || null);
  if (!owned.length) return 0;
  for (const purchase of owned) await Pack.updateOne({ _id: purchase.pack, sold: { $gt: 0 } }, { $inc: { sold: -1 } }, { session });
  await PackPurchase.deleteMany({ team: teamId }, { session });
  return owned.reduce((sum, p) => sum + p.price, 0);
}

// Adds any missing default packs, and upgrades default packs that still carry the old
// placeholder access text (real links, setup steps, stock). Packs an admin edited are untouched.
async function loadDefaults(batchId) {
  let created = 0;
  let upgraded = 0;
  for (const [index, pack] of defaultPacks.entries()) {
    const { stock, ...rest } = pack;
    const result = await Pack.updateOne({ batch: batchId, slug: pack.slug }, { $setOnInsert: { ...rest, stock: stock ?? null, batch: batchId, order: index, sold: 0, active: true } }, { upsert: true });
    created += result.upsertedCount || 0;
    if (!result.upsertedCount) {
      const found = await Pack.findOne({ batch: batchId, slug: pack.slug, accessUrl: { $in: ['', null] } });
      const old = found && String(found.accessInstructions || '').includes(LEGACY_PLACEHOLDER) ? found : null;
      if (old) {
        await Pack.updateOne({ _id: old._id }, { $set: { accessUrl: pack.accessUrl, accessInstructions: pack.accessInstructions, docsUrl: pack.docsUrl || old.docsUrl, description: pack.description, contents: pack.contents, ...(old.stock === null || old.stock === undefined ? { stock: stock ?? null } : {}) } });
        upgraded += 1;
      }
    }
  }
  return { created, upgraded, total: defaultPacks.length };
}

// Packs that need the organisers to hand something out (API keys, buckets).
const organiserProvided = pack => /Your instructor sends/i.test(pack.accessInstructions || '');

async function adminOverview(batchId) {
  const [packs, purchases, missing] = await Promise.all([
    Pack.find({ batch: batchId }).sort({ order: 1, price: 1 }),
    PackPurchase.find({ batch: batchId }).populate('team', 'name'),
    missingTeams(batchId)
  ]);
  const byPack = new Map();
  for (const p of purchases) { const key = String(p.pack); byPack.set(key, [...(byPack.get(key) || []), p.team?.name || 'Team']); }
  const categories = [...new Set(packs.map(p => p.category))].sort((a, b) => categoryOrder(a) - categoryOrder(b) || a.localeCompare(b));
  return {
    categories: categories.map(name => ({ name, packs: packs.filter(p => p.category === name).map(p => ({ id: p._id, name: p.name, price: p.price, stock: p.stock, sold: p.sold, active: p.active, buyers: byPack.get(String(p._id)) || [], hasAccessInfo: Boolean(p.accessUrl || (p.accessInstructions && !p.accessInstructions.includes(LEGACY_PLACEHOLDER))), organiserProvided: organiserProvided(p) })) })),
    missing: missing.map(t => ({ id: t._id, name: t.name, missing: t.missing })),
    totalPacks: packs.length
  };
}

// Admin: two teams swap problem statements. Each keeps what it paid (the price follows the
// team). Packs are either kept and re-counted against the new requirements, or refunded so
// both teams shop again. Refused once either team has locked its final submission.
async function swapProjects({ batchId, teamAId, teamBId, refundPacks = false }) {
  if (!mongoose.isValidObjectId(teamAId) || !mongoose.isValidObjectId(teamBId) || String(teamAId) === String(teamBId)) throw new ApiError(400, 'Pick two different teams.');
  const { Submission, AuctionSequence } = require('../models');
  return inTransaction(async session => {
    const teams = await Team.find({ _id: { $in: [teamAId, teamBId] }, batch: batchId }).session(session);
    const a = teams.find(t => String(t._id) === String(teamAId));
    const b = teams.find(t => String(t._id) === String(teamBId));
    if (!a || !b) throw new ApiError(404, 'Both teams must be in this batch.');
    for (const team of [a, b]) if (!team.projectLot) throw new ApiError(400, `${team.name} has no problem statement to swap. Use "Assign to team" instead.`);
    if (await Submission.exists({ team: { $in: [a._id, b._id] }, finalSubmittedAt: { $ne: null } }).session(session)) throw new ApiError(400, 'One of these teams has already locked its final submission.');
    const [lotA, lotB] = await Promise.all([AuctionLot.findById(a.projectLot).session(session), AuctionLot.findById(b.projectLot).session(session)]);
    if (!lotA || !lotB) throw new ApiError(404, 'Problem statement not found.');
    const paidA = lotA.winningBid || 0;
    const paidB = lotB.winningBid || 0;
    let refunded = { [a._id]: 0, [b._id]: 0 };
    if (refundPacks) {
      for (const team of [a, b]) { refunded[team._id] = await refundTeam(team._id, session); team.spent = Math.max(0, team.spent - refunded[team._id]); }
    } else {
      await PackPurchase.updateMany({ team: a._id }, { $set: { projectLot: lotB._id } }, { session });
      await PackPurchase.updateMany({ team: b._id }, { $set: { projectLot: lotA._id } }, { session });
    }
    a.projectLot = lotB._id;
    b.projectLot = lotA._id;
    const storePacks = await Pack.find({ batch: batchId, active: true }).session(session);
    const result = {};
    for (const [team, lot] of [[a, lotB], [b, lotA]]) {
      const owned = await PackPurchase.find({ team: team._id }).session(session);
      const have = new Set(owned.map(p => p.category));
      const missing = requiredFor(lot).filter(category => !have.has(category));
      const reserve = cheapestCost(storePacks, missing).total;
      const free = team.startingCredits - team.spent - await leadReserve(team._id, session);
      if (free < reserve) throw new ApiError(400, `${team.name} cannot afford the packs ${lot.title} still needs (${missing.join(', ')}: ${reserve} TC, it has ${free} TC). Tick "refund packs" so both teams can shop again.`);
      team.projectReserve = reserve;
      await team.save({ session });
      result[team.name] = { problem: lot.title, missing, refunded: refunded[team._id] };
    }
    // The lot records follow their new owner, with the price that owner paid.
    await AuctionLot.updateOne({ _id: lotA._id }, { $set: { winningTeam: b._id, currentLeaderTeam: b._id, winningBid: paidB, currentBid: paidB } }, { session });
    await AuctionLot.updateOne({ _id: lotB._id }, { $set: { winningTeam: a._id, currentLeaderTeam: a._id, winningBid: paidA, currentBid: paidA } }, { session });
    for (const [lot, team, paid] of [[lotA, b, paidB], [lotB, a, paidA]]) {
      await AuctionSequence.updateOne({ batch: batchId }, { $set: { 'completedResults.$[r].winningTeam': team._id, 'completedResults.$[r].winningBid': paid } }, { arrayFilters: [{ 'r.lot': lot._id }], session });
    }
    return { teams: result, message: `${a.name} now builds ${lotB.title}; ${b.name} now builds ${lotA.title}.${refundPacks ? ' Their packs were refunded.' : ''}` };
  });
}

module.exports = { swapProjects, requiredFor, cheapestCost, buy, storeFor, missingTeams, autoBuyMissing, refundTeam, loadDefaults, adminOverview, PURCHASE_PHASES };
