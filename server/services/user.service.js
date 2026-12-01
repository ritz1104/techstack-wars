'use strict';

const { User, Team } = require('../models');
const { getTeamBalance } = require('./team.service');
const { cached } = require('../utils/microCache');

// Accepts either a user id or the user document already loaded by the auth middleware.
// Team money fields are always re-read here (shared by teammates, cleared on every write)
// because the auth middleware's copy of the user is only trusted for identity.
async function currentUser(userOrId) {
  const user = userOrId?.team !== undefined && userOrId?._id
    ? userOrId
    : await User.findById(userOrId).populate({ path: 'team', populate: { path: 'batch' } });
  let team = null;
  const teamId = user?.team ? String(user.team._id || user.team) : null;
  if (teamId) {
    const { TechPack } = require('../models');
    const [fresh, balance, members, pack] = await Promise.all([
      cached(`team:${teamId}`, () => Team.findById(teamId).populate('batch')),
      cached(`balance:${teamId}`, () => getTeamBalance(teamId)),
      cached(`members:${teamId}`, () => User.find({ team: teamId }).select('name email role'), 30000),
      cached(`pack:${teamId}`, () => TechPack.findOne({ team: teamId }).select('requiredPurchasedAt'))
    ]);
    if (fresh) team = { id: fresh._id, name: fresh.name, inviteCode: fresh.inviteCode, startingCredits: fresh.startingCredits, spent: fresh.spent, projectReserve: fresh.projectReserve, available: balance.available, batch: fresh.batch, members, projectLot: fresh.projectLot || null, techPackDue: Boolean(fresh.projectLot) && !pack?.requiredPurchasedAt };
  }
  return { user, team };
}

module.exports = { currentUser };
