'use strict';

const mongoose = require('mongoose');

const resourceSchema = new mongoose.Schema({
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, trim: true, maxlength: 2000, default: '' },
  category: { type: String, required: true, trim: true, maxlength: 60 },
  quantityAvailable: { type: Number, required: true, min: 0 },
  openingBid: { type: Number, required: true, min: 0 },
  minimumIncrement: { type: Number, required: true, min: 1, default: 5 },
  allocatedQuantity: { type: Number, min: 0, default: 0 },
  availabilityStatus: { type: String, enum: ['available', 'exhausted', 'inactive'], default: 'available', index: true },
  usageLimits: { type: String, trim: true, maxlength: 500, default: '' },
  documentationUrl: { type: String, trim: true, maxlength: 500, default: '' },
  activationInstructions: { type: String, trim: true, maxlength: 2000, default: '' }
}, { timestamps: true });

resourceSchema.index({ batch: 1, name: 1 }, { unique: true });

module.exports = mongoose.models.Resource || mongoose.model('Resource', resourceSchema);
