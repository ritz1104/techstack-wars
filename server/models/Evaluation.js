'use strict';

const mongoose = require('mongoose');

const evaluationSchema = new mongoose.Schema({
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
  submission: { type: mongoose.Schema.Types.ObjectId, ref: 'Submission', required: true },
  judge: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  scores: {
    relevance: { type: Number, min: 0, max: 25, required: true },
    functionality: { type: Number, min: 0, max: 20, required: true },
    technical: { type: Number, min: 0, max: 20, required: true },
    ux: { type: Number, min: 0, max: 15, required: true },
    originality: { type: Number, min: 0, max: 10, required: true },
    presentation: { type: Number, min: 0, max: 10, required: true }
  },
  total: { type: Number, min: 0, max: 100, required: true },
  feedback: { type: String, trim: true, maxlength: 5000, default: '' },
  status: { type: String, enum: ['draft', 'submitted'], default: 'draft' },
  submittedAt: Date
}, { timestamps: true });

evaluationSchema.index({ submission: 1, judge: 1 }, { unique: true });

module.exports = mongoose.models.Evaluation || mongoose.model('Evaluation', evaluationSchema);
