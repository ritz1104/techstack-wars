'use strict';

const service = require('../services/lifecycle.service');

async function state(req, res) { res.json(await service.getState(req.params.batchId)); }
async function transition(req, res) { res.json({ batch: await service.transition(req.params.batchId, req.body.phase, { override: Boolean(req.body.override) }) }); }

module.exports = { state, transition };
