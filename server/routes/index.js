'use strict';

const express = require('express');
const authRoutes = require('./auth.routes');
const userRoutes = require('./user.routes');
const teamRoutes = require('./team.routes');
const auctionRoutes = require('./auction.routes');
const bidRoutes = require('./bid.routes');
const leaderboardRoutes = require('./leaderboard.routes');
const adminRoutes = require('./admin.routes');
const batchRoutes = require('./batch.routes');
const problemStatementRoutes = require('./problemStatement.routes');
const timedAuctionRoutes = require('./timedAuction.routes');
const lifecycleRoutes = require('./lifecycle.routes');
const submissionRoutes = require('./submission.routes');
const evaluationRoutes = require('./evaluation.routes');
const resourceRoutes = require('./resource.routes');
const auctionSequenceRoutes = require('./auctionSequence.routes');

const router = express.Router();
router.use('/auth', authRoutes);
router.use('/auth', userRoutes);
router.use('/teams', teamRoutes);
router.use('/team', teamRoutes);
router.use('/', auctionRoutes);
router.use('/', bidRoutes);
router.use('/bids', leaderboardRoutes);
router.use('/admin', adminRoutes);
router.use('/admin/batches', batchRoutes);
router.use('/admin/batches/:batchId/problem-statements', problemStatementRoutes);
router.use('/admin/batches/:batchId/timed-auctions', timedAuctionRoutes);
router.use('/admin/batches/:batchId/lifecycle', lifecycleRoutes);
router.use('/', submissionRoutes);
router.use('/', evaluationRoutes);
router.use('/', resourceRoutes);
router.use('/batches/:batchId/problem-auction', auctionSequenceRoutes);

module.exports = router;
