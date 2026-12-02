'use strict';

const mongoose = require('mongoose');

const batchSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  code: { type: String, required: true, unique: true, trim: true, uppercase: true, index: true, maxlength: 30 },
  status: { type: String, enum: ['draft', 'active', 'completed', 'archived'], default: 'draft', index: true },
  startingCredits: { type: Number, required: true, min: 0, default: 100 },
  description: { type: String, trim: true, maxlength: 500, default: '' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  phase: {
    type: String,
    enum: ['registration', 'registration_closed', 'problem_auction', 'resource_auction', 'build_sprint', 'submission_closed', 'judging', 'results_published', 'completed'],
    default: 'registration',
    index: true
  },
  registrationStartsAt: Date,
  registrationDeadline: Date,
  buildSprintStartsAt: Date,
  buildSprintDeadline: Date,
  submissionDeadline: Date,
  judgingDeadline: Date,
  resultsPublishedAt: Date,
  allowLateSubmissions: { type: Boolean, default: false },
  // Admin override: open resource/tech buying and the pack store before every problem statement is sold.
  resourcesUnlocked: { type: Boolean, default: false },
  autoAdvancePhase: { type: Boolean, default: false }
}, { timestamps: true });

module.exports = mongoose.models.Batch || mongoose.model('Batch', batchSchema);
