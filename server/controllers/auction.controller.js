'use strict';

const auctionService = require('../services/auction.service');

async function list(req, res) {
  res.json({ lots: await auctionService.listLots() });
}

module.exports = { list };
