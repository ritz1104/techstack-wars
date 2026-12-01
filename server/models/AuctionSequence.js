'use strict';

const mongoose = require('mongoose');

const resultSchema = new mongoose.Schema({
  sequenceNumber: { type: Number, required: true },
  lot: { type: mongoose.Schema.Types.ObjectId, ref: 'AuctionLot', required: true },
  auction: { type: mongoose.Schema.Types.ObjectId, ref: 'TimedAuction', required: true },
  status: { type: String, enum: ['sold', 'unsold'], required: true },
  winningTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
  winningBid: { type: Number, default: 0 },
  finalizedAt: { type: Date, required: true }
}, { _id: false });

const sequenceSchema = new mongoose.Schema({
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true },
  status: { type: String, enum: ['draft', 'active', 'paused', 'cancelled', 'completed'], default: 'draft', index: true },
  durationSeconds: { type: Number, required: true, min: 5, max: 86400, default: 120 },
  transitionDelaySeconds: { type: Number, min: 0, max: 86400, default: 5 },
  startingBid: { type: Number, min: 0, required: true, default: 10 },
  minimumIncrement: { type: Number, min: 1, required: true, default: 5 },
  repeatUnsold: { type: Boolean, default: false },
  pauseOnException: { type: Boolean, default: true },
  pauseCurrentAuction: { type: Boolean, default: true },
  oneProjectPerTeam: { type: Boolean, default: true },
  lotOrder: [{ type: mongoose.Schema.Types.ObjectId, ref: 'AuctionLot' }],
  requeuedLots: [{ type: mongoose.Schema.Types.ObjectId, ref: 'AuctionLot' }],
  currentIndex: { type: Number, default: -1 },
  currentAuction: { type: mongoose.Schema.Types.ObjectId, ref: 'TimedAuction', default: null },
  nextStartAt: Date,
  completedResults: { type: [resultSchema], default: [] },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  startedAt: Date,
  completedAt: Date,
  cancelledAt: Date,
  pausedAt: Date
}, { timestamps: true });

sequenceSchema.index({ batch: 1, status: 1 });
sequenceSchema.index({ batch: 1 }, { unique: true });

module.exports = mongoose.models.AuctionSequence || mongoose.model('AuctionSequence', sequenceSchema);
