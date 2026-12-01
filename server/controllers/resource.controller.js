'use strict';

const service = require('../services/resource.service');
const { Team } = require('../models');
const ApiError = require('../utils/ApiError');

async function create(req, res) { res.status(201).json({ resource: await service.create(req.params.batchId, req.body) }); }
async function list(req, res) { res.json({ resources: await service.list(req.params.batchId) }); }
async function allocations(req, res) { res.json({ allocations: await service.allocationsForAdmin(req.params.batchId) }); }
async function mine(req, res) {
  const team = await Team.findOne({ $or: [{ leader: req.user._id }, { members: req.user._id }] });
  if (!team) throw new ApiError(400, 'Your account is not linked to a team.');
  res.json({ allocations: await service.allocationsForTeam(team._id) });
}
module.exports = { create, list, allocations, mine };
