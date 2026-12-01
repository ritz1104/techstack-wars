'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseImport } = require('../services/problemStatement.service');

test('CSV problem statement imports parse into rows', async () => {
  const buffer = Buffer.from('problemStatementId,title,description,openingBid,minimumBuy\nPS-TEST,Title,Description,20,20\n');
  const rows = await parseImport(buffer, 'problem-statements.csv');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].data.problemStatementId, 'PS-TEST');
  assert.equal(rows[0].valid, true);
});
