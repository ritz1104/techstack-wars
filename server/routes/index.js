'use strict';

const express = require('express');
const authRoutes = require('./auth.routes');
const userRoutes = require('./user.routes');
const teamRoutes = require('./team.routes');
const auctionRoutes = require('./auction.routes');
const bidRoutes = require('./bid.routes');
const leaderboardRoutes = require('./leaderboard.routes');
const adminRoutes = require('./admin.routes');

const router = express.Router();
router.use('/auth', authRoutes);
router.use('/auth', userRoutes);
router.use('/teams', teamRoutes);
router.use('/team', teamRoutes);
router.use('/', auctionRoutes);
router.use('/', bidRoutes);
router.use('/bids', leaderboardRoutes);
router.use('/admin', adminRoutes);

module.exports = router;
