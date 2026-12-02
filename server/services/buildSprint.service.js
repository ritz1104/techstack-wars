'use strict';

const mongoose = require('mongoose');
const { Batch, Team, AuctionLot, AuctionSequence, Submission, ResourceAllocation, User } = require('../models');
const ApiError = require('../utils/ApiError');

// Build sprint = the phase after the auction where teams build the problem statement they won.
// The admin starts it with a duration; the server owns the clock and closes it automatically.
// Submission window = sprint deadline + a short grace period to lock final links.

const PRE_SPRINT_PHASES = ['registration', 'registration_closed', 'problem_auction', 'resource_auction'];

function minutes(value, name, min, max) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) throw new ApiError(400, `${name} must be a whole number of minutes between ${min} and ${max}.`);
  return parsed;
}

async function loadBatch(batchId) {
  if (!mongoose.isValidObjectId(batchId)) throw new ApiError(400, 'Invalid batch ID.');
  const batch = await Batch.findById(batchId);
  if (!batch) throw new ApiError(404, 'Batch not found.');
  return batch;
}

async function start(batchId, { durationMinutes = 180, graceMinutes = 10, override = false, autoBuyPacks = false } = {}) {
  const batch = await loadBatch(batchId);
  if (batch.status !== 'active') throw new ApiError(400, 'Activate the batch before starting the build sprint.');
  if (batch.phase === 'build_sprint') throw new ApiError(409, 'The build sprint is already running.');
  if (!PRE_SPRINT_PHASES.includes(batch.phase)) throw new ApiError(400, `The build sprint has already finished for this batch (phase: ${batch.phase}).`);
  const sequence = await AuctionSequence.findOne({ batch: batch._id }).select('status');
  if (sequence && ['active', 'paused'].includes(sequence.status)) throw new ApiError(400, 'The problem auction is still running. Let it finish (or cancel it) before starting the build sprint.');
  const duration = minutes(durationMinutes, 'Sprint duration', 5, 10080);
  const grace = minutes(graceMinutes, 'Submission grace period', 0, 240);
  const withoutProject = await Team.find({ batch: batch._id, projectLot: null }).select('name');
  if (withoutProject.length && !override) {
    const error = new ApiError(409, `${withoutProject.length} team(s) have no problem statement: ${withoutProject.map(team => team.name).join(', ')}. Start anyway?`);
    error.needsOverride = 'teams';
    throw error;
  }
  // Compulsory packs: every team that won a problem statement must own a pack in each required category.
  const store = require('./packStore.service');
  const describe = teams => teams.map(t => `${t.name} (${t.missing.join(', ')})`).join('; ');
  let unpaid = await store.missingTeams(batch._id);
  if (unpaid.length && autoBuyPacks) {
    await store.autoBuyMissing(batch._id);
    unpaid = await store.missingTeams(batch._id);
    if (unpaid.length) throw new ApiError(400, `Could not complete the required packs for: ${describe(unpaid)}. Check credits and stock, or add packs to those categories.`);
  }
  if (unpaid.length) {
    const error = new ApiError(409, `${unpaid.length} team(s) are missing required packs: ${describe(unpaid)}. Buy the cheapest available pack for them automatically and start?`);
    error.needsOverride = 'packs';
    throw error;
  }
  const now = new Date();
  const deadline = new Date(now.getTime() + duration * 60000);
  batch.phase = 'build_sprint';
  batch.buildSprintStartsAt = now;
  batch.buildSprintDeadline = deadline;
  batch.submissionDeadline = new Date(deadline.getTime() + grace * 60000);
  await batch.save();
  return batch;
}

async function extend(batchId, { minutes: extra = 15 } = {}) {
  const batch = await loadBatch(batchId);
  if (!['build_sprint', 'submission_closed'].includes(batch.phase)) throw new ApiError(400, 'There is no build sprint to extend.');
  const add = minutes(extra, 'Extension', 1, 1440) * 60000;
  const now = Date.now();
  // Extending after the sprint auto-closed reopens it from "now".
  const base = Math.max(now, batch.buildSprintDeadline?.getTime() || now);
  const grace = Math.max(0, (batch.submissionDeadline?.getTime() || base) - (batch.buildSprintDeadline?.getTime() || base));
  batch.buildSprintDeadline = new Date(base + add);
  batch.submissionDeadline = new Date(base + add + grace);
  batch.phase = 'build_sprint';
  await batch.save();
  return batch;
}

async function end(batchId) {
  const batch = await loadBatch(batchId);
  if (batch.phase !== 'build_sprint') throw new ApiError(400, 'The build sprint is not running.');
  const now = Date.now();
  const grace = Math.max(0, (batch.submissionDeadline?.getTime() || now) - (batch.buildSprintDeadline?.getTime() || now));
  batch.buildSprintDeadline = new Date(now);
  batch.submissionDeadline = new Date(now + grace);
  batch.phase = 'submission_closed';
  await batch.save();
  return batch;
}

// Called by the server clock. Returns how many batches changed so a live update can be pushed.
async function tick(now = new Date()) {
  const result = await Batch.updateMany({ phase: 'build_sprint', buildSprintDeadline: { $lte: now } }, { $set: { phase: 'submission_closed' } });
  return result.modifiedCount || 0;
}

function batchView(batch) {
  return { id: batch._id, name: batch.name, code: batch.code, phase: batch.phase, buildSprintStartsAt: batch.buildSprintStartsAt, buildSprintDeadline: batch.buildSprintDeadline, submissionDeadline: batch.submissionDeadline, allowLateSubmissions: batch.allowLateSubmissions };
}

async function resourcesFor(team) {
  // Auction extras the team won (packs bought in the store are listed by the store itself).
  const { ExtraPurchase } = require('../models');
  const [lots, allocations, purchases] = await Promise.all([
    AuctionLot.find({ batch: team.batch, winningTeam: team._id, type: { $ne: 'project' } }).select('title type category description included contents accessUrl accessInstructions winningBid'),
    ResourceAllocation.find({ team: team._id, status: 'allocated' }).populate('resource', 'name category description usageLimits documentationUrl activationInstructions'),
    ExtraPurchase.find({ team: team._id }).populate('lot', 'title type category description included contents accessUrl accessInstructions')
  ]);
  return [
    ...purchases.filter(p => p.lot).map(p => ({ id: p._id, name: p.lot.title, type: p.lot.type, category: p.lot.category, description: p.lot.included || p.lot.description, contents: p.lot.contents, documentationUrl: p.lot.accessUrl, activationInstructions: p.lot.accessInstructions, price: p.price })),
    ...lots.map(lot => ({ id: lot._id, name: lot.title, type: lot.type, category: lot.category, description: lot.included || lot.description, contents: lot.contents, documentationUrl: lot.accessUrl, activationInstructions: lot.accessInstructions, price: lot.winningBid })),
    ...allocations.filter(a => a.resource).map(a => ({ id: a._id, name: a.resource.name, type: 'resource', category: a.resource.category, description: a.resource.description, usageLimits: a.resource.usageLimits, documentationUrl: a.resource.documentationUrl, activationInstructions: a.resource.activationInstructions, price: a.finalizedBid }))
  ];
}

// Everything a team needs while building: the challenge they won, what they bought, the clock, and their submission.
async function workspace(teamId) {
  const team = await Team.findById(teamId).populate('batch').populate('projectLot');
  if (!team) throw new ApiError(400, 'Your account is not linked to a team.');
  const store = require('./packStore.service');
  const [resources, submission, members, packStore] = await Promise.all([
    resourcesFor(team),
    Submission.findOne({ batch: team.batch?._id, team: team._id }).select('-revisions'),
    User.find({ team: team._id }).select('name role'),
    store.storeFor(team._id)
  ]);
  const lot = team.projectLot;
  return {
    batch: team.batch ? batchView(team.batch) : null,
    team: { id: team._id, name: team.name, members },
    project: lot ? { id: lot._id, title: lot.title, problemStatementId: lot.problemStatementId, category: lot.category, difficulty: lot.difficulty, description: lot.description, users: lot.users, mvp: lot.mvp, flow: lot.flow, hardPart: lot.hardPart, demoScript: lot.demoScript, techItems: lot.techItems, minimumBuy: lot.minimumBuy, winningBid: lot.winningBid, organization: lot.organization, sourceUrl: lot.sourceUrl } : null,
    resources,
    store: packStore,
    submission
  };
}

// Admin overview: one row per team with their challenge and submission progress.
async function progress(batchId) {
  const batch = await loadBatch(batchId);
  const { PackPurchase } = require('../models');
  const [missingList, purchases] = await Promise.all([require('./packStore.service').missingTeams(batch._id), PackPurchase.find({ batch: batch._id }).select('team name price auto')]);
  const missingByTeam = new Map(missingList.map(t => [String(t._id), t.missing]));
  const [teams, submissions, sequence] = await Promise.all([
    Team.find({ batch: batch._id }).populate('projectLot', 'title problemStatementId').populate('leader', 'name').sort({ name: 1 }),
    Submission.find({ batch: batch._id }).select('-revisions'),
    AuctionSequence.findOne({ batch: batch._id }).select('status')
  ]);
  const byTeam = new Map(submissions.map(s => [String(s.team), s]));
  return {
    batch: batchView(batch),
    auctionStatus: sequence?.status || 'not_configured',
    teams: teams.map(team => {
      const s = byTeam.get(String(team._id));
      return {
        id: team._id, name: team.name, leader: team.leader?.name || '—', members: team.members.length,
        project: team.projectLot ? `${team.projectLot.title}` : null,
        packs: team.projectLot ? (() => { const mine = purchases.filter(p => String(p.team) === String(team._id)); return { missing: missingByTeam.get(String(team._id)) || [], names: mine.map(p => `${p.name}${p.auto ? ' (auto)' : ''}`), total: mine.reduce((s, p) => s + p.price, 0) }; })() : null,
        submission: s ? { status: s.status, packsUsed: s.packsUsed, projectName: s.projectName, githubUrl: s.githubUrl, deployedUrl: s.deployedUrl, demoVideoUrl: s.demoVideoUrl, updatedAt: s.updatedAt, finalSubmittedAt: s.finalSubmittedAt } : null
      };
    })
  };
}

module.exports = { start, extend, end, tick, workspace, progress, PRE_SPRINT_PHASES };
