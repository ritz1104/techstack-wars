'use strict';

const leaderboardService = require('../services/leaderboard.service');

const leaderboard = async (req, res) => res.json({ teams: await leaderboardService.leaderboard(req.query.batchId || null) });
const recentBids = async (req, res) => res.json({ bids: await leaderboardService.recentBids(req.query.batchId || null) });

module.exports = { leaderboard, recentBids };
