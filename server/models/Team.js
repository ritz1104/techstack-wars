'use strict';

const mongoose = require('mongoose');

const teamSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', default: null, index: true },
  inviteCode: { type: String, required: true, unique: true, index: true },
  leader: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  startingCredits: { type: Number, default: 100 },
  spent: { type: Number, default: 0 },
  projectLot: { type: mongoose.Schema.Types.ObjectId, ref: 'AuctionLot', default: null },
  projectReserve: { type: Number, default: 0 },
  bidRevision: { type: Number, default: 0 }
}, { timestamps: true });

module.exports = mongoose.models.Team || mongoose.model('Team', teamSchema);
