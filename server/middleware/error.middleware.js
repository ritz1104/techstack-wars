'use strict';

const logger = require('../utils/logger');

module.exports = function errorMiddleware(error, req, res, next) {
  const status = error.code === 11000 ? 409 : (error.statusCode || 500);
  // 4xx are normal during a live auction (e.g. two leads bidding the same amount); keep real errors visible.
  (status >= 500 ? logger.error : logger.info)(`${req.method} ${req.originalUrl} ${status}: ${error.message}`);
  if (error.code === 11000) return res.status(409).json({ message: 'This email or team code is already in use.' });
  return res.status(status).json({ message: status >= 500 && process.env.NODE_ENV === 'production' ? 'Something went wrong. Please try again.' : error.message });
};
