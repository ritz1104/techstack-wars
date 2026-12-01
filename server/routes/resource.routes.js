'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const auth = require('../middleware/auth.middleware');
const { requireAdmin, requireLeader } = require('../middleware/role.middleware');
const controller = require('../controllers/resource.controller');

const router = express.Router();
router.post('/admin/batches/:batchId/resources', auth, requireAdmin, asyncHandler(controller.create));
router.get('/admin/batches/:batchId/resources', auth, requireAdmin, asyncHandler(controller.list));
router.get('/admin/batches/:batchId/resource-allocations', auth, requireAdmin, asyncHandler(controller.allocations));
router.get('/team/resources', auth, requireLeader, asyncHandler(controller.mine));
module.exports = router;
