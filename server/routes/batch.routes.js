'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const auth = require('../middleware/auth.middleware');
const { requireAdmin } = require('../middleware/role.middleware');
const controller = require('../controllers/batch.controller');
const router = express.Router();

router.use(auth, requireAdmin);
router.get('/', asyncHandler(controller.list));
router.post('/', asyncHandler(controller.create));
router.get('/:batchId', asyncHandler(controller.get));
router.patch('/:batchId', asyncHandler(controller.update));
router.get('/:batchId/summary', asyncHandler(controller.summary));
router.get('/:batchId/lots', asyncHandler(controller.lots));
router.post('/:batchId/lots/:lotId/close', asyncHandler(controller.closeLot));
router.post('/:batchId/lots/:lotId/reopen', asyncHandler(controller.reopenLot));
router.post('/:batchId/lots/:lotId/assign', asyncHandler(controller.assignLot));
router.post('/:batchId/swap-projects', asyncHandler(controller.swapProjects));
router.post('/:batchId/resources-unlock', asyncHandler(controller.unlockResources));
router.post('/:batchId/auction/reset', asyncHandler(controller.reset));

module.exports = router;
