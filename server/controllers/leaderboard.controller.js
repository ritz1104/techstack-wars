'use strict';

const leaderboardService = require('../services/leaderboard.service');

const leaderboard = async (req, res) => res.json({ teams: await leaderboardService.leaderboard() });
const recentBids = async (req, res) => res.json({ bids: await leaderboardService.recentBids() });

module.exports = { leaderboard, recentBids };
