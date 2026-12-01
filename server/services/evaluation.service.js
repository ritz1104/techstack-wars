'use strict';

const { Batch, Submission, JudgeAssignment, Evaluation, User } = require('../models');
const ApiError = require('../utils/ApiError');

const limits = { relevance: 25, functionality: 20, technical: 20, ux: 15, originality: 10, presentation: 10 };
function scoreValues(scores) {
  const result = {};
  for (const [key, max] of Object.entries(limits)) {
    const value = Number(scores?.[key]);
    if (!Number.isInteger(value) || value < 0 || value > max) throw new ApiError(400, `${key} score must be an integer from 0 to ${max}.`);
    result[key] = value;
  }
  return result;
}
async function assign({ batchId, submissionId, judgeId }) {
  const [batch, submission, judge] = await Promise.all([Batch.findById(batchId), Submission.findOne({ _id: submissionId, batch: batchId }), User.findById(judgeId)]);
  if (!batch || !submission) throw new ApiError(404, 'Batch or submission not found.');
  if (!judge || judge.role !== 'judge') throw new ApiError(400, 'The selected user is not a judge.');
  return JudgeAssignment.findOneAndUpdate({ batch: batchId, submission: submissionId, judge: judgeId }, { $setOnInsert: { batch: batchId, submission: submissionId, judge: judgeId } }, { upsert: true, new: true });
}
async function assigned(judgeId, batchId) {
  return JudgeAssignment.find({ judge: judgeId, ...(batchId ? { batch: batchId } : {}) }).populate({ path: 'submission', populate: [{ path: 'team', select: 'name' }, { path: 'problemStatement', select: 'title description' }] });
}
async function save({ judgeId, assignmentId, scores, feedback, submit }) {
  const assignment = await JudgeAssignment.findOne({ _id: assignmentId, judge: judgeId });
  if (!assignment) throw new ApiError(404, 'Judge assignment not found.');
  const values = scoreValues(scores);
  const total = Object.values(values).reduce((sum, value) => sum + value, 0);
  const evaluation = await Evaluation.findOneAndUpdate(
    { submission: assignment.submission, judge: judgeId },
    { $set: { batch: assignment.batch, scores: values, total, feedback: String(feedback || '').trim(), status: submit ? 'submitted' : 'draft', submittedAt: submit ? new Date() : null } },
    { upsert: true, new: true, runValidators: true }
  );
  if (submit) await JudgeAssignment.updateOne({ _id: assignment._id }, { $set: { status: 'completed' } });
  return evaluation;
}
async function leaderboard(batchId) {
  return Evaluation.aggregate([
    { $match: { batch: batchId, status: 'submitted' } },
    { $group: { _id: '$submission', finalScore: { $avg: '$total' }, judgeCount: { $sum: 1 } } },
    { $sort: { finalScore: -1, judgeCount: -1, _id: 1 } },
    { $lookup: { from: 'submissions', localField: '_id', foreignField: '_id', as: 'submission' } },
    { $unwind: '$submission' }
  ]);
}
module.exports = { assign, assigned, save, leaderboard };
