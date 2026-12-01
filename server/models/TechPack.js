'use strict';

const mongoose = require('mongoose');

// The tech a team buys for the problem statement it won. The "required" pack (all Must
// items) is compulsory before the build sprint; optional items can be added afterwards.
const itemSchema = new mongoose.Schema({
  name: { type: String, required: true },
  price: { type: Number, required: true, min: 0 },
  need: { type: String, enum: ['Must', 'Optional'], default: 'Must' },
  purchasedAt: { type: Date, default: Date.now }
}, { _id: false });

const techPackSchema = new mongoose.Schema({
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
  team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
  lot: { type: mongoose.Schema.Types.ObjectId, ref: 'AuctionLot', required: true },
  requiredItems: { type: [itemSchema], default: [] },
  requiredTotal: { type: Number, default: 0 },
  requiredPurchasedAt: { type: Date, default: null },
  requiredPurchasedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  autoPurchased: { type: Boolean, default: false },
  optionalItems: { type: [itemSchema], default: [] },
  totalSpent: { type: Number, default: 0 }
}, { timestamps: true });

techPackSchema.index({ team: 1 }, { unique: true });

module.exports = mongoose.models.TechPack || mongoose.model('TechPack', techPackSchema);
