'use strict';

const { AuctionLot } = require('../models');
const ApiError = require('../utils/ApiError');
const batchService = require('./batch.service');
const catalog = require('./catalogImport.service');

// Single problem-statement create/edit and the legacy problem-statement-only import routes.
// All validation lives in catalogImport.service so the form and file imports follow the same rules.

async function parseImport(buffer, filename) {
  const sections = await catalog.readFile(buffer, filename);
  const problems = sections.filter(section => section.kind === 'problems');
  if (!problems.length) throw new ApiError(400, 'No problem statements found in this file.');
  return problems.flatMap(section => section.rows.map(({ row, rowNumber }) => {
    const normalized = catalog.normalizeProblem(row, rowNumber);
    return { ...normalized, valid: normalized.errors.length === 0 };
  }));
}

async function list(batchId) {
  await batchService.getById(batchId);
  return AuctionLot.find({ batch: batchId, type: 'project' }).populate('winningTeam', 'name').sort({ order: 1, createdAt: 1 });
}

async function create(batchId, data) {
  const batch = await batchService.getById(batchId);
  if (['completed', 'archived'].includes(batch.status)) throw new ApiError(400, 'This batch cannot accept new problem statements.');
  const [row] = await catalog.validate(batch._id, [catalog.normalizeProblem(data, 1)]);
  if (row.action === 'update') throw new ApiError(409, 'That problem statement ID already exists in this batch.');
  if (!row.valid) throw new ApiError(400, row.errors.join(' '));
  const last = await AuctionLot.findOne({ batch: batch._id, type: 'project' }).sort({ order: -1 }).select('order');
  try {
    return await AuctionLot.create({ order: (last?.order || 0) + 1, ...row.data, slug: `ps-${catalog.slugify(row.data.problemStatementId)}`, type: 'project', batch: batch._id, status: 'open' });
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'That problem statement ID already exists in this batch.');
    throw error;
  }
}

async function update(batchId, lotId, changes) {
  const lot = await AuctionLot.findOne({ _id: lotId, batch: batchId, type: 'project' });
  if (!lot) throw new ApiError(404, 'Problem statement not found in this batch.');
  if (lot.winningTeam || lot.currentBid > 0 || lot.status !== 'open') throw new ApiError(400, 'Problem statements with bids or a winner cannot be edited.');
  const current = lot.toObject();
  const merged = { ...current, ...changes, problemStatementId: lot.problemStatementId };
  if (Array.isArray(merged.techItems)) merged.techItems = merged.techItems.map(item => `${item.name}:${item.price}:${item.need || 'Must'}`).join('|');
  for (const key of ['users', 'mvp', 'requiredCategories']) if (Array.isArray(merged[key])) merged[key] = merged[key].join('|');
  if (changes.requiredCategories !== undefined && changes.minimumBuy === undefined) merged.minimumBuy = ''; // recompute the reserve
  const [row] = await catalog.validate(lot.batch, [catalog.normalizeProblem(merged, 1)]);
  if (!row.valid) throw new ApiError(400, row.errors.filter(e => !/already has bids/.test(e)).join(' ') || 'Invalid problem statement.');
  Object.assign(lot, row.data);
  return lot.save();
}

const preview = (batchId, buffer, filename) => catalog.preview(batchId, buffer, filename, { only: 'problems' });
const confirm = (batchId, token) => catalog.confirm(batchId, token);
const template = () => catalog.csvTemplate('problems');

module.exports = { list, create, update, preview, confirm, template, parseImport };
