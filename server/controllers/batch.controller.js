'use strict';

const batchService = require('../services/batch.service');
const auctionService = require('../services/auction.service');
const adminService = require('../services/admin.service');
const { AuctionLot } = require('../models');
const ApiError = require('../utils/ApiError');

async function list(req, res) { res.json({ batches: await batchService.list() }); }
async function create(req, res) { res.status(201).json({ batch: await batchService.create({ ...req.body, createdBy: req.user._id }) }); }
async function get(req, res) { res.json({ batch: await batchService.getById(req.params.batchId) }); }
async function update(req, res) { res.json({ batch: await batchService.update(req.params.batchId, req.body) }); }
async function summary(req, res) { res.json(await batchService.summary(req.params.batchId)); }
async function reset(req, res) {
  const result = await batchService.reset(req.params.batchId);
  res.json({ message: `Auction reset: ${result.bids} bids cleared, all lots reopened, wallets restored${result.sequenceReset ? ', problem auction ready to start again' : ''}.`, ...result });
}
async function lots(req, res) { res.json({ lots: await auctionService.listLots(req.params.batchId) }); }
async function closeLot(req, res) {
  const lot = await AuctionLot.findOne({ _id: req.params.lotId, batch: req.params.batchId });
  if (!lot) throw new ApiError(404, 'Auction lot not found in this batch.');
  res.json({ message: 'Lot closed.', lot: await adminService.closeLot(lot._id) });
}
async function reopenLot(req, res) {
  const lot = await AuctionLot.findOne({ _id: req.params.lotId, batch: req.params.batchId });
  if (!lot) throw new ApiError(404, 'Auction lot not found in this batch.');
  res.json({ message: 'Lot reopened.', lot: await adminService.reopenLot(lot._id) });
}

async function assignLot(req, res) {
  const result = await adminService.assignLot({ batchId: req.params.batchId, lotId: req.params.lotId, teamId: req.body.teamId, price: req.body.price });
  res.json({ message: `${result.lot} assigned to ${result.team} for ${result.price} TC.`, ...result });
}

async function swapProjects(req, res) {
  const result = await require('../services/packStore.service').swapProjects({ batchId: req.params.batchId, teamAId: req.body.teamAId, teamBId: req.body.teamBId, refundPacks: Boolean(req.body.refundPacks) });
  res.json(result);
}

async function unlockResources(req, res) {
  const { Batch } = require('../models');
  const unlocked = req.body.unlocked !== false;
  const batch = await Batch.findByIdAndUpdate(req.params.batchId, { $set: { resourcesUnlocked: unlocked } }, { new: true });
  if (!batch) throw new ApiError(404, 'Batch not found.');
  res.json({ message: unlocked ? 'Tech & resources and the pack store are open to buy now.' : 'Buying is locked again until the problem-statement auction ends.', resourcesUnlocked: batch.resourcesUnlocked });
}

module.exports = { list, create, get, update, summary, reset, lots, closeLot, reopenLot, assignLot, swapProjects, unlockResources };
