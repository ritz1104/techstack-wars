'use strict';

const mongoose = require('mongoose');

const bidSchema = new mongoose.Schema({
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', default: null, index: true },
  auction: { type: mongoose.Schema.Types.ObjectId, ref: 'TimedAuction', default: null, index: true },
  lot: { type: mongoose.Schema.Types.ObjectId, ref: 'AuctionLot', required: true, index: true },
  team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  amount: { type: Number, required: true }
}, { timestamps: true });

module.exports = mongoose.models.Bid || mongoose.model('Bid', bidSchema);
