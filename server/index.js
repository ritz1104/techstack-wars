'use strict';

const env = require('./config/env');
const { connectDatabase, disconnectDatabase } = require('./config/database');
const { seedLots } = require('./services/auction.service');
const { User } = require('./models');
const bcrypt = require('bcryptjs');
const createApp = require('./app');
const logger = require('./utils/logger');

async function seedAdmin() {
  if (!env.adminEmail || !env.adminPassword) return;
  const passwordHash = await bcrypt.hash(env.adminPassword, 12);
  const admin = await User.findOne({ email: env.adminEmail }).select('+passwordHash');
  if (!admin) {
    await User.create({ name: 'Auction Admin', email: env.adminEmail, passwordHash, role: 'admin' });
    logger.info(`Seeded admin account for ${env.adminEmail}`);
    return;
  }
  if (admin.role !== 'admin') {
    throw new Error('Configured ADMIN_EMAIL belongs to a non-admin account.');
  }
  if (!(await bcrypt.compare(env.adminPassword, admin.passwordHash))) {
    admin.passwordHash = passwordHash;
    await admin.save();
    logger.info(`Updated configured admin password for ${env.adminEmail}`);
  }
}

async function start() {
  await connectDatabase(env.mongoUri);
  await seedLots();
  await seedAdmin();
  const server = createApp().listen(env.port, () => logger.info(`TechStack Wars running on port ${env.port}`));
  const shutdown = async signal => {
    logger.info(`Received ${signal}; shutting down`);
    await disconnectDatabase();
    server.close(() => process.exit(0));
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch(error => {
  logger.error(`Startup failed: ${error.message}`);
  process.exit(1);
});
