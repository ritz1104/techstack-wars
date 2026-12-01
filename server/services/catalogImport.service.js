'use strict';

// Import the auction catalog from CSV or Excel:
//   • Problem statements (with their tech stack: which items are Must / Optional and their price)
//   • Technology packs, resources and power-ups (auctioned separately)
// One .xlsx workbook can hold both as two sheets; a .csv holds one kind (detected by its columns).
// Every import is previewed first (row-by-row errors, create vs update) and confirmed with a token.

const crypto = require('crypto');
const mongoose = require('mongoose');
const { parse } = require('csv-parse/sync');
const ExcelJS = require('exceljs');
const { AuctionLot, Batch } = require('../models');
const ApiError = require('../utils/ApiError');
const { projectLots, techLots } = require('../constants/catalog');

const MAX_ROWS = 500;
const PREVIEW_TTL_MS = 15 * 60 * 1000;
const previews = new Map();

const PROBLEM_COLUMNS = ['problemStatementId', 'title', 'description', 'openingBid', 'minimumBuy', 'techItems', 'category', 'difficulty', 'organization', 'sourceUrl', 'sourceEdition', 'users', 'mvp', 'flow', 'hardPart', 'demoScript', 'order'];
const PROBLEM_REQUIRED = ['problemStatementId', 'title', 'description', 'openingBid'];
const TECH_COLUMNS = ['title', 'type', 'openingBid', 'category', 'description', 'included', 'slug', 'order'];
const TECH_REQUIRED = ['title', 'type', 'openingBid'];
const TECH_TYPES = { technology: 'technology', tech: 'technology', 'technology pack': 'technology', 'tech pack': 'technology', resource: 'resource', resources: 'resource', powerup: 'powerup', 'power-up': 'powerup', 'power up': 'powerup' };

const canonical = new Map([...PROBLEM_COLUMNS, ...TECH_COLUMNS, 'name', 'id', 'price'].map(column => [column.toLowerCase().replace(/[^a-z0-9]/g, ''), column]));
const keyOf = header => canonical.get(String(header || '').toLowerCase().replace(/[^a-z0-9]/g, '')) || String(header || '').trim();
const text = value => String(value ?? '').trim();
const list = value => text(value).split('|').map(item => item.trim()).filter(Boolean);
const slugify = value => text(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

function validUrl(value) {
  if (!value) return true;
  try { return ['http:', 'https:'].includes(new URL(value).protocol); } catch { return false; }
}

function integer(value) {
  if (value === '' || value === undefined || value === null) return null;
  const number = Number(String(value).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(number) ? number : NaN;
}

// "JWT auth kit:5:Must | Charts kit:8:Optional"  →  [{ name, price, need }]
function parseTechItems(value) {
  const errors = [];
  const items = list(value).map(entry => {
    const parts = entry.split(':').map(part => part.trim());
    let need = 'Must';
    if (parts.length > 1 && /^(must|required|optional)$/i.test(parts[parts.length - 1])) need = /^optional$/i.test(parts.pop()) ? 'Optional' : 'Must';
    const price = parts.length > 1 ? integer(parts.pop()) : NaN;
    const name = parts.join(':').trim();
    if (!name || !Number.isInteger(price) || price < 0) errors.push(`techItems entry "${entry}" must look like Name:price:Must or Name:price:Optional.`);
    return { name, price, need };
  });
  return { items: items.filter(item => item.name && Number.isInteger(item.price) && item.price >= 0), errors };
}

function normalizeProblem(raw, rowNumber) {
  const value = Object.fromEntries(Object.entries(raw).map(([key, v]) => [keyOf(key), typeof v === 'string' ? v.trim() : v]));
  if (!value.problemStatementId && value.id) value.problemStatementId = value.id;
  const errors = [];
  for (const key of PROBLEM_REQUIRED) if (!text(value[key])) errors.push(`${key} is required.`);
  const openingBid = integer(value.openingBid);
  if (!Number.isInteger(openingBid) || openingBid <= 0) errors.push('openingBid must be a positive whole number of TC.');
  const tech = parseTechItems(value.techItems);
  errors.push(...tech.errors);
  const mustTotal = tech.items.filter(item => item.need === 'Must').reduce((sum, item) => sum + item.price, 0);
  let minimumBuy = integer(value.minimumBuy);
  if (minimumBuy === null) minimumBuy = mustTotal; // reserve exactly what the required pack costs
  if (!Number.isInteger(minimumBuy) || minimumBuy < 0) errors.push('minimumBuy must be a whole number of TC (or leave it blank to use the Must items total).');
  else if (minimumBuy < mustTotal) errors.push(`minimumBuy (${minimumBuy}) must cover the required tech pack (${mustTotal} TC of Must items).`);
  if (!validUrl(text(value.sourceUrl))) errors.push('sourceUrl must be a valid http(s) URL.');
  if (text(value.problemStatementId).length > 80) errors.push('problemStatementId is too long (80 characters max).');
  const order = integer(value.order);
  return {
    kind: 'problems', rowNumber, errors,
    data: {
      problemStatementId: text(value.problemStatementId), title: text(value.title), description: text(value.description),
      openingBid, minimumBuy, techItems: tech.items,
      category: text(value.category) || 'General', difficulty: text(value.difficulty) || 'Intermediate',
      organization: text(value.organization), sourceUrl: text(value.sourceUrl), sourceEdition: text(value.sourceEdition),
      users: list(value.users), mvp: list(value.mvp), flow: text(value.flow), hardPart: text(value.hardPart), demoScript: text(value.demoScript),
      ...(Number.isInteger(order) ? { order } : {})
    }
  };
}

function normalizeTech(raw, rowNumber) {
  const value = Object.fromEntries(Object.entries(raw).map(([key, v]) => [keyOf(key), typeof v === 'string' ? v.trim() : v]));
  if (!value.title && value.name) value.title = value.name;
  if (!value.openingBid && value.price) value.openingBid = value.price;
  const errors = [];
  for (const key of TECH_REQUIRED) if (!text(value[key])) errors.push(`${key} is required.`);
  const type = TECH_TYPES[text(value.type).toLowerCase()];
  if (text(value.type) && !type) errors.push('type must be technology, resource or powerup.');
  const openingBid = integer(value.openingBid);
  if (!Number.isInteger(openingBid) || openingBid <= 0) errors.push('openingBid must be a positive whole number of TC.');
  const slug = slugify(value.slug || value.title);
  if (text(value.title) && !slug) errors.push('slug could not be created from the title.');
  const order = integer(value.order);
  return {
    kind: 'tech', rowNumber, errors,
    data: { slug, title: text(value.title), type: type || null, openingBid, category: text(value.category) || 'General', description: text(value.description), included: text(value.included), ...(Number.isInteger(order) ? { order } : {}) }
  };
}

function detectKind(headers, sheetName = '') {
  const name = sheetName.toLowerCase();
  if (/instruction|readme|help/.test(name)) return null;
  if (/problem|statement|\bps\b/.test(name)) return 'problems';
  if (/tech|resource|power|kit/.test(name)) return 'tech';
  const keys = headers.map(keyOf);
  if (keys.includes('problemStatementId')) return 'problems';
  if (keys.includes('type') && (keys.includes('title') || keys.includes('name'))) return 'tech';
  return null;
}

function cellText(cell) {
  const value = cell.value;
  if (value && typeof value === 'object' && value.hyperlink && /^https?:/i.test(value.hyperlink) && !/^https?:/i.test(cell.text || '')) return value.hyperlink;
  if (value && typeof value === 'object' && 'result' in value) return value.result ?? '';
  return cell.text ?? '';
}

// Returns [{ kind, sheet, rows: [raw row objects with rowNumber] }]
async function readFile(buffer, filename) {
  const lower = String(filename || '').toLowerCase();
  const sections = [];
  try {
    if (lower.endsWith('.csv')) {
      const records = parse(buffer.toString('utf8'), { columns: true, skip_empty_lines: true, bom: true, relax_column_count: true, trim: true });
      const kind = detectKind(Object.keys(records[0] || {}));
      if (!kind) throw new ApiError(400, 'Could not tell what this CSV contains. Problem statements need a problemStatementId column; tech & resources need title and type columns.');
      sections.push({ kind, sheet: 'CSV', rows: records.map((row, index) => ({ row, rowNumber: index + 2 })) });
    } else if (lower.endsWith('.xlsx')) {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer, { ignoreNodes: ['sheetProtection'] });
      for (const sheet of workbook.worksheets) {
        const headerRow = sheet.getRow(1);
        const headers = [];
        headerRow.eachCell({ includeEmpty: true }, (cell, col) => { headers[col] = text(cellText(cell)); });
        const kind = detectKind(headers.filter(Boolean), sheet.name);
        if (!kind) continue;
        const rows = [];
        sheet.eachRow((row, rowNumber) => {
          if (rowNumber === 1) return;
          const item = {};
          headers.forEach((header, col) => { if (header) item[header] = cellText(row.getCell(col)); });
          if (Object.values(item).some(v => text(v))) rows.push({ row: item, rowNumber });
        });
        sections.push({ kind, sheet: sheet.name, rows });
      }
      if (!sections.length) throw new ApiError(400, 'No problem-statement or tech/resource sheet found. Use the Excel template: sheets "Problem statements" and "Tech & resources".');
    } else {
      throw new ApiError(400, 'Only .csv and .xlsx files are supported.');
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, `The file could not be read: ${error.message}`);
  }
  const total = sections.reduce((sum, section) => sum + section.rows.length, 0);
  if (!total) throw new ApiError(400, 'The file contains no data rows.');
  if (total > MAX_ROWS) throw new ApiError(400, `Imports are limited to ${MAX_ROWS} rows.`);
  return sections;
}

// Adds duplicate / conflict checks and decides create vs update for each row.
async function validate(batchId, rows) {
  const problems = rows.filter(row => row.kind === 'problems');
  const tech = rows.filter(row => row.kind === 'tech');
  const [existingProblems, existingSlugs] = await Promise.all([
    AuctionLot.find({ batch: batchId, type: 'project', problemStatementId: { $in: problems.map(r => r.data.problemStatementId).filter(Boolean) } }).select('problemStatementId status currentBid winningTeam'),
    AuctionLot.find({ batch: batchId, slug: { $in: [...tech.map(r => r.data.slug), ...problems.map(r => `ps-${slugify(r.data.problemStatementId)}`)].filter(Boolean) } }).select('slug type status currentBid winningTeam problemStatementId')
  ]);
  const problemById = new Map(existingProblems.map(lot => [lot.problemStatementId, lot]));
  const lotBySlug = new Map(existingSlugs.map(lot => [lot.slug, lot]));
  const seen = new Set();
  const locked = lot => lot.status !== 'open' || lot.currentBid > 0 || lot.winningTeam;
  return rows.map(row => {
    const errors = [...row.errors];
    let action = 'create';
    if (row.kind === 'problems') {
      const id = row.data.problemStatementId;
      if (id && seen.has(`p:${id}`)) errors.push('Duplicate problemStatementId in this file.');
      seen.add(`p:${id}`);
      const existing = problemById.get(id);
      const slugOwner = lotBySlug.get(`ps-${slugify(id)}`);
      if (existing) { action = 'update'; if (locked(existing)) errors.push('This problem statement already has bids or a winner, so it cannot be changed.'); }
      else if (slugOwner) errors.push('Another lot already uses this ID.');
    } else {
      const slug = row.data.slug;
      if (slug && seen.has(`t:${slug}`)) errors.push(`Duplicate item "${row.data.title}" in this file.`);
      seen.add(`t:${slug}`);
      const existing = lotBySlug.get(slug);
      if (existing) {
        action = 'update';
        if (existing.type === 'project') errors.push('This name clashes with a problem statement; give it a different slug.');
        else if (locked(existing)) errors.push('This item already has bids or a winner, so it cannot be changed.');
      }
    }
    return { ...row, action, valid: errors.length === 0, errors };
  });
}

function summarize(rows) {
  const section = kind => {
    const subset = rows.filter(row => row.kind === kind);
    return { total: subset.length, valid: subset.filter(r => r.valid).length, invalid: subset.filter(r => !r.valid).length, create: subset.filter(r => r.valid && r.action === 'create').length, update: subset.filter(r => r.valid && r.action === 'update').length };
  };
  return { problems: section('problems'), tech: section('tech') };
}

async function preview(batchId, buffer, filename, { only = null } = {}) {
  const batch = await Batch.findById(batchId);
  if (!batch) throw new ApiError(404, 'Batch not found.');
  if (['completed', 'archived'].includes(batch.status)) throw new ApiError(400, 'This batch cannot be changed.');
  const sections = (await readFile(buffer, filename)).filter(section => !only || section.kind === only);
  if (!sections.length) throw new ApiError(400, only === 'problems' ? 'No problem statements found in this file.' : 'Nothing to import in this file.');
  const normalized = sections.flatMap(section => section.rows.map(({ row, rowNumber }) => ({ ...(section.kind === 'problems' ? normalizeProblem(row, rowNumber) : normalizeTech(row, rowNumber)), sheet: section.sheet })));
  const rows = await validate(batch._id, normalized);
  for (const [key, value] of previews) if (value.expiresAt < Date.now()) previews.delete(key);
  const token = crypto.randomBytes(24).toString('hex');
  previews.set(token, { batchId: String(batch._id), rows, expiresAt: Date.now() + PREVIEW_TTL_MS });
  const summary = summarize(rows);
  return {
    token, summary,
    totalRows: rows.length, validRows: rows.filter(r => r.valid).length, invalidRows: rows.filter(r => !r.valid).length,
    rows: rows.map(({ kind, sheet, rowNumber, action, valid, errors, data }) => ({ kind, sheet, rowNumber, action, valid, errors, title: data.title, id: data.problemStatementId || data.slug, type: kind === 'problems' ? 'project' : data.type, openingBid: data.openingBid, minimumBuy: data.minimumBuy, mustItems: (data.techItems || []).filter(i => i.need === 'Must').length, optionalItems: (data.techItems || []).filter(i => i.need === 'Optional').length }))
  };
}

async function confirm(batchId, token) {
  const pending = previews.get(token);
  if (!pending || pending.expiresAt < Date.now() || pending.batchId !== String(batchId)) throw new ApiError(400, 'This import preview has expired. Upload the file again.');
  if (pending.rows.some(row => !row.valid)) throw new ApiError(400, 'Fix the invalid rows and upload the file again before importing.');
  const batchObjectId = new mongoose.Types.ObjectId(String(batchId));
  const session = await mongoose.startSession();
  const counts = { problemsCreated: 0, problemsUpdated: 0, techCreated: 0, techUpdated: 0 };
  try {
    await session.withTransaction(async () => {
      Object.keys(counts).forEach(key => { counts[key] = 0; });
      const lastProject = await AuctionLot.findOne({ batch: batchObjectId, type: 'project' }).sort({ order: -1 }).select('order').session(session);
      let nextOrder = (lastProject?.order || 0) + 1;
      let nextTechOrder = 20 + await AuctionLot.countDocuments({ batch: batchObjectId, type: { $ne: 'project' } }).session(session);
      for (const row of pending.rows) {
        const data = row.data;
        if (row.kind === 'problems') {
          const filter = { batch: batchObjectId, type: 'project', problemStatementId: data.problemStatementId };
          if (row.action === 'update') {
            const result = await AuctionLot.updateOne({ ...filter, status: 'open', currentBid: 0, winningTeam: null }, { $set: data }, { session });
            if (!result.matchedCount) throw new ApiError(409, `${data.problemStatementId} received bids while you were importing. Upload again.`);
            counts.problemsUpdated += 1;
          } else {
            await AuctionLot.create([{ order: nextOrder++, ...data, slug: `ps-${slugify(data.problemStatementId)}`, type: 'project', batch: batchObjectId, status: 'open' }], { session });
            counts.problemsCreated += 1;
          }
        } else {
          const filter = { batch: batchObjectId, slug: data.slug, type: { $ne: 'project' } };
          if (row.action === 'update') {
            const result = await AuctionLot.updateOne({ ...filter, status: 'open', currentBid: 0, winningTeam: null }, { $set: data }, { session });
            if (!result.matchedCount) throw new ApiError(409, `${data.title} received bids while you were importing. Upload again.`);
            counts.techUpdated += 1;
          } else {
            await AuctionLot.create([{ order: nextTechOrder++, ...data, batch: batchObjectId, status: 'open' }], { session });
            counts.techCreated += 1;
          }
        }
      }
    });
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'An item in this file already exists in the batch. Upload again to refresh the preview.');
    throw error;
  } finally {
    await session.endSession();
  }
  previews.delete(token);
  return { ...counts, importedRows: Object.values(counts).reduce((a, b) => a + b, 0) };
}

// ---- Templates: pre-filled with the built-in TechStack Wars catalog ----
const techItemsText = items => (items || []).map(item => `${item.name}:${item.price}:${item.need === 'Optional' ? 'Optional' : 'Must'}`).join('|');
const sampleProblems = () => projectLots.map(lot => ({ problemStatementId: lot.slug.toUpperCase(), title: lot.title, description: lot.description, openingBid: lot.openingBid, minimumBuy: lot.minimumBuy, techItems: techItemsText(lot.techItems), category: lot.category, difficulty: lot.difficulty, organization: '', sourceUrl: '', sourceEdition: '', users: (lot.users || []).join('|'), mvp: (lot.mvp || []).join('|'), flow: lot.flow, hardPart: lot.hardPart, demoScript: lot.demoScript, order: lot.order }));
const sampleTech = () => techLots.map(([slug, title, type, category, description, openingBid], index) => ({ title, type, openingBid, category, description, included: '', slug, order: 20 + index }));

function toCsv(columns, rows) {
  const escape = value => { const s = String(value ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [columns.join(','), ...rows.map(row => columns.map(column => escape(row[column])).join(','))].join('\n') + '\n';
}

function csvTemplate(kind) {
  return kind === 'tech' ? toCsv(TECH_COLUMNS, sampleTech()) : toCsv(PROBLEM_COLUMNS, sampleProblems());
}

async function xlsxTemplate() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'TechStack Wars';
  const addSheet = (name, columns, rows, required) => {
    const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.columns = columns.map(column => ({ header: column, key: column, width: ['description', 'mvp', 'flow', 'hardPart', 'demoScript', 'techItems', 'users'].includes(column) ? 50 : 18 }));
    rows.forEach(row => sheet.addRow(row));
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).eachCell(cell => { if (required.includes(cell.value)) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD8FF45' } }; });
  };
  addSheet('Problem statements', PROBLEM_COLUMNS, sampleProblems(), PROBLEM_REQUIRED);
  addSheet('Tech & resources', TECH_COLUMNS, sampleTech(), TECH_REQUIRED);
  const help = workbook.addWorksheet('Instructions');
  help.columns = [{ header: 'Column', key: 'c', width: 22 }, { header: 'How to fill it', key: 'h', width: 110 }];
  [
    ['(general)', 'Highlighted columns are required. Keep the header row. Delete the example rows or edit them. Re-importing a row with the same ID/slug updates it (until someone has bid on it).'],
    ['problemStatementId', 'Unique code for the challenge, e.g. PS-101. Used to update the row later.'],
    ['openingBid', 'Starting price in TC (whole number). Bids always go in steps of 5, so the first valid bid is this rounded up to a multiple of 5.'],
    ['techItems', 'The tech stack pack. Format: Name:price:Must | Name:price:Optional — separate items with |. All Must items form the REQUIRED pack the winning team has to buy.'],
    ['minimumBuy', 'Credits reserved for the required pack while bidding. Leave blank to use the total of the Must items. Must be at least that total.'],
    ['users, mvp', 'Lists: separate entries with |'],
    ['type (tech sheet)', 'technology, resource or powerup'],
    ['slug (tech sheet)', 'Optional unique key. Defaults to the title in lowercase-with-dashes. Used to update the row later.'],
    ['CSV files', 'A CSV holds one kind only. Use the problem-statements CSV or the tech-and-resources CSV template.']
  ].forEach(([c, h]) => help.addRow({ c, h }));
  help.getRow(1).font = { bold: true };
  return workbook.xlsx.writeBuffer();
}

module.exports = { preview, confirm, csvTemplate, xlsxTemplate, normalizeProblem, normalizeTech, parseTechItems, readFile, validate, slugify };
