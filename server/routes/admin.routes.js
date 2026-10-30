'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const auth = require('../middleware/auth.middleware');
const { requireAdmin } = require('../middleware/role.middleware');
const controller = require('../controllers/admin.controller');
const router = express.Router();

router.use(auth, requireAdmin);
router.post('/lots/:id/close', asyncHandler(controller.close));
router.post('/lots/:id/reopen', asyncHandler(controller.reopen));
router.post('/auction/reset', asyncHandler(controller.reset));
router.get('/summary', asyncHandler(controller.summary));

module.exports = router;
