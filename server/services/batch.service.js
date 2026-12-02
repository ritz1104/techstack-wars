'use strict';

const mongoose = require('mongoose');
const { Batch, Team, AuctionLot, Bid } = require('../models');
const ApiError = require('../utils/ApiError');
const statuses = require('../constants/batchStatus');

function normalizeCode(value) {
  return String(value || '').trim().toUpperCase();
}

function normalizeStartingCredits(value) {
  const credits = Number(value);
  if (!Number.isInteger(credits) || credits < 0) throw new ApiError(400, 'Starting credits must be a non-negative integer.');
  return credits;
}

async function getDefaultBatch() {
  let batch = await Batch.findOne({ code: 'LEGACY' });
  if (!batch) batch = await Batch.create({ name: 'Legacy Batch', code: 'LEGACY', status: statuses.ACTIVE, startingCredits: 100, description: 'Migrated records from the original auction.' });
  return batch;
}

async function migrateLegacyData() {
  const batch = await getDefaultBatch();
  try {
    await AuctionLot.collection.dropIndex('slug_1');
  } catch (error) {
    if (error.codeName !== 'IndexNotFound') throw error;
  }
  try {
    await AuctionLot.collection.dropIndex('batch_1_problemStatementId_1');
  } catch (error) {
    if (error.codeName !== 'IndexNotFound') throw error;
  }
  await Team.updateMany({ batch: null }, { $set: { batch: batch._id, startingCredits: batch.startingCredits } });
  await AuctionLot.updateMany({ batch: null }, { $set: { batch: batch._id } });
  await Bid.updateMany({ batch: null }, { $set: { batch: batch._id } });
  const legacyProjects = await AuctionLot.find({ batch: batch._id, type: 'project', problemStatementId: { $exists: false } }).select('_id slug');
  for (const lot of legacyProjects) {
    await AuctionLot.updateOne({ _id: lot._id }, { $set: { problemStatementId: lot.slug } });
  }
  await AuctionLot.syncIndexes();
  return batch;
}

async function getById(id) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid batch ID.');
  const batch = await Batch.findById(id);
  if (!batch) throw new ApiError(404, 'Batch not found.');
  return batch;
}

async function list() {
  return Batch.find().sort({ createdAt: 1 });
}

async function create({ name, code, status, startingCredits, description, createdBy, ...lifecycle }) {
  const normalized = normalizeCode(code);
  const credits = normalizeStartingCredits(startingCredits);
  if (!name || !normalized) throw new ApiError(400, 'Batch name and code are required.');
  if (status && !Object.values(statuses).includes(status)) throw new ApiError(400, 'Invalid batch status.');
  try {
    const batch = await Batch.create({ name: String(name).trim(), code: normalized, status: status || statuses.DRAFT, startingCredits: credits, description: String(description || '').trim(), createdBy, ...lifecycle });
    // Every batch starts with the default pack store; edit or hide packs via the catalog import.
    await require('./packStore.service').loadDefaults(batch._id);
    return batch;
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'That batch code is already in use.');
    throw error;
  }
}

async function update(id, changes) {
  const batch = await getById(id);
  changes = {
    ...(changes.name !== undefined ? { name: String(changes.name).trim() } : {}),
    ...(changes.code !== undefined ? { code: changes.code } : {}),
    ...(changes.status !== undefined ? { status: changes.status } : {}),
    ...(changes.startingCredits !== undefined ? { startingCredits: Number(changes.startingCredits) } : {}),
    ...(changes.description !== undefined ? { description: String(changes.description).trim() } : {})
    ,...(changes.phase !== undefined ? { phase: changes.phase } : {})
    ,...(changes.registrationStartsAt !== undefined ? { registrationStartsAt: changes.registrationStartsAt } : {})
    ,...(changes.registrationDeadline !== undefined ? { registrationDeadline: changes.registrationDeadline } : {})
    ,...(changes.buildSprintStartsAt !== undefined ? { buildSprintStartsAt: changes.buildSprintStartsAt } : {})
    ,...(changes.buildSprintDeadline !== undefined ? { buildSprintDeadline: changes.buildSprintDeadline } : {})
    ,...(changes.submissionDeadline !== undefined ? { submissionDeadline: changes.submissionDeadline } : {})
    ,...(changes.judgingDeadline !== undefined ? { judgingDeadline: changes.judgingDeadline } : {})
    ,...(changes.allowLateSubmissions !== undefined ? { allowLateSubmissions: Boolean(changes.allowLateSubmissions) } : {})
    ,...(changes.autoAdvancePhase !== undefined ? { autoAdvancePhase: Boolean(changes.autoAdvancePhase) } : {})
  };
  if (changes.code !== undefined) changes.code = normalizeCode(changes.code);
  if (changes.startingCredits !== undefined && (!Number.isInteger(changes.startingCredits) || changes.startingCredits < 0)) throw new ApiError(400, 'Starting credits must be a non-negative integer.');
  if (changes.status && !Object.values(statuses).includes(changes.status)) throw new ApiError(400, 'Invalid batch status.');
  if (changes.status === statuses.ARCHIVED && batch.status === statuses.ACTIVE) {
    const activeLots = await AuctionLot.countDocuments({ batch: batch._id, status: 'open' });
    if (activeLots) throw new ApiError(400, 'Close all open lots before archiving this batch.');
  }
  Object.assign(batch, changes);
  return batch.save();
}

async function summary(id) {
  const batch = await getById(id);
  const [teams, lots, bids, openLots, closedLots] = await Promise.all([
    Team.countDocuments({ batch: batch._id }),
    AuctionLot.countDocuments({ batch: batch._id }),
    Bid.countDocuments({ batch: batch._id }),
    AuctionLot.countDocuments({ batch: batch._id, status: 'open' }),
    AuctionLot.countDocuments({ batch: batch._id, status: 'closed' })
  ]);
  return { batch, teams, lots, bids, openLots, closedLots };
}

// Puts a batch back to a clean pre-auction state so the auction can be run again:
// bids, lot results, wallets, timed auctions, the problem-auction sequence, resource
// allocations, the build sprint clock and draft submissions. Problem statements, teams,
// members and the auction configuration (order, duration, increment) are kept.
// Refused once any team has locked a final submission, so real work is never erased.
async function reset(id) {
  const { TimedAuction, AuctionSequence, Resource, ResourceAllocation, Submission, PackPurchase, Pack, ExtraPurchase } = require('../models');
  const batch = await getById(id);
  const locked = await Submission.countDocuments({ batch: batch._id, finalSubmittedAt: { $ne: null } });
  if (locked) throw new ApiError(409, `${locked} team(s) have already locked a final submission, so this batch can no longer be reset.`);
  const session = await mongoose.startSession();
  let summary;
  try {
    await session.withTransaction(async () => {
      const [bids, auctions, allocations, drafts] = await Promise.all([
        Bid.deleteMany({ batch: batch._id }, { session }),
        TimedAuction.deleteMany({ batch: batch._id }, { session }),
        ResourceAllocation.deleteMany({ batch: batch._id }, { session }),
        Submission.deleteMany({ batch: batch._id }, { session }),
        PackPurchase.deleteMany({ batch: batch._id }, { session }),
        Pack.updateMany({ batch: batch._id }, { $set: { sold: 0 } }, { session }),
        ExtraPurchase.deleteMany({ batch: batch._id }, { session })
      ]);
      await AuctionLot.updateMany({ batch: batch._id }, { $set: { currentBid: 0, currentLeaderTeam: null, currentLeaderUser: null, winningTeam: null, winningBid: 0, status: 'open', sold: 0 } }, { session });
      await Team.updateMany({ batch: batch._id }, { $set: { spent: 0, projectLot: null, projectReserve: 0 } }, { session });
      await Resource.updateMany({ batch: batch._id }, { $set: { allocatedQuantity: 0 } }, { session });
      await Resource.updateMany({ batch: batch._id, availabilityStatus: 'exhausted' }, { $set: { availabilityStatus: 'available' } }, { session });
      const sequence = await AuctionSequence.findOne({ batch: batch._id }).session(session);
      if (sequence) {
        // Drop lots that were appended for "retry unsold", keeping the admin's original order.
        const seen = new Set();
        const lotOrder = sequence.lotOrder.filter(lotId => !seen.has(String(lotId)) && seen.add(String(lotId)));
        await AuctionSequence.updateOne({ _id: sequence._id }, {
          $set: { status: 'draft', lotOrder, requeuedLots: [], currentIndex: -1, currentAuction: null, nextStartAt: null, completedResults: [] },
          $unset: { startedAt: 1, completedAt: 1, cancelledAt: 1, pausedAt: 1 }
        }, { session });
      }
      const updates = { $unset: { buildSprintStartsAt: 1, buildSprintDeadline: 1, submissionDeadline: 1 } };
      if (!['registration', 'registration_closed', 'problem_auction', 'resource_auction'].includes(batch.phase)) updates.$set = { phase: 'problem_auction' };
      await Batch.updateOne({ _id: batch._id }, updates, { session });
      summary = { bids: bids.deletedCount, auctions: auctions.deletedCount, allocations: allocations.deletedCount, drafts: drafts.deletedCount, sequenceReset: Boolean(sequence) };
    });
  } finally {
    await session.endSession();
  }
  return summary;
}

module.exports = { normalizeCode, normalizeStartingCredits, getDefaultBatch, migrateLegacyData, getById, list, create, update, summary, reset };
