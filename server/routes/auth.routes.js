'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate.middleware');
const { authRateLimit } = require('../middleware/rateLimit.middleware');
const { authBody } = require('../validators/auth.validator');
const controller = require('../controllers/auth.controller');
const router = express.Router();

router.post('/register-team', authRateLimit, validate(authBody), asyncHandler(controller.registerTeam));
router.post('/join-team', authRateLimit, validate(authBody), asyncHandler(controller.joinTeam));
router.post('/login', authRateLimit, validate(authBody), asyncHandler(controller.login));

module.exports = router;
