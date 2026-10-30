'use strict';

const { User } = require('../models');
const { getTeamBalance } = require('./team.service');

async function currentUser(userId) {
  const user = await User.findById(userId).populate('team');
  let team = null;
  if (user?.team) {
    const balance = await getTeamBalance(user.team._id);
    team = { id: user.team._id, name: user.team.name, inviteCode: user.team.inviteCode, startingCredits: user.team.startingCredits, spent: user.team.spent, projectReserve: user.team.projectReserve, available: balance.available, members: await User.find({ team: user.team._id }).select('name email role') };
  }
  return { user, team };
}

module.exports = { currentUser };
