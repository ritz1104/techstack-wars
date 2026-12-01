'use strict';

const mongoose = require('mongoose');

const revisionSchema = new mongoose.Schema({
  version: { type: Number, required: true },
  snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
  savedAt: { type: Date, default: Date.now },
  finalized: { type: Boolean, default: false }
}, { _id: false });

const submissionSchema = new mongoose.Schema({
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
  team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true, index: true },
  problemStatement: { type: mongoose.Schema.Types.ObjectId, ref: 'AuctionLot', required: true },
  projectName: { type: String, trim: true, maxlength: 160, default: '' },
  projectDescription: { type: String, trim: true, maxlength: 5000, default: '' },
  githubUrl: { type: String, trim: true, maxlength: 500, default: '' },
  deployedUrl: { type: String, trim: true, maxlength: 500, default: '' },
  demoVideoUrl: { type: String, trim: true, maxlength: 500, default: '' },
  documentationUrl: { type: String, trim: true, maxlength: 500, default: '' },
  techStack: [{ type: String, trim: true, maxlength: 80 }],
  knownLimitations: { type: String, trim: true, maxlength: 3000, default: '' },
  aiUsageDisclosure: { type: String, trim: true, maxlength: 2000, default: '' },
  packsUsed: [{ name: String, category: String }],  // snapshot of purchased packs at final submission
  packsConfirmed: { type: Boolean, default: false },
  status: { type: String, enum: ['draft', 'submitted', 'late', 'under_review', 'evaluated'], default: 'draft', index: true },
  finalSubmittedAt: Date,
  revisions: { type: [revisionSchema], default: [] }
}, { timestamps: true });

submissionSchema.index({ batch: 1, team: 1 }, { unique: true });

module.exports = mongoose.models.Submission || mongoose.model('Submission', submissionSchema);
