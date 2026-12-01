'use strict';

const problemService = require('../services/problemStatement.service');

async function list(req, res) { res.json({ problemStatements: await problemService.list(req.params.batchId) }); }
async function create(req, res) { res.status(201).json({ problemStatement: await problemService.create(req.params.batchId, req.body) }); }
async function update(req, res) { res.json({ problemStatement: await problemService.update(req.params.batchId, req.params.lotId, req.body) }); }
async function preview(req, res) {
  if (!req.file) return res.status(400).json({ message: 'Upload a CSV or XLSX file.' });
  res.json(await problemService.preview(req.params.batchId, req.file.buffer, req.file.originalname));
}
async function confirm(req, res) { res.status(201).json(await problemService.confirm(req.params.batchId, req.body.token)); }
function template(req, res) {
  res.type('text/csv').set('Content-Disposition', 'attachment; filename="problem-statements-template.csv"').send(problemService.template());
}

module.exports = { list, create, update, preview, confirm, template };
