'use strict';

const mongoose = require('mongoose');
const auctionService = require('../services/auction.service');
const { cached } = require('../utils/microCache');

async function list(req, res) {
  const batchId = mongoose.isValidObjectId(req.query.batchId) ? String(req.query.batchId) : null;
  res.json({ lots: await cached(`lots:${batchId || 'default'}`, () => auctionService.listLots(batchId)) });
}

module.exports = { list };
