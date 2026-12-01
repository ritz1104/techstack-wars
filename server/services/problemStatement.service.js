'use strict';

const crypto = require('crypto');
const mongoose = require('mongoose');
const { parse } = require('csv-parse/sync');
const ExcelJS = require('exceljs');
const { AuctionLot } = require('../models');
const ApiError = require('../utils/ApiError');
const batchService = require('./batch.service');

const requiredColumns = ['problemStatementId', 'title', 'description', 'openingBid', 'minimumBuy'];
const previews = new Map();

function validateUrl(value) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
}

function normalizeRow(row, rowNumber) {
  const value = {};
  for (const key of Object.keys(row)) value[String(key).trim()] = typeof row[key] === 'string' ? row[key].trim() : row[key];
  const errors = [];
  for (const key of requiredColumns) if (value[key] === undefined || String(value[key]).trim() === '') errors.push(`${key} is required.`);
  const openingBid = Number(value.openingBid);
  const minimumBuy = Number(value.minimumBuy);
  if (!Number.isInteger(openingBid) || openingBid <= 0 || openingBid % 5 !== 0) errors.push('openingBid must be a positive multiple of 5.');
  if (!Number.isInteger(minimumBuy) || minimumBuy < 0 || minimumBuy % 5 !== 0) errors.push('minimumBuy must be a non-negative multiple of 5.');
  if (minimumBuy < openingBid) errors.push('minimumBuy must be at least openingBid.');
  if (!validateUrl(value.sourceUrl)) errors.push('sourceUrl must be a valid HTTP(S) URL.');
  if (String(value.problemStatementId || '').length > 80) errors.push('problemStatementId is too long.');
  return {
    rowNumber,
    valid: errors.length === 0,
    errors,
    data: {
      problemStatementId: String(value.problemStatementId || '').trim(),
      title: String(value.title || '').trim(),
      description: String(value.description || '').trim(),
      organization: String(value.organization || '').trim(),
      sourceUrl: String(value.sourceUrl || '').trim(),
      sourceEdition: String(value.sourceEdition || '').trim(),
      openingBid,
      minimumBuy,
      category: String(value.category || 'General').trim(),
      difficulty: String(value.difficulty || 'Intermediate').trim(),
      users: String(value.users || '').split('|').map(item => item.trim()).filter(Boolean),
      mvp: String(value.mvp || '').split('|').map(item => item.trim()).filter(Boolean),
      flow: String(value.flow || '').trim(),
      hardPart: String(value.hardPart || '').trim(),
      demoScript: String(value.demoScript || '').trim()
    }
  };
}

async function parseImport(buffer, filename) {
  const lower = String(filename || '').toLowerCase();
  let rows;
  try {
    if (lower.endsWith('.csv')) {
      rows = parse(buffer.toString('utf8'), { columns: true, skip_empty_lines: true, bom: true, relax_column_count: false });
    } else if (lower.endsWith('.xlsx')) {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer, { ignoreNodes: ['sheetProtection'] });
      const sheet = workbook.worksheets[0];
      if (!sheet) throw new Error('Workbook has no worksheets.');
      const headers = sheet.getRow(1).values.slice(1).map(value => String(value || '').trim());
      rows = [];
      sheet.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return;
        const values = row.values.slice(1);
        const item = {};
        headers.forEach((header, index) => { item[header] = typeof values[index] === 'object' ? '' : values[index] ?? ''; });
        rows.push(item);
      });
    } else {
      throw new ApiError(400, 'Only CSV and XLSX files are supported.');
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, 'The uploaded file could not be parsed.');
  }
  if (!rows.length) throw new ApiError(400, 'The uploaded file contains no data rows.');
  if (rows.length > 500) throw new ApiError(400, 'Imports are limited to 500 rows.');
  const columns = Object.keys(rows[0] || {});
  const missing = requiredColumns.filter(column => !columns.includes(column));
  if (missing.length) throw new ApiError(400, `Missing required columns: ${missing.join(', ')}.`);
  return rows.map((row, index) => normalizeRow(row, index + 2));
}

async function validateRows(batchId, rows) {
  const seen = new Set();
  const ids = rows.map(row => row.data.problemStatementId).filter(Boolean);
  const existing = new Set((await AuctionLot.find({ batch: batchId, problemStatementId: { $in: ids } }).select('problemStatementId')).map(lot => lot.problemStatementId));
  return rows.map(row => {
    const errors = [...row.errors];
    if (row.data.problemStatementId && seen.has(row.data.problemStatementId)) errors.push('Duplicate problemStatementId in uploaded file.');
    if (row.data.problemStatementId && existing.has(row.data.problemStatementId)) errors.push('problemStatementId already exists in this batch.');
    if (row.data.problemStatementId) seen.add(row.data.problemStatementId);
    return { ...row, valid: errors.length === 0, errors };
  });
}

async function list(batchId) {
  await batchService.getById(batchId);
  return AuctionLot.find({ batch: batchId, type: 'project' }).populate('winningTeam', 'name').sort({ order: 1, createdAt: 1 });
}

async function create(batchId, data) {
  const batch = await batchService.getById(batchId);
  if (['completed', 'archived'].includes(batch.status)) throw new ApiError(400, 'This batch cannot accept new problem statements.');
  const rows = await validateRows(batchId, [normalizeRow(data, 1)]);
  if (!rows[0].valid) throw new ApiError(400, rows[0].errors.join(' '));
  const row = rows[0].data;
  const slug = `ps-${row.problemStatementId.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  try {
    return await AuctionLot.create({ ...row, slug, type: 'project', batch: batchId, order: 1, status: 'open' });
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'That problem statement ID already exists in this batch.');
    throw error;
  }
}

async function update(batchId, lotId, changes) {
  const lot = await AuctionLot.findOne({ _id: lotId, batch: batchId, type: 'project' });
  if (!lot) throw new ApiError(404, 'Problem statement not found in this batch.');
  if (lot.winningTeam) throw new ApiError(400, 'Allocated problem statements cannot be edited.');
  const rows = await validateRows(batchId, [normalizeRow({ ...lot.toObject(), ...changes, problemStatementId: lot.problemStatementId }, 1)]);
  if (!rows[0].valid) throw new ApiError(400, rows[0].errors.join(' '));
  Object.assign(lot, rows[0].data);
  return lot.save();
}

async function preview(batchId, buffer, filename) {
  await batchService.getById(batchId);
  const rows = await validateRows(batchId, await parseImport(buffer, filename));
  const token = crypto.randomBytes(24).toString('hex');
  previews.set(token, { batchId: String(batchId), rows, expiresAt: Date.now() + 10 * 60 * 1000 });
  return { token, totalRows: rows.length, validRows: rows.filter(row => row.valid).length, invalidRows: rows.filter(row => !row.valid).length, rows };
}

async function confirm(batchId, token) {
  const preview = previews.get(token);
  if (!preview || preview.expiresAt < Date.now() || preview.batchId !== String(batchId)) throw new ApiError(400, 'Import preview is missing or expired.');
  if (preview.rows.some(row => !row.valid)) throw new ApiError(400, 'Fix invalid rows before confirming the import.');
  const session = await mongoose.startSession();
  let imported = 0;
  try {
    await session.withTransaction(async () => {
      for (const row of preview.rows) {
        const data = row.data;
        const slug = `ps-${data.problemStatementId.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        await AuctionLot.create([{ ...data, slug, type: 'project', batch: batchId, order: imported + 1, status: 'open' }], { session });
        imported += 1;
      }
    });
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'An imported problem statement already exists in this batch.');
    throw error;
  } finally {
    await session.endSession();
  }
  previews.delete(token);
  return { totalRows: preview.rows.length, importedRows: imported, invalidRows: 0 };
}

function template() {
  return `${requiredColumns.join(',')},organization,sourceUrl,sourceEdition,category,difficulty,users,mvp,flow,hardPart,demoScript\nPS101,Example statement,Describe the challenge,20,40,Example Org,https://example.com,2026,General,Intermediate,,,`;
}

module.exports = { list, create, update, preview, confirm, template, parseImport };
