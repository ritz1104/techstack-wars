'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const auth = require('../middleware/auth.middleware');
const { requireAdmin } = require('../middleware/role.middleware');
const controller = require('../controllers/lifecycle.controller');

const router = express.Router({ mergeParams: true });
router.use(auth, requireAdmin);
router.get('/', asyncHandler(controller.state));
router.post('/transition', asyncHandler(controller.transition));

module.exports = router;
