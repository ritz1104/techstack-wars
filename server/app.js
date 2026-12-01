'use strict';

const fs = require('fs');
const path = require('path');
const logger = require('./utils/logger');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const env = require('./config/env');
const { createCorsOptions } = require('./config/cors');
const routes = require('./routes');
const notFound = require('./middleware/notFound.middleware');
const errorMiddleware = require('./middleware/error.middleware');
const realtime = require('./realtime');

// After any successful write (bid, admin action, team registration…) tell connected
// browsers to refresh. Writes are rare compared with reads, so this is cheap.
function broadcastWrites(req, res, next) {
  if (req.method === 'GET' || req.method === 'OPTIONS') return next();
  res.on('finish', () => {
    if (res.statusCode >= 400) return;
    const batchId = req.user?.team?.batch?._id || req.user?.team?.batch || req.params?.batchId || null;
    realtime.notify(req.user?.role === 'admin' ? null : batchId, `${req.method} ${req.baseUrl}${req.path}`);
  });
  next();
}

function createApp() {
  const app = express();
  // Render (and most hosts) sit behind one reverse proxy. Without this, every student
  // appears to come from the proxy's IP and they all share a single rate-limit bucket.
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 1));
  app.use(helmet());
  app.use(cors(createCorsOptions(env.clientOrigins)));
  app.use(express.json({ limit: '1mb' }));
  app.get('/api/health', (req, res) => res.json({ ok: true, app: 'TechStack Wars', time: new Date().toISOString(), liveClients: realtime.connectedClients() }));
  app.use('/api', broadcastWrites, routes);
  const dist = path.join(__dirname, '../client/dist');
  const indexHtml = path.join(dist, 'index.html');
  if (!fs.existsSync(indexHtml)) logger.error(`Frontend not built: ${indexHtml} is missing. Set the build command to "npm install && npm run build".`);
  app.use(express.static(dist, { maxAge: '1h', index: false }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) return next();
    if (!fs.existsSync(indexHtml)) {
      return res.status(503).type('text/plain').send('TechStack Wars API is running, but the frontend has not been built.\nOn Render set Build Command to: npm install && npm run build  — then redeploy.');
    }
    res.sendFile(indexHtml);
  });
  app.use(notFound);
  app.use(errorMiddleware);
  return app;
}

module.exports = createApp;
