'use strict';

const service = require('../services/timedAuction.service');

async function configure(req, res) {
  res.status(201).json({ auction: await service.configure({ ...req.body, batchId: req.params.batchId, createdBy: req.user._id }) });
}
async function get(req, res) { res.json({ auction: await service.getAuction(req.params.auctionId) }); }
async function list(req, res) { res.json({ auctions: await service.list(req.params.batchId) }); }
async function start(req, res) { res.json({ auction: await service.start(req.params.auctionId) }); }
async function pause(req, res) { res.json({ auction: await service.pause(req.params.auctionId) }); }
async function resume(req, res) { res.json({ auction: await service.resume(req.params.auctionId) }); }
async function cancel(req, res) { res.json({ auction: await service.cancel(req.params.auctionId) }); }
async function finalize(req, res) { res.json({ result: await service.finalize(req.params.auctionId) }); }

module.exports = { configure, get, list, start, pause, resume, cancel, finalize };
