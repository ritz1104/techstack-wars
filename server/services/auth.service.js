'use strict';

const bcrypt = require('bcryptjs');
const { User } = require('../models');
const ApiError = require('../utils/ApiError');
const { signToken } = require('../utils/jwt');
const teamService = require('./team.service');

// 10 rounds is still strong and ~4x faster than 12, which matters when 50 students sign up at once.
const BCRYPT_ROUNDS = Math.min(14, Math.max(10, Number(process.env.BCRYPT_ROUNDS || 10)));

function safeUser(user) {
  return { id: user._id, name: user.name, email: user.email, role: user.role, team: user.team ? user.team._id || user.team : null };
}

function teamSummary(team) {
  return team ? { id: team._id, name: team.name, inviteCode: team.inviteCode, startingCredits: team.startingCredits, spent: team.spent, batch: team.batch?._id || team.batch || null, batchName: team.batch?.name || null } : null;
}

async function resolveBatchId({ batchId, batchCode }) {
  const code = String(batchCode || '').trim().toUpperCase();
  if (!code) return batchId;
  const { Batch } = require('../models');
  const batch = await Batch.findOne({ code });
  if (!batch) throw new ApiError(404, `Batch code ${code} was not found. Ask your instructor for the correct code.`);
  return batch._id;
}

async function registerTeam({ name, email, password, teamName, batchId, batchCode }) {
  batchId = await resolveBatchId({ batchId, batchCode });
  const result = await teamService.createTeam({
    name: String(name).trim(),
    email: String(email).toLowerCase().trim(),
    passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
    teamName: String(teamName).trim(),
    batchId
  });
  return { token: signToken(result.user), user: { ...safeUser(result.user), team: result.team._id }, team: teamSummary(result.team) };
}

async function joinTeam({ name, email, password, inviteCode }) {
  const result = await teamService.joinTeam({
    name: String(name).trim(),
    email: String(email).toLowerCase().trim(),
    passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
    inviteCode: String(inviteCode).trim().toUpperCase()
  });
  return { token: signToken(result.user), user: { ...safeUser(result.user), team: result.team._id }, team: teamSummary(result.team) };
}

async function login({ email, password }) {
  const user = await User.findOne({ email: String(email || '').toLowerCase().trim() }).select('+passwordHash').populate({ path: 'team', populate: { path: 'batch' } });
  if (!user || !(await bcrypt.compare(String(password || ''), user.passwordHash))) throw new ApiError(401, 'Email or password is incorrect.');
  return { token: signToken(user), user: safeUser(user), team: teamSummary(user.team) };
}

module.exports = { registerTeam, joinTeam, login, safeUser, teamSummary };
