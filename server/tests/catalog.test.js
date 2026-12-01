'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const catalog = require('../services/catalogImport.service');
const { cheapestCost, requiredFor } = require('../services/packStore.service');
const { defaultPacks, CATEGORIES, requiredCategoriesBySlug } = require('../constants/packs');

const store = defaultPacks.map(p => ({ ...p, stock: null, sold: 0, active: true }));

test('techItems still parse (now informational recommended tech)', () => {
  const { items, errors } = catalog.parseTechItems('JWT auth kit:5:Must | Charts kit:8:Optional | LLM credits:20');
  assert.deepEqual(errors, []);
  assert.deepEqual(items.map(i => i.need), ['Must', 'Optional', 'Must']);
  assert.equal(catalog.parseTechItems('Broken item').errors.length, 1);
});

test('problem statements read requiredCategories, defaulting by built-in ID', () => {
  const row = catalog.normalizeProblem({ problemStatementId: 'PS-1', title: 'T', description: 'D', openingBid: 20, requiredCategories: 'Tech stack | Database|Storage & media' }, 2);
  assert.deepEqual(row.errors, []);
  assert.deepEqual(row.data.requiredCategories, ['Tech stack', 'Database', 'Storage & media']);
  assert.equal(row.data.minimumBuy, null, 'blank minimumBuy is resolved against the store later');
  const builtin = catalog.normalizeProblem({ problemStatementId: 'CIVICFIX', title: 'T', description: 'D', openingBid: 15 }, 2);
  assert.deepEqual(builtin.data.requiredCategories, requiredCategoriesBySlug.civicfix);
});

test('packs parse category, price, contents, stock and active', () => {
  const row = catalog.normalizePack({ Category: 'Database', Name: 'Supabase Pack', Price: '8', Contents: 'SQL schema|RLS examples', Stock: '3', Active: 'yes', accessUrl: 'https://github.com/org/starter' }, 2);
  assert.deepEqual(row.errors, []);
  assert.equal(row.data.slug, 'supabase-pack');
  assert.deepEqual(row.data.contents, ['SQL schema', 'RLS examples']);
  assert.equal(row.data.stock, 3);
  assert.equal(row.data.active, true);
  assert.equal(catalog.normalizePack({ category: 'DB', name: 'x', price: 5, stock: '' }, 2).data.stock, null, 'blank stock = unlimited');
  assert.equal(catalog.normalizePack({ category: 'DB', name: 'x', price: 5, active: 'no' }, 2).data.active, false);
  assert.ok(catalog.normalizePack({ category: '', name: 'x', price: -1, accessUrl: 'ftp://x' }, 2).errors.length >= 3);
});

test('cheapest cost covers each category once and reports impossible ones', () => {
  const cost = cheapestCost(store, ['Tech stack', 'Database', 'Storage & media', 'Auth', 'Maps & location']);
  assert.equal(cost.total, 10 + 8 + 5 + 5 + 10);
  assert.deepEqual(cost.impossible, []);
  assert.deepEqual(cheapestCost(store, ['Quantum']).impossible, ['Quantum']);
  const soldOut = store.map(p => p.slug === 'imagekit' || p.slug === 'cloudinary' || p.slug === 'supabase-storage' ? { ...p, stock: 1, sold: 1 } : p);
  assert.equal(cheapestCost(soldOut, ['Storage & media']).total, 6, 'sold-out packs are skipped (S3 is next cheapest)');
});

test('every built-in problem statement is buildable from the default store', () => {
  for (const [slug, categories] of Object.entries(requiredCategoriesBySlug)) {
    assert.deepEqual(cheapestCost(store, categories).impossible, [], slug);
    for (const c of categories) assert.ok(CATEGORIES.includes(c), `${slug}: ${c}`);
  }
  assert.deepEqual(requiredFor({ slug: 'ps-civicfix' }), requiredCategoriesBySlug.civicfix);
  assert.deepEqual(requiredFor({ requiredCategories: ['AI', 'AI'] }), ['AI']);
});

test('the Excel template has the three sheets and every row is valid', async () => {
  const buffer = Buffer.from(await catalog.xlsxTemplate());
  const sections = await catalog.readFile(buffer, 'template.xlsx');
  const byKind = Object.fromEntries(sections.map(s => [s.kind, s]));
  assert.equal(byKind.problems.rows.length, 8);
  assert.equal(byKind.packs.rows.length, defaultPacks.length);
  assert.equal(byKind.tech.rows.length, 5);
  for (const { row, rowNumber } of byKind.problems.rows) assert.deepEqual(catalog.normalizeProblem(row, rowNumber).errors, [], `problem row ${rowNumber}`);
  for (const { row, rowNumber } of byKind.packs.rows) assert.deepEqual(catalog.normalizePack(row, rowNumber).errors, [], `pack row ${rowNumber}`);
  for (const { row, rowNumber } of byKind.tech.rows) assert.deepEqual(catalog.normalizeTech(row, rowNumber).errors, [], `extra row ${rowNumber}`);
  for (const kind of ['packs', 'tech', 'problems']) assert.equal((await catalog.readFile(Buffer.from(catalog.csvTemplate(kind)), `${kind}.csv`))[0].kind, kind);
});

test('every default pack has real access info; stock only on organiser-provided resources', () => {
  const { LEGACY_PLACEHOLDER } = require('../constants/packs');
  for (const pack of defaultPacks) {
    assert.ok(pack.accessInstructions.length > 40 && !pack.accessInstructions.includes(LEGACY_PLACEHOLDER), `${pack.slug} instructions`);
    for (const url of [pack.accessUrl, pack.docsUrl].filter(Boolean)) assert.match(url, /^https:\/\//, `${pack.slug} url`);
    const organiser = /Your instructor sends/.test(pack.accessInstructions);
    assert.equal(pack.stock !== null, organiser, `${pack.slug}: stock is set exactly when the organisers hand out keys`);
    if (!organiser) assert.ok(pack.accessUrl, `${pack.slug} needs a starter/quickstart link`);
  }
  assert.deepEqual(defaultPacks.filter(p => p.stock !== null).map(p => [p.slug, p.stock]), [['aws-s3', 4], ['llm-credits', 4], ['vector-search', 4], ['google-maps', 3]]);
});
