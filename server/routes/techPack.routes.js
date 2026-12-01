'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const auth = require('../middleware/auth.middleware');
const { requireAdmin, requireLeader } = require('../middleware/role.middleware');
const service = require('../services/techPack.service');
const ApiError = require('../utils/ApiError');

const teamIdOf = req => {
  const id = req.user.team?._id || req.user.team;
  if (!id) throw new ApiError(400, 'Your account is not linked to a team.');
  return id;
};

// Team: /api/team/tech-pack  (anyone in the team can view; only the lead can buy)
const team = express.Router();
team.get('/', auth, asyncHandler(async (req, res) => res.json({ pack: await service.status(teamIdOf(req)) })));
team.post('/required', auth, requireLeader, asyncHandler(async (req, res) => {
  const result = await service.buyRequired(teamIdOf(req), req.user._id);
  res.status(201).json({ message: `Required tech pack bought for ${result.total} TC.`, ...result });
}));
team.post('/optional', auth, requireLeader, asyncHandler(async (req, res) => {
  const result = await service.buyOptional(teamIdOf(req), req.user._id, req.body?.name);
  res.status(201).json({ message: `${result.item} added for ${result.price} TC.`, ...result });
}));

// Admin: /api/admin/batches/:batchId/tech-packs
const admin = express.Router({ mergeParams: true });
admin.use(auth, requireAdmin);
admin.get('/missing', asyncHandler(async (req, res) => res.json({ teams: (await service.missing(req.params.batchId)).map(t => ({ id: t._id, name: t.name })) })));
admin.post('/buy-missing', asyncHandler(async (req, res) => {
  const result = await service.buyMissingForAll(req.params.batchId);
  res.json({ message: `Required pack bought for ${result.bought.length} team(s)${result.failed.length ? `; ${result.failed.length} failed` : ''}.`, ...result });
}));

module.exports = { team, admin };
