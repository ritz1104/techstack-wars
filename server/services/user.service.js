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
    const [fresh, balance, members] = await Promise.all([
      cached(`team:${teamId}`, () => Team.findById(teamId).populate('batch')),
      cached(`balance:${teamId}`, () => getTeamBalance(teamId)),
      cached(`members:${teamId}`, () => User.find({ team: teamId }).select('name email role'), 30000)
    ]);
    // Required pack categories this team still has to buy (shared per batch).
    let packsMissing = [];
    if (fresh?.projectLot && fresh.batch) {
      const batchId = String(fresh.batch._id || fresh.batch);
      const missing = await cached(`packsMissing:${batchId}`, () => require('./packStore.service').missingTeams(batchId));
      packsMissing = missing.find(t => String(t._id) === teamId)?.missing || [];
    }
    if (fresh) team = { id: fresh._id, name: fresh.name, inviteCode: fresh.inviteCode, startingCredits: fresh.startingCredits, spent: fresh.spent, projectReserve: fresh.projectReserve, available: balance.available, batch: fresh.batch, members, projectLot: fresh.projectLot || null, packsMissing };
  }
  return { user, team };
}

module.exports = { currentUser };
