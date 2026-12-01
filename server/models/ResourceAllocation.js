'use strict';

const mongoose = require('mongoose');

const allocationSchema = new mongoose.Schema({
  resource: { type: mongoose.Schema.Types.ObjectId, ref: 'Resource', required: true },
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
  team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true, index: true },
  auction: { type: mongoose.Schema.Types.ObjectId, ref: 'TimedAuction', default: null },
  finalizedBid: { type: Number, required: true, min: 0 },
  quantity: { type: Number, required: true, min: 1 },
  usageLimits: { type: String, default: '' },
  status: { type: String, enum: ['allocated', 'revoked'], default: 'allocated' }
}, { timestamps: true });

allocationSchema.index({ resource: 1, team: 1 }, { unique: true, partialFilterExpression: { status: 'allocated' } });

module.exports = mongoose.models.ResourceAllocation || mongoose.model('ResourceAllocation', allocationSchema);
