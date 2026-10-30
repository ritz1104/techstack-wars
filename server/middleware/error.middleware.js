'use strict';

const logger = require('../utils/logger');

module.exports = function errorMiddleware(error, req, res, next) {
  logger.error(`${req.method} ${req.originalUrl}: ${error.message}`);
  if (error.code === 11000) return res.status(409).json({ message: 'This email or team code is already in use.' });
  const status = error.statusCode || 500;
  return res.status(status).json({ message: status >= 500 && process.env.NODE_ENV === 'production' ? 'Something went wrong. Please try again.' : error.message });
};
