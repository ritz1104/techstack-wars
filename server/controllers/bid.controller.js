'use strict';

const biddingService = require('../services/bidding.service');

async function place(req, res) {
  const result = await biddingService.placeBid({ userId: req.user._id, teamId: req.user.team._id || req.user.team, lotId: req.params.id, amount: Number(req.body.amount) });
  res.status(201).json({ message: 'Bid placed successfully.', ...result });
}

async function buy(req, res) {
  const result = await biddingService.buyNow({ userId: req.user._id, teamId: req.user.team._id || req.user.team, lotId: req.params.id });
  res.status(201).json({ message: `You bought ${result.title} for ${result.price} TC.`, ...result });
}

module.exports = { place, buy };
