'use strict';

const env = require('./config/env');
const { connectDatabase, disconnectDatabase } = require('./config/database');
const { seedLots } = require('./services/auction.service');
const { migrateLegacyData } = require('./services/batch.service');
const { User } = require('./models');
const bcrypt = require('bcryptjs');
const createApp = require('./app');
const logger = require('./utils/logger');
const realtime = require('./realtime');
const { finalizeExpired } = require('./services/timedAuction.service');
const { recover: recoverSequences } = require('./services/auctionSequence.service');
const buildSprint = require('./services/buildSprint.service');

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
  await migrateLegacyData();
  await seedLots();
  // Stock every batch's store with the default packs and upgrade untouched placeholder packs.
  await require('./services/batch.service').getDefaultBatch();
  const { Batch } = require('./models');
  const packStore = require('./services/packStore.service');
  for (const batch of await Batch.find({ status: { $ne: 'archived' } }).select('_id')) await packStore.loadDefaults(batch._id);
  await seedAdmin();
  await finalizeExpired();
  await recoverSequences();
  const app = createApp();
  const server = await new Promise((resolve, reject) => {
    const instance = app.listen(env.port);
    instance.once('listening', () => resolve(instance));
    instance.once('error', reject);
  });
  realtime.init(server, { origins: env.clientOrigins });
  logger.info(`TechStack Wars running on port ${env.port}`);
  // Deadlines are enforced here, not in the browser. A short tick means the next
  // problem statement opens within ~2s of the previous one closing.
  let recovering = false;
  const deadlineRecovery = setInterval(async () => {
    if (recovering) return;
    recovering = true;
    try {
      const finalized = await finalizeExpired();
      const advanced = await recoverSequences();
      const sprintsClosed = await buildSprint.tick();
      if (finalized.length || advanced || sprintsClosed) realtime.notify(null, 'auction-clock');
    } catch (error) {
      logger.error(`Auction recovery failed: ${error.message}`);
    } finally {
      recovering = false;
    }
  }, Number(process.env.AUCTION_TICK_MS || 2000));
  const shutdown = async signal => {
    logger.info(`Received ${signal}; shutting down`);
    clearInterval(deadlineRecovery);
    realtime.close();
    await disconnectDatabase();
    server.close(() => process.exit(0));
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch(error => {
  if (error.code === 'EADDRINUSE') {
    logger.error(`Port ${env.port} is already in use. Stop the existing backend process or choose another PORT before starting TechStack Wars.`);
  } else {
    logger.error(`Startup failed: ${error.message}`);
  }
  disconnectDatabase().catch(cleanupError => logger.error(`Database cleanup failed: ${cleanupError.message}`))
    .finally(() => process.exit(1));
});
