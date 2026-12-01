'use strict';

const service = require('../services/auctionSequence.service');
const { cached } = require('../utils/microCache');

async function get(req, res) {
  const isAdmin = req.user.role === 'admin';
  const teamBatch = req.user.team?.batch?._id || req.user.team?.batch;
  if (!isAdmin && (!teamBatch || teamBatch.toString() !== req.params.batchId)) {
    const ApiError = require('../utils/ApiError');
    throw new ApiError(403, 'You cannot view another batch auction.');
  }
  // Every student in the batch gets the same live-auction snapshot; share one query.
  const snapshot = await cached(`sequence:${req.params.batchId}`, () => service.get(req.params.batchId), 1000);
  res.json({ ...(snapshot.toObject ? snapshot.toObject() : snapshot), serverTime: Date.now() });
}
async function configure(req, res) { res.status(201).json({ sequence: await service.configure({ ...req.body, batchId: req.params.batchId, createdBy: req.user._id }) }); }
async function start(req, res) { res.json(await service.start(req.params.batchId)); }
async function pause(req, res) { res.json({ sequence: await service.pause(req.params.batchId) }); }
async function resume(req, res) { res.json(await service.resume(req.params.batchId)); }
async function cancel(req, res) { res.json({ sequence: await service.cancel(req.params.batchId) }); }

module.exports = { get, configure, start, pause, resume, cancel };
