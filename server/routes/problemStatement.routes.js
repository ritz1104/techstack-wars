'use strict';

const express = require('express');
const multer = require('multer');
const asyncHandler = require('../utils/asyncHandler');
const auth = require('../middleware/auth.middleware');
const { requireAdmin } = require('../middleware/role.middleware');
const controller = require('../controllers/problemStatement.controller');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
const router = express.Router({ mergeParams: true });
router.use(auth, requireAdmin);
router.get('/', asyncHandler(controller.list));
router.post('/', asyncHandler(controller.create));
router.patch('/:lotId', asyncHandler(controller.update));
router.post('/import/preview', upload.single('file'), asyncHandler(controller.preview));
router.post('/import/confirm', asyncHandler(controller.confirm));
router.get('/template', controller.template);

module.exports = router;
