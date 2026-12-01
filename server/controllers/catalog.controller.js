'use strict';

const catalog = require('../services/catalogImport.service');

async function preview(req, res) {
  if (!req.file) return res.status(400).json({ message: 'Choose a .csv or .xlsx file to upload.' });
  res.json(await catalog.preview(req.params.batchId, req.file.buffer, req.file.originalname));
}
async function confirm(req, res) { res.status(201).json(await catalog.confirm(req.params.batchId, req.body?.token)); }
async function template(req, res) {
  const kind = ['tech', 'packs'].includes(req.query.kind) ? req.query.kind : 'problems';
  if (req.query.format === 'csv') {
    const name = { tech: 'auction-extras-template.csv', packs: 'packs-template.csv', problems: 'problem-statements-template.csv' }[kind];
    return res.type('text/csv').set('Content-Disposition', `attachment; filename="${name}"`).send(catalog.csvTemplate(kind));
  }
  const buffer = await catalog.xlsxTemplate();
  res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition', 'attachment; filename="techstack-wars-catalog-template.xlsx"').send(Buffer.from(buffer));
}

module.exports = { preview, confirm, template };
