'use strict';

const mongoose = require('mongoose');

// A fixed-price pack in a batch's store (e.g. "Supabase Pack" in category "Database").
const packSchema = new mongoose.Schema({
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
  slug: { type: String, required: true, trim: true, maxlength: 80 },
  category: { type: String, required: true, trim: true, maxlength: 60 },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, trim: true, maxlength: 1000, default: '' },
  price: { type: Number, required: true, min: 0 },
  contents: [{ type: String, trim: true, maxlength: 300 }],      // shown to everyone (what you get)
  docsUrl: { type: String, trim: true, maxlength: 500, default: '' },
  accessUrl: { type: String, trim: true, maxlength: 500, default: '' },          // revealed after purchase
  accessInstructions: { type: String, trim: true, maxlength: 3000, default: '' }, // revealed after purchase
  stock: { type: Number, min: 0, default: null },  // null = unlimited
  sold: { type: Number, min: 0, default: 0 },
  active: { type: Boolean, default: true },
  order: { type: Number, default: 0 }
}, { timestamps: true });

packSchema.index({ batch: 1, slug: 1 }, { unique: true });
packSchema.index({ batch: 1, category: 1, order: 1 });

module.exports = mongoose.models.Pack || mongoose.model('Pack', packSchema);
