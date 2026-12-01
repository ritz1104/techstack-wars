'use strict';

const { Batch, Team, AuctionLot, Submission } = require('../models');
const ApiError = require('../utils/ApiError');

const urlFields = ['githubUrl', 'deployedUrl', 'demoVideoUrl', 'documentationUrl'];
function validUrl(value) {
  if (!value) return true;
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol); } catch { return false; }
}

function snapshot(data) {
  return {
    projectName: String(data.projectName || '').trim(),
    projectDescription: String(data.projectDescription || '').trim(),
    githubUrl: String(data.githubUrl || '').trim(),
    deployedUrl: String(data.deployedUrl || '').trim(),
    demoVideoUrl: String(data.demoVideoUrl || '').trim(),
    documentationUrl: String(data.documentationUrl || '').trim(),
    techStack: Array.isArray(data.techStack) ? data.techStack.map(String).map(item => item.trim()).filter(Boolean) : [],
    knownLimitations: String(data.knownLimitations || '').trim(),
    aiUsageDisclosure: String(data.aiUsageDisclosure || '').trim()
  };
}

async function getTeam(userId) {
  const team = await Team.findOne({ $or: [{ leader: userId }, { members: userId }] }).populate('batch');
  if (!team) throw new ApiError(400, 'Your account is not linked to a team.');
  return team;
}

async function saveDraft(userId, data) {
  const team = await getTeam(userId);
  if (!team.batch || team.batch.phase !== 'build_sprint') throw new ApiError(400, 'Drafts are only available during the build sprint.');
  if (team.batch.buildSprintDeadline && new Date() > team.batch.buildSprintDeadline) throw new ApiError(400, 'The build sprint has ended. Submit your final links before the submission deadline.');
  const lot = await AuctionLot.findOne({ _id: team.projectLot, batch: team.batch._id, type: 'project', winningTeam: team._id });
  if (!lot) throw new ApiError(400, 'Your team does not have an official problem statement allocation.');
  const values = snapshot(data);
  for (const field of urlFields) if (!validUrl(values[field])) throw new ApiError(400, `${field} must be a valid HTTP or HTTPS URL.`);
  const submission = await Submission.findOneAndUpdate(
    { batch: team.batch._id, team: team._id },
    { $set: { ...values, problemStatement: lot._id }, $setOnInsert: { batch: team.batch._id, team: team._id, revisions: [] } },
    { new: true, upsert: true, runValidators: true }
  );
  submission.revisions.push({ version: submission.revisions.length + 1, snapshot: values, finalized: false });
  await submission.save();
  return submission;
}

async function finalize(userId, data) {
  const team = await getTeam(userId);
  const batch = team.batch;
  if (!['build_sprint', 'submission_closed'].includes(batch.phase)) throw new ApiError(400, 'Submissions are not open in the current competition phase.');
  if (batch.submissionDeadline && new Date() > batch.submissionDeadline && !batch.allowLateSubmissions) throw new ApiError(400, 'The submission deadline has passed.');
  const values = snapshot(data);
  for (const field of urlFields) if (!validUrl(values[field])) throw new ApiError(400, `${field} must be a valid HTTP or HTTPS URL.`);
  if (!values.projectName || !values.projectDescription || !values.githubUrl) throw new ApiError(400, 'Project name, description, and GitHub URL are required.');
  const lot = await AuctionLot.findOne({ _id: team.projectLot, batch: batch._id, type: 'project', winningTeam: team._id });
  if (!lot) throw new ApiError(400, 'Your team does not have an official problem statement allocation.');
  const submission = await Submission.findOne({ batch: batch._id, team: team._id });
  if (submission?.finalSubmittedAt) throw new ApiError(409, 'Your final submission is already locked.');
  // Teams build with the packs they bought: the lead confirms it, and the packs are recorded for judges.
  const { PackPurchase } = require('../models');
  const packs = await PackPurchase.find({ team: team._id }).select('name category');
  if (packs.length && data.packsConfirmed !== true) throw new ApiError(400, 'Confirm that your project is built with the packs your team bought.');
  const packsUsed = packs.map(p => ({ name: p.name, category: p.category }));
  const now = new Date();
  const status = batch.submissionDeadline && now > batch.submissionDeadline ? 'late' : 'submitted';
  const result = await Submission.findOneAndUpdate(
    { batch: batch._id, team: team._id, finalSubmittedAt: null },
    { $set: { ...values, problemStatement: lot._id, status, finalSubmittedAt: now, packsUsed, packsConfirmed: packs.length > 0 }, $push: { revisions: { version: (submission?.revisions.length || 0) + 1, snapshot: values, savedAt: now, finalized: true } } },
    { new: true, upsert: true, runValidators: true }
  );
  return result;
}

async function listForAdmin(batchId) {
  return Submission.find({ batch: batchId }).populate('team', 'name').populate('problemStatement', 'title problemStatementId').sort({ finalSubmittedAt: 1 });
}

async function getMine(userId) {
  const team = await getTeam(userId);
  return Submission.findOne({ batch: team.batch?._id, team: team._id }).populate('problemStatement', 'title description problemStatementId');
}

module.exports = { saveDraft, finalize, listForAdmin, getMine };
