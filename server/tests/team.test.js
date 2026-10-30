'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const generateInviteCode = require('../utils/generateInviteCode');

test('invite codes are uppercase and six-to-eight characters long', () => {
  const code = generateInviteCode();
  assert.match(code, /^[A-F0-9]{8}$/);
});
