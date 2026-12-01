'use strict';

const service = require('../services/evaluation.service');

async function assign(req, res) { res.status(201).json({ assignment: await service.assign({ ...req.body, batchId: req.params.batchId }) }); }
async function assigned(req, res) { res.json({ assignments: await service.assigned(req.user._id, req.params.batchId) }); }
async function save(req, res) { res.json({ evaluation: await service.save({ ...req.body, assignmentId: req.params.assignmentId, judgeId: req.user._id }) }); }
async function leaderboard(req, res) { res.json({ results: await service.leaderboard(req.params.batchId) }); }

module.exports = { assign, assigned, save, leaderboard };
