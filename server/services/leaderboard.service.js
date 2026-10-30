'use strict';

const { Team, AuctionLot, Bid } = require('../models');
const { getTeamBalance } = require('./team.service');

async function leaderboard() {
  const teams = await Team.find().populate('leader', 'name').populate('projectLot', 'title').sort({ spent: 1, createdAt: 1 });
  const data = await Promise.all(teams.map(async team => {
    const balance = await getTeamBalance(team._id);
    return { id: team._id, name: team.name, leaderName: team.leader?.name || 'Team lead', creditsLeft: balance.available, spent: team.spent, project: team.projectLot?.title || null, memberCount: team.members.length, activeLeads: await AuctionLot.countDocuments({ status: 'open', currentLeaderTeam: team._id }) };
  }));
  return data.sort((a, b) => b.creditsLeft - a.creditsLeft);
}

async function recentBids() {
  const bids = await Bid.find().populate('team', 'name').populate('user', 'name').populate('lot', 'title type').sort({ createdAt: -1 }).limit(12);
  return bids.map(b => ({ id: b._id, team: b.team?.name || 'Team', user: b.user?.name || 'Member', lot: b.lot?.title || 'Auction item', type: b.lot?.type, amount: b.amount, createdAt: b.createdAt }));
}

module.exports = { leaderboard, recentBids };
