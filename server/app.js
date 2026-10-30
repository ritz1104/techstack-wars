'use strict';

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const env = require('./config/env');
const { createCorsOptions } = require('./config/cors');
const routes = require('./routes');
const notFound = require('./middleware/notFound.middleware');
const errorMiddleware = require('./middleware/error.middleware');

function createApp() {
  const app = express();
  app.use(helmet());
  app.use(cors(createCorsOptions(env.clientOrigins)));
  app.use(express.json({ limit: '1mb' }));
  app.get('/api/health', (req, res) => res.json({ ok: true, app: 'TechStack Wars', time: new Date().toISOString() }));
  app.use('/api', routes);
  app.use(express.static(path.join(__dirname, '../client/dist')));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(__dirname, '../client/dist/index.html'));
  });
  app.use(notFound);
  app.use(errorMiddleware);
  return app;
}

module.exports = createApp;
