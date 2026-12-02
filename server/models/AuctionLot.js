'use strict';

const mongoose = require('mongoose');

const lotSchema = new mongoose.Schema({
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', default: null, index: true },
  resource: { type: mongoose.Schema.Types.ObjectId, ref: 'Resource', default: null, index: true },
  slug: { type: String, required: true, index: true },
  title: { type: String, required: true },
  type: { type: String, enum: ['project', 'technology', 'resource', 'powerup'], required: true },
  category: String,
  difficulty: String,
  openingBid: { type: Number, required: true },
  currentBid: { type: Number, default: 0 },
  minimumBuy: { type: Number, default: 0 },
  problemStatementId: { type: String, trim: true, maxlength: 80 },
  organization: { type: String, trim: true, maxlength: 160 },
  sourceUrl: { type: String, trim: true, maxlength: 500 },
  sourceEdition: { type: String, trim: true, maxlength: 80 },
  description: String,
  users: [String],
  mvp: [String],
  flow: String,
  hardPart: String,
  demoScript: String,
  techItems: [{ name: String, price: Number, need: String }],   // recommended tech (informational)
  requiredCategories: [{ type: String, trim: true }],            // pack categories the winner must buy
  contents: [{ type: String, trim: true }],                       // auction extras: what the winner gets
  accessUrl: { type: String, trim: true, default: '' },           // auction extras: revealed to winner
  accessInstructions: { type: String, trim: true, default: '' },
  included: String,
  status: { type: String, enum: ['open', 'closed'], default: 'open', index: true },
  stock: { type: Number, min: 0, default: null },                // Tech & resources: copies for sale (null = unlimited)
  sold: { type: Number, min: 0, default: 0 },
  currentLeaderTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null, index: true },
  currentLeaderUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  winningTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
  winningBid: { type: Number, default: 0 },
  order: { type: Number, default: 0 }
}, { timestamps: true });

lotSchema.index({ batch: 1, slug: 1 }, { unique: true });
lotSchema.index({ batch: 1, type: 1, status: 1 });
lotSchema.index({ batch: 1, problemStatementId: 1 }, { unique: true, partialFilterExpression: { problemStatementId: { $type: 'string' } } });
lotSchema.set('autoIndex', false);

module.exports = mongoose.models.AuctionLot || mongoose.model('AuctionLot', lotSchema);
