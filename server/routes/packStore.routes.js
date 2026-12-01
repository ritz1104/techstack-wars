'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const auth = require('../middleware/auth.middleware');
const { requireAdmin, requireLeader } = require('../middleware/role.middleware');
const store = require('../services/packStore.service');
const ApiError = require('../utils/ApiError');

const teamIdOf = req => {
  const id = req.user.team?._id || req.user.team;
  if (!id) throw new ApiError(400, 'Your account is not linked to a team.');
  return id;
};

// Team: /api/team/packs — every member can browse; only the team lead buys.
const team = express.Router();
team.get('/', auth, asyncHandler(async (req, res) => res.json({ store: await store.storeFor(teamIdOf(req)) })));
team.post('/:packId/buy', auth, requireLeader, asyncHandler(async (req, res) => {
  const result = await store.buy(teamIdOf(req), req.user._id, req.params.packId);
  res.status(201).json({ message: `${result.pack} bought for ${result.price} TC.${result.stillMissing.length ? ` Still required: ${result.stillMissing.join(', ')}.` : ' All required categories covered!'}`, ...result });
}));

// Admin: /api/admin/batches/:batchId/packs
const admin = express.Router({ mergeParams: true });
admin.use(auth, requireAdmin);
admin.get('/', asyncHandler(async (req, res) => res.json(await store.adminOverview(req.params.batchId))));
admin.post('/load-defaults', asyncHandler(async (req, res) => {
  const result = await store.loadDefaults(req.params.batchId);
  res.json({ message: `${result.created} default packs added, ${result.upgraded} upgraded with real access links (others kept as you edited them).`, ...result });
}));
admin.post('/buy-missing', asyncHandler(async (req, res) => {
  const result = await store.autoBuyMissing(req.params.batchId);
  res.json({ message: `Bought ${result.bought.length} pack(s)${result.failed.length ? `; ${result.failed.length} could not be bought` : ''}.`, ...result });
}));

module.exports = { team, admin };
