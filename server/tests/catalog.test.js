'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const catalog = require('../services/catalogImport.service');
const { packFor } = require('../services/techPack.service');
const { projectLots } = require('../constants/catalog');

test('techItems parse Must / Optional items with prices', () => {
  const { items, errors } = catalog.parseTechItems('JWT auth kit:5:Must | Charts kit:8:Optional | LLM credits:20');
  assert.deepEqual(errors, []);
  assert.deepEqual(items, [{ name: 'JWT auth kit', price: 5, need: 'Must' }, { name: 'Charts kit', price: 8, need: 'Optional' }, { name: 'LLM credits', price: 20, need: 'Must' }]);
  assert.equal(catalog.parseTechItems('Broken item').errors.length, 1);
});

test('minimumBuy defaults to the required pack total and must cover it', () => {
  const base = { problemStatementId: 'PS-1', title: 'T', description: 'D', openingBid: 20, techItems: 'A:5:Must|B:10:Must|C:8:Optional' };
  assert.equal(catalog.normalizeProblem(base, 2).data.minimumBuy, 15);
  assert.match(catalog.normalizeProblem({ ...base, minimumBuy: 10 }, 2).errors.join(), /must cover the required tech pack \(15/);
  assert.deepEqual(catalog.normalizeProblem({ ...base, minimumBuy: 23 }, 2).errors, []);
});

test('headers are matched case-insensitively and tech types accept aliases', () => {
  const row = catalog.normalizeTech({ Title: 'Mentor Token', Type: 'Power-up', 'Opening Bid': '10' }, 2);
  assert.deepEqual(row.errors, []);
  assert.equal(row.data.type, 'powerup');
  assert.equal(row.data.slug, 'mentor-token');
  assert.ok(catalog.normalizeTech({ title: 'X', type: 'gadget', openingBid: 0 }, 2).errors.length >= 2);
});

test('the Excel template round-trips: every built-in row imports without errors', async () => {
  const buffer = Buffer.from(await catalog.xlsxTemplate());
  const sections = await catalog.readFile(buffer, 'template.xlsx');
  const problems = sections.find(s => s.kind === 'problems');
  const tech = sections.find(s => s.kind === 'tech');
  assert.equal(problems.rows.length, 8);
  assert.equal(tech.rows.length, 18);
  for (const { row, rowNumber } of problems.rows) assert.deepEqual(catalog.normalizeProblem(row, rowNumber).errors, [], `problem row ${rowNumber}`);
  for (const { row, rowNumber } of tech.rows) assert.deepEqual(catalog.normalizeTech(row, rowNumber).errors, [], `tech row ${rowNumber}`);
  const csv = await catalog.readFile(Buffer.from(catalog.csvTemplate('tech')), 'tech.csv');
  assert.equal(csv[0].kind, 'tech');
});

test('the required pack is the Must items, falling back to minimumBuy', () => {
  const civicfix = projectLots.find(lot => lot.slug === 'civicfix');
  const pack = packFor(civicfix);
  assert.equal(pack.requiredTotal, 23);
  assert.equal(pack.requiredTotal, civicfix.minimumBuy);
  assert.equal(pack.optional.length, 2);
  assert.deepEqual(packFor({ techItems: [], minimumBuy: 30 }).required, [{ name: 'Core tech stack pack', price: 30, need: 'Must' }]);
});
