'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const controller = require('../controllers/auction.controller');
const router = express.Router();

router.get('/lots', asyncHandler(controller.list));

module.exports = router;
