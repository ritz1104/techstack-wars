'use strict';

const { User, Team } = require('../models');
const batchService = require('./batch.service');
const ApiError = require('../utils/ApiError');
const generateInviteCode = require('../utils/generateInviteCode');
const roles = require('../constants/roles');

async function createTeam({ name, email, passwordHash, teamName, batchId }) {
  if (await User.findOne({ email })) throw new ApiError(409, 'An account with this email already exists.');
  const batch = batchId ? await batchService.getById(batchId) : await batchService.getDefaultBatch();
  if (['completed', 'archived'].includes(batch.status)) throw new ApiError(400, 'This batch cannot accept new teams.');
  let code = generateInviteCode();
  while (await Team.findOne({ inviteCode: code })) code = generateInviteCode();
  const team = await Team.create({ name: teamName, inviteCode: code, batch: batch._id, startingCredits: batch.startingCredits });
  try {
    const user = await User.create({ name, email, passwordHash, role: roles.LEADER, team: team._id });
    team.leader = user._id;
    team.members.push(user._id);
    await team.save();
    return { user, team };
  } catch (error) {
    await Team.findByIdAndDelete(team._id);
    throw error;
  }
}

async function joinTeam({ name, email, passwordHash, inviteCode }) {
  if (await User.findOne({ email })) throw new ApiError(409, 'An account with this email already exists.');
  const team = await Team.findOne({ inviteCode }).populate('batch');
  if (!team) throw new ApiError(404, 'That team code was not found.');
  if (!team.batch || ['completed', 'archived'].includes(team.batch.status)) throw new ApiError(400, 'This team is not accepting new members.');
  if (team.members.length >= 5) throw new ApiError(400, 'This team already has 5 members.');
  const user = await User.create({ name, email, passwordHash, role: roles.MEMBER, team: team._id });
  // Atomic seat claim: only succeeds while the team has fewer than 5 members, so two
  // students joining in the same instant can never push a team to 6.
  const updated = await Team.findOneAndUpdate({ _id: team._id, 'members.4': { $exists: false } }, { $push: { members: user._id } }, { new: true });
  if (!updated) {
    await User.deleteOne({ _id: user._id });
    throw new ApiError(400, 'This team already has 5 members.');
  }
  return { user, team: updated };
}

async function getTeamBalance(teamId, excludeLotId = null, session = null) {
  const { AuctionLot } = require('../models');
  const teamQuery = Team.findById(teamId);
  if (session) teamQuery.session(session);
  const team = await teamQuery;
  if (!team) return { team: null, available: 0, reserved: 0 };
  const query = { status: 'open', currentLeaderTeam: team._id };
  if (excludeLotId) query._id = { $ne: excludeLotId };
  const lotsQuery = AuctionLot.find(query).select('currentBid type minimumBuy');
  if (session) lotsQuery.session(session);
  const lots = await lotsQuery;
  const reservedBids = lots.reduce((sum, lot) => sum + lot.currentBid, 0);
  const activeProjectMinimums = lots.reduce((sum, lot) => sum + (lot.type === 'project' ? lot.minimumBuy : 0), 0);
  const reserved = reservedBids + activeProjectMinimums + team.projectReserve;
  return { team, reserved, available: Math.max(0, team.startingCredits - team.spent - reserved) };
}

module.exports = { createTeam, joinTeam, getTeamBalance };
