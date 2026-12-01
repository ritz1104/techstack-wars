'use strict';

const mongoose = require('mongoose');

// One pack bought by one team. Name/category/price are copied so history survives catalog edits.
const purchaseSchema = new mongoose.Schema({
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
  team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true, index: true },
  pack: { type: mongoose.Schema.Types.ObjectId, ref: 'Pack', required: true },
  projectLot: { type: mongoose.Schema.Types.ObjectId, ref: 'AuctionLot', default: null },
  name: { type: String, required: true },
  category: { type: String, required: true },
  price: { type: Number, required: true, min: 0 },
  purchasedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  auto: { type: Boolean, default: false }
}, { timestamps: true });

purchaseSchema.index({ team: 1, pack: 1 }, { unique: true });

module.exports = mongoose.models.PackPurchase || mongoose.model('PackPurchase', purchaseSchema);
