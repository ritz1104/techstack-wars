'use strict';

const crypto = require('crypto');

module.exports = function generateInviteCode() {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
};
