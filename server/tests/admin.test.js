'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { requireAdmin } = require('../middleware/role.middleware');

test('non-admin users are denied by admin middleware', () => {
  let error;
  requireAdmin({ user: { role: 'member' } }, {}, value => { error = value; });
  assert.equal(error.statusCode, 403);
});
