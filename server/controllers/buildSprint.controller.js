'use strict';

const service = require('../services/buildSprint.service');
const ApiError = require('../utils/ApiError');
const { cached } = require('../utils/microCache');

async function progress(req, res) { res.json({ ...(await service.progress(req.params.batchId)), serverTime: Date.now() }); }
async function start(req, res) {
  try {
    res.json({ batch: await service.start(req.params.batchId, req.body || {}) });
  } catch (error) {
    if (error.needsOverride) return res.status(409).json({ message: error.message, needsOverride: error.needsOverride });
    throw error;
  }
}
async function extend(req, res) { res.json({ batch: await service.extend(req.params.batchId, req.body || {}) }); }
async function end(req, res) { res.json({ batch: await service.end(req.params.batchId) }); }
async function workspace(req, res) {
  const teamId = req.user.team?._id || req.user.team;
  if (!teamId) throw new ApiError(400, 'Your account is not linked to a team.');
  // Teammates refresh together after every live update; they share one load.
  res.json({ ...(await cached(`workspace:${teamId}`, () => service.workspace(teamId))), serverTime: Date.now() });
}

module.exports = { progress, start, extend, end, workspace };
