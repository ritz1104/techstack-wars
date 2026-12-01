'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const auth = require('../middleware/auth.middleware');
const { requireAdmin } = require('../middleware/role.middleware');
const controller = require('../controllers/buildSprint.controller');

// Admin: /api/admin/batches/:batchId/build-sprint
const admin = express.Router({ mergeParams: true });
admin.use(auth, requireAdmin);
admin.get('/', asyncHandler(controller.progress));
admin.post('/start', asyncHandler(controller.start));
admin.post('/extend', asyncHandler(controller.extend));
admin.post('/end', asyncHandler(controller.end));

// Any team member (lead or member): /api/team/workspace
const team = express.Router();
team.get('/workspace', auth, asyncHandler(controller.workspace));

module.exports = { admin, team };
