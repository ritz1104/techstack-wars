'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const auth = require('../middleware/auth.middleware');
const { requireAdmin } = require('../middleware/role.middleware');
const controller = require('../controllers/timedAuction.controller');

const router = express.Router({ mergeParams: true });
router.use(auth, requireAdmin);
router.post('/', asyncHandler(controller.configure));
router.get('/', asyncHandler(controller.list));
router.get('/:auctionId', asyncHandler(controller.get));
router.post('/:auctionId/start', asyncHandler(controller.start));
router.post('/:auctionId/pause', asyncHandler(controller.pause));
router.post('/:auctionId/resume', asyncHandler(controller.resume));
router.post('/:auctionId/cancel', asyncHandler(controller.cancel));
router.post('/:auctionId/finalize', asyncHandler(controller.finalize));

module.exports = router;
