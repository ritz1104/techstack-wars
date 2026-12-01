'use strict';

const env = require('../config/env');
const { connectDatabase, disconnectDatabase } = require('../config/database');
const { migrateLegacyData } = require('../services/batch.service');

async function migrate() {
  await connectDatabase(env.mongoUri);
  const batch = await migrateLegacyData();
  console.log(`Migrated existing records to batch ${batch.code}.`);
  await disconnectDatabase();
}

migrate().catch(async error => {
  console.error(`Batch migration failed: ${error.message}`);
  await disconnectDatabase();
  process.exitCode = 1;
});
