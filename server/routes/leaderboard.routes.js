'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const controller = require('../controllers/leaderboard.controller');
const router = express.Router();

router.get('/recent', asyncHandler(controller.recentBids));

module.exports = router;
