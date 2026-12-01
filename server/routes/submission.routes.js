'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const auth = require('../middleware/auth.middleware');
const { requireLeader, requireAdmin } = require('../middleware/role.middleware');
const controller = require('../controllers/submission.controller');

const router = express.Router();
router.get('/submissions/mine', auth, requireLeader, asyncHandler(controller.mine));
router.put('/submissions/mine/draft', auth, requireLeader, asyncHandler(controller.draft));
router.post('/submissions/mine/finalize', auth, requireLeader, asyncHandler(controller.finalize));
router.get('/admin/batches/:batchId/submissions', auth, requireAdmin, asyncHandler(controller.list));

module.exports = router;
