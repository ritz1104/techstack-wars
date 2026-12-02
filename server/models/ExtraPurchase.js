'use strict';

const mongoose = require('mongoose');

// A team bought a Tech & resources item at its fixed price. Each team can own an item once;
// the item's optional stock limits how many teams can buy it.
const extraPurchaseSchema = new mongoose.Schema({
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
  team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true, index: true },
  lot: { type: mongoose.Schema.Types.ObjectId, ref: 'AuctionLot', required: true, index: true },
  title: { type: String, required: true },
  price: { type: Number, required: true, min: 0 },
  purchasedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

extraPurchaseSchema.index({ team: 1, lot: 1 }, { unique: true });

module.exports = mongoose.models.ExtraPurchase || mongoose.model('ExtraPurchase', extraPurchaseSchema);
