'use strict';

const service = require('../services/submission.service');

async function mine(req, res) { res.json({ submission: await service.getMine(req.user._id) }); }
async function draft(req, res) { res.json({ submission: await service.saveDraft(req.user._id, req.body) }); }
async function finalize(req, res) { res.status(201).json({ submission: await service.finalize(req.user._id, req.body) }); }
async function list(req, res) { res.json({ submissions: await service.listForAdmin(req.params.batchId) }); }

module.exports = { mine, draft, finalize, list };
