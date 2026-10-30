'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { signToken, verifyToken } = require('../utils/jwt');

test('JWT tokens verify with the configured algorithm', () => {
  const token = signToken({ _id: '507f1f77bcf86cd799439011' });
  assert.equal(verifyToken(token).id, '507f1f77bcf86cd799439011');
});

test('tampered JWT tokens are rejected', () => {
  const token = signToken({ _id: '507f1f77bcf86cd799439011' });
  assert.throws(() => verifyToken(`${token}tampered`));
});
