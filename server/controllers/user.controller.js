'use strict';

const userService = require('../services/user.service');
const authService = require('../services/auth.service');

async function me(req, res) {
  const result = await userService.currentUser(req.user._id);
  res.json({ user: authService.safeUser(result.user), team: result.team });
}

async function balance(req, res) {
  const result = await userService.currentUser(req.user._id);
  if (!result.team) return res.json({ team: null });
  res.json({ team: result.team });
}

module.exports = { me, balance };
