'use strict';

const mongoose = require('mongoose');

const lotSchema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true, index: true },
  title: { type: String, required: true },
  type: { type: String, enum: ['project', 'technology', 'resource', 'powerup'], required: true },
  category: String,
  difficulty: String,
  openingBid: { type: Number, required: true },
  currentBid: { type: Number, default: 0 },
  minimumBuy: { type: Number, default: 0 },
  description: String,
  users: [String],
  mvp: [String],
  flow: String,
  hardPart: String,
  demoScript: String,
  techItems: [{ name: String, price: Number, need: String }],
  included: String,
  status: { type: String, enum: ['open', 'closed'], default: 'open', index: true },
  currentLeaderTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null, index: true },
  currentLeaderUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  winningTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
  winningBid: { type: Number, default: 0 },
  order: { type: Number, default: 0 }
}, { timestamps: true });

module.exports = mongoose.models.AuctionLot || mongoose.model('AuctionLot', lotSchema);
