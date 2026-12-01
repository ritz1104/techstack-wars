'use strict';

const rateLimit = require('express-rate-limit');

// A whole classroom usually shares ONE public IP (college Wi-Fi / NAT), so per-IP limits
// must be sized for ~50 students, not for one person. Bids are limited per signed-in user.
const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.AUTH_RATE_LIMIT || 400),
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many authentication attempts. Please try again later.' }
});

const bidRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: Number(process.env.BID_RATE_LIMIT_PER_USER || 60),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: req => (req.user?._id ? `user:${req.user._id}` : `ip:${req.ip}`),
  message: { message: 'Too many bid requests. Slow down for a moment.' }
});

module.exports = { authRateLimit, bidRateLimit };
