'use strict';

const bcrypt = require('bcryptjs');
const { User } = require('../models');
const ApiError = require('../utils/ApiError');
const { signToken } = require('../utils/jwt');
const teamService = require('./team.service');

function safeUser(user) {
  return { id: user._id, name: user.name, email: user.email, role: user.role, team: user.team ? user.team._id || user.team : null };
}

function teamSummary(team) {
  return team ? { id: team._id, name: team.name, inviteCode: team.inviteCode, startingCredits: team.startingCredits, spent: team.spent } : null;
}

async function registerTeam({ name, email, password, teamName }) {
  const result = await teamService.createTeam({
    name: String(name).trim(),
    email: String(email).toLowerCase().trim(),
    passwordHash: await bcrypt.hash(password, 12),
    teamName: String(teamName).trim()
  });
  return { token: signToken(result.user), user: { ...safeUser(result.user), team: result.team._id }, team: teamSummary(result.team) };
}

async function joinTeam({ name, email, password, inviteCode }) {
  const result = await teamService.joinTeam({
    name: String(name).trim(),
    email: String(email).toLowerCase().trim(),
    passwordHash: await bcrypt.hash(password, 12),
    inviteCode: String(inviteCode).trim().toUpperCase()
  });
  return { token: signToken(result.user), user: { ...safeUser(result.user), team: result.team._id }, team: teamSummary(result.team) };
}

async function login({ email, password }) {
  const user = await User.findOne({ email: String(email || '').toLowerCase().trim() }).select('+passwordHash').populate('team');
  if (!user || !(await bcrypt.compare(String(password || ''), user.passwordHash))) throw new ApiError(401, 'Email or password is incorrect.');
  return { token: signToken(user), user: safeUser(user), team: teamSummary(user.team) };
}

module.exports = { registerTeam, joinTeam, login, safeUser, teamSummary };
