'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const auth = require('../middleware/auth.middleware');
const leaderboardController = require('../controllers/leaderboard.controller');
const teamController = require('../controllers/team.controller');
const router = express.Router();

router.get('/leaderboard', asyncHandler(leaderboardController.leaderboard));
router.get('/balance', auth, asyncHandler(teamController.balance));

module.exports = router;
