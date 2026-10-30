'use strict';

const jwt = require('jsonwebtoken');
const env = require('../config/env');

function signToken(user) {
  return jwt.sign({ id: user._id.toString() }, env.jwtSecret, { algorithm: env.jwtAlgorithm, expiresIn: '7d' });
}

function verifyToken(token) {
  return jwt.verify(token, env.jwtSecret, { algorithms: [env.jwtAlgorithm] });
}

module.exports = { signToken, verifyToken };
