'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const auth = require('../middleware/auth.middleware');
const controller = require('../controllers/user.controller');
const router = express.Router();

router.get('/me', auth, asyncHandler(controller.me));
router.get('/balance', auth, asyncHandler(controller.balance));

module.exports = router;
