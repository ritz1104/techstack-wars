'use strict';

require('dotenv').config();

const required = ['MONGODB_URI', 'JWT_SECRET'];
const missing = required.filter(name => !String(process.env[name] || '').trim());
const jwtSecret = String(process.env.JWT_SECRET || '').trim();

if (missing.length || jwtSecret.length < 32) {
  const reason = missing.length ? `Missing required environment variables: ${missing.join(', ')}` : 'JWT_SECRET must be at least 32 characters long.';
  throw new Error(reason);
}

module.exports = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 10000),
  mongoUri: process.env.MONGODB_URI,
  jwtSecret,
  jwtAlgorithm: 'HS256',
  clientOrigins: String(process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map(value => value.trim()).filter(Boolean),
  adminEmail: String(process.env.ADMIN_EMAIL || '').toLowerCase().trim(),
  adminPassword: process.env.ADMIN_PASSWORD || ''
};
