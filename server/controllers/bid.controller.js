'use strict';

const biddingService = require('../services/bidding.service');

async function place(req, res) {
  const result = await biddingService.placeBid({ userId: req.user._id, teamId: req.user.team._id || req.user.team, lotId: req.params.id, amount: Number(req.body.amount) });
  res.status(201).json({ message: 'Bid placed successfully.', ...result });
}

module.exports = { place };
