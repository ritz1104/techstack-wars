'use strict';

const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
  submission: { type: mongoose.Schema.Types.ObjectId, ref: 'Submission', required: true },
  judge: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  status: { type: String, enum: ['assigned', 'completed'], default: 'assigned' }
}, { timestamps: true });

schema.index({ submission: 1, judge: 1 }, { unique: true });

module.exports = mongoose.models.JudgeAssignment || mongoose.model('JudgeAssignment', schema);
