'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const auth = require('../middleware/auth.middleware');
const { requireLeader } = require('../middleware/role.middleware');
const { bidRateLimit } = require('../middleware/rateLimit.middleware');
const validate = require('../middleware/validate.middleware');
const { bidBody } = require('../validators/bidding.validator');
const controller = require('../controllers/bid.controller');
const router = express.Router();

router.post('/lots/:id/bid', auth, requireLeader, bidRateLimit, validate(bidBody), asyncHandler(controller.place));
router.post('/lots/:id/buy', auth, requireLeader, bidRateLimit, asyncHandler(controller.buy));

module.exports = router;
