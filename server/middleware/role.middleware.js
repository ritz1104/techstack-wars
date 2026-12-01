'use strict';

const ApiError = require('../utils/ApiError');
const roles = require('../constants/roles');
const messages = require('../constants/messages');

function requireRole(role) {
  return (req, res, next) => req.user?.role === role ? next() : next(new ApiError(403, role === roles.ADMIN ? messages.adminRequired : messages.leaderRequired));
}

module.exports = { requireAdmin: requireRole(roles.ADMIN), requireLeader: requireRole(roles.LEADER), requireJudge: requireRole(roles.JUDGE) };
