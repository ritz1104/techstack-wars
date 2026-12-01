'use strict';

const { Team, AuctionLot, Bid } = require('../models');
const { cached } = require('../utils/microCache');

// Two queries for the whole batch instead of ~3 per team. Same maths as
// team.service#getTeamBalance: open lots a team leads (plus project minimums) are reserved.
async function leaderboard(batchId = null) {
  if (!batchId) batchId = (await require('./batch.service').getDefaultBatch())._id;
  return cached(`leaderboard:${batchId}`, async () => {
    const [teams, openLots] = await Promise.all([
      Team.find({ batch: batchId }).populate('leader', 'name').populate('projectLot', 'title').sort({ spent: 1, createdAt: 1 }),
      AuctionLot.find({ batch: batchId, status: 'open', currentLeaderTeam: { $ne: null } }).select('currentBid type minimumBuy currentLeaderTeam').lean()
    ]);
    const leads = new Map();
    for (const lot of openLots) {
      const key = String(lot.currentLeaderTeam);
      const entry = leads.get(key) || { reserved: 0, count: 0 };
      entry.reserved += lot.currentBid + (lot.type === 'project' ? lot.minimumBuy : 0);
      entry.count += 1;
      leads.set(key, entry);
    }
    return teams.map(team => {
      const lead = leads.get(String(team._id)) || { reserved: 0, count: 0 };
      const creditsLeft = Math.max(0, team.startingCredits - team.spent - lead.reserved - team.projectReserve);
      return { id: team._id, name: team.name, leaderName: team.leader?.name || 'Team lead', creditsLeft, spent: team.spent, project: team.projectLot?.title || null, memberCount: team.members.length, activeLeads: lead.count };
    }).sort((a, b) => b.creditsLeft - a.creditsLeft);
  });
}

async function recentBids(batchId = null) {
  if (!batchId) batchId = (await require('./batch.service').getDefaultBatch())._id;
  return cached(`recentBids:${batchId}`, async () => {
    const bids = await Bid.find({ batch: batchId }).populate('team', 'name').populate('user', 'name').populate('lot', 'title type').sort({ createdAt: -1 }).limit(12);
    return bids.map(b => ({ id: b._id, team: b.team?.name || 'Team', user: b.user?.name || 'Member', lot: b.lot?.title || 'Auction item', type: b.lot?.type, amount: b.amount, createdAt: b.createdAt }));
  });
}

module.exports = { leaderboard, recentBids };
