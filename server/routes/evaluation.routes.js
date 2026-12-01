'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const auth = require('../middleware/auth.middleware');
const { requireAdmin, requireJudge } = require('../middleware/role.middleware');
const controller = require('../controllers/evaluation.controller');

const router = express.Router();
router.post('/admin/batches/:batchId/assignments', auth, requireAdmin, asyncHandler(controller.assign));
router.get('/judge/batches/:batchId/assignments', auth, requireJudge, asyncHandler(controller.assigned));
router.put('/judge/assignments/:assignmentId', auth, requireJudge, asyncHandler(controller.save));
router.get('/admin/batches/:batchId/competition-results', auth, requireAdmin, asyncHandler(controller.leaderboard));

module.exports = router;
