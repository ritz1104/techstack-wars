'use strict';

const { User, Team } = require('../models');
const ApiError = require('../utils/ApiError');
const generateInviteCode = require('../utils/generateInviteCode');
const roles = require('../constants/roles');

async function createTeam({ name, email, passwordHash, teamName }) {
  if (await User.findOne({ email })) throw new ApiError(409, 'An account with this email already exists.');
  let code = generateInviteCode();
  while (await Team.findOne({ inviteCode: code })) code = generateInviteCode();
  const team = await Team.create({ name: teamName, inviteCode: code });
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
  const team = await Team.findOne({ inviteCode });
  if (!team) throw new ApiError(404, 'That team code was not found.');
  if (team.members.length >= 5) throw new ApiError(400, 'This team already has 5 members.');
  const user = await User.create({ name, email, passwordHash, role: roles.MEMBER, team: team._id });
  team.members.push(user._id);
  await team.save();
  return { user, team };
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
