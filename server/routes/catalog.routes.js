'use strict';

const express = require('express');
const multer = require('multer');
const asyncHandler = require('../utils/asyncHandler');
const auth = require('../middleware/auth.middleware');
const { requireAdmin } = require('../middleware/role.middleware');
const controller = require('../controllers/catalog.controller');

// /api/admin/batches/:batchId/catalog — import problem statements + tech & resources (CSV/XLSX)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, /\.(csv|xlsx)$/i.test(file.originalname))
});
const router = express.Router({ mergeParams: true });
router.use(auth, requireAdmin);
router.post('/import/preview', upload.single('file'), asyncHandler(controller.preview));
router.post('/import/confirm', asyncHandler(controller.confirm));
router.get('/template', asyncHandler(controller.template));

module.exports = router;
