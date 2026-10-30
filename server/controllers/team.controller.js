'use strict';

const userService = require('../services/user.service');

async function balance(req, res) {
  const result = await userService.currentUser(req.user._id);
  res.json({ team: result.team });
}

module.exports = { balance };
