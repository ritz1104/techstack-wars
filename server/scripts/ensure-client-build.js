'use strict';

// Runs after `npm install`. On Render (RENDER=true is set automatically) the React app must be
// built during deploy, because client/dist is not committed. This makes a plain `npm install`
// build command work too, so the site never boots without its frontend.
// Locally it does nothing unless BUILD_CLIENT_ON_INSTALL=1.

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// Guard against re-entry: the nested client install must never trigger this script again.
if (process.env.TSW_CLIENT_BUILD_RUNNING) process.exit(0);

const onRender = Boolean(process.env.RENDER);
const forced = process.env.BUILD_CLIENT_ON_INSTALL === '1';
if (!onRender && !forced) process.exit(0);

const root = path.join(__dirname, '../..');
const client = path.join(root, 'client');
if (!fs.existsSync(path.join(client, 'package.json'))) {
  console.log('[postinstall] No client folder found; skipping frontend build.');
  process.exit(0);
}

// Drop the npm_* variables the parent `npm install` injects; otherwise the nested npm
// inherits the parent's project settings instead of using client/package.json.
const childEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^npm_/i.test(key)));
Object.assign(childEnv, { TSW_CLIENT_BUILD_RUNNING: '1', NODE_ENV: 'development' });
const run = command => execSync(command, { cwd: client, stdio: 'inherit', env: childEnv });
console.log('[postinstall] Building the React frontend into client/dist…');
run('npm install --include=dev --no-audit --no-fund');
run('npm run build');
if (!fs.existsSync(path.join(client, 'dist', 'index.html'))) {
  console.error('[postinstall] Frontend build finished but client/dist/index.html is missing.');
  process.exit(1);
}
console.log('[postinstall] Frontend ready.');
