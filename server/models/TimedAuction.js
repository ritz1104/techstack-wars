'use strict';

const mongoose = require('mongoose');

const timedAuctionSchema = new mongoose.Schema({
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
  sequence: { type: mongoose.Schema.Types.ObjectId, ref: 'AuctionSequence', default: null, index: true },
  sequenceNumber: { type: Number, min: 1 },
  lot: { type: mongoose.Schema.Types.ObjectId, ref: 'AuctionLot', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  category: { type: String, enum: ['project', 'technology', 'resource', 'powerup'], required: true },
  state: { type: String, enum: ['scheduled', 'active', 'paused', 'finalizing', 'sold', 'unsold', 'cancelled'], default: 'scheduled', index: true },
  durationSeconds: { type: Number, required: true, min: 5, max: 86400 },
  minimumIncrement: { type: Number, required: true, min: 1 },
  startingBid: { type: Number, required: true, min: 0 },
  eligibleTeams: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Team' }],
  transitionDelaySeconds: { type: Number, min: 0, max: 86400, default: 0 },
  autoStartNext: { type: Boolean, default: false },
  canPause: { type: Boolean, default: true },
  startsAt: Date,
  deadline: Date,
  pausedAt: Date,
  remainingMilliseconds: { type: Number, min: 0 },
  closedAt: Date,
  winningTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
  winningBid: { type: Number, default: 0 },
  finalizedAt: Date,
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

timedAuctionSchema.index({ batch: 1, state: 1, deadline: 1 });
timedAuctionSchema.index({ lot: 1, state: 1 });
timedAuctionSchema.index({ sequence: 1, sequenceNumber: 1 }, { unique: true, partialFilterExpression: { sequence: { $type: 'objectId' } } });

module.exports = mongoose.models.TimedAuction || mongoose.model('TimedAuction', timedAuctionSchema);
