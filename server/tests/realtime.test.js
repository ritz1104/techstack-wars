'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const path = require('path');
const microCache = require('../utils/microCache');
const { isSameOrigin } = require('../config/cors');
const realtime = require('../realtime');

test('micro cache shares one load between concurrent callers and clears on demand', async () => {
  microCache.clear();
  let loads = 0;
  const loader = async () => { loads += 1; return loads; };
  const results = await Promise.all(Array.from({ length: 50 }, () => microCache.cached('k', loader, 5000)));
  assert.equal(loads, 1);
  assert.ok(results.every(value => value === 1));
  microCache.clear();
  assert.equal(await microCache.cached('k', loader, 5000), 2);
});

test('session entries survive a write-triggered clear, data entries do not', async () => {
  microCache.clear();
  await microCache.cached('session:u1', async () => 'identity', 5000, { persistent: true });
  await microCache.cached('balance:t1', async () => 100, 5000);
  microCache.clear();
  assert.equal(await microCache.cached('session:u1', async () => 'reloaded', 5000, { persistent: true }), 'identity');
  assert.equal(await microCache.cached('balance:t1', async () => 80, 5000), 80);
});

test('same-origin requests are allowed even when CLIENT_ORIGIN lists only localhost', () => {
  const req = { get: name => (name === 'host' ? 'techstack-wars.onrender.com' : undefined) };
  assert.equal(isSameOrigin('https://techstack-wars.onrender.com', req), true);
  assert.equal(isSameOrigin('https://evil.example.com', req), false);
  assert.equal(isSameOrigin('not a url', req), false);
});

test('a write notification reaches connected browsers as one coalesced event', async () => {
  // socket.io-client lives in the client package
  const { io: connect } = require(path.join(__dirname, '../../client/node_modules/socket.io-client'));
  const server = http.createServer();
  realtime.init(server, { origins: [] });
  await new Promise(resolve => server.listen(0, resolve));
  const { port } = server.address();
  const clients = Array.from({ length: 5 }, () => connect(`http://localhost:${port}`, { transports: ['websocket'] }));
  try {
    await Promise.all(clients.map(client => new Promise(resolve => client.on('connect', resolve))));
    assert.equal(realtime.connectedClients(), 5);
    const received = clients.map(client => new Promise(resolve => {
      const events = [];
      client.on('auction:changed', payload => events.push(payload));
      setTimeout(() => resolve(events), 1200);
    }));
    realtime.notify('batch-1', 'bid');
    realtime.notify('batch-1', 'bid');
    realtime.notify('batch-1', 'bid');
    const perClient = await Promise.all(received);
    for (const events of perClient) {
      assert.equal(events.length, 1, 'three quick bids should become one broadcast');
      assert.equal(events[0].batchId, 'batch-1');
      assert.ok(events[0].serverTime > 0);
    }
  } finally {
    clients.forEach(client => client.disconnect());
    realtime.close();
    await new Promise(resolve => server.close(resolve));
  }
});
