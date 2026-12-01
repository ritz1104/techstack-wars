'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const auth = require('../middleware/auth.middleware');
const { requireAdmin } = require('../middleware/role.middleware');
const controller = require('../controllers/auctionSequence.controller');

const router = express.Router({ mergeParams: true });
router.get('/', auth, asyncHandler(controller.get));
router.post('/configure', auth, requireAdmin, asyncHandler(controller.configure));
router.post('/start', auth, requireAdmin, asyncHandler(controller.start));
router.post('/pause', auth, requireAdmin, asyncHandler(controller.pause));
router.post('/resume', auth, requireAdmin, asyncHandler(controller.resume));
router.post('/cancel', auth, requireAdmin, asyncHandler(controller.cancel));

module.exports = router;
