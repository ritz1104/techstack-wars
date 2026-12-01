'use strict';

const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { verifyToken } = require('../utils/jwt');
const { User } = require('../models');
const { cached } = require('../utils/microCache');

// Every live refresh makes several authenticated requests. The session lookup is kept
// for 30s: callers only use it for identity (id, role, team id, batch id), which does
// not change mid-session. Anything money-related — wallet, bids — is re-read from the
// database (bids inside their own transaction), never taken from this cached copy.
const SESSION_TTL_MS = Number(process.env.SESSION_CACHE_MS || 30000);

module.exports = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) throw new ApiError(401, 'Please sign in to continue.');
  try {
    const decoded = verifyToken(token);
    const user = await cached(`session:${decoded.id}`, () => User.findById(decoded.id).populate({ path: 'team', populate: { path: 'batch' } }), SESSION_TTL_MS, { persistent: true });
    if (!user) throw new ApiError(401, 'Session is no longer valid.');
    req.user = user;
    next();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(401, 'Session expired. Please sign in again.');
  }
});
