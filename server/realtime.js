'use strict';

const { Server } = require('socket.io');
const logger = require('./utils/logger');
const microCache = require('./utils/microCache');

// Push-based live updates. The server never sends auction data over the socket:
// it only says "something in batch X changed", and each browser refetches the
// REST endpoints it already uses. That keeps one source of truth (the API) and
// means a missed socket message is harmless — the slow fallback poll catches up.

let io = null;
const pending = new Map();
// Bursts of bids within this window become one broadcast (and one refetch per browser).
const COALESCE_MS = Number(process.env.LIVE_COALESCE_MS || 500);

function init(httpServer, { origins = [] } = {}) {
  io = new Server(httpServer, {
    cors: { origin: origins, methods: ['GET', 'POST'] },
    pingInterval: 20000,
    pingTimeout: 20000
  });
  io.on('connection', socket => {
    socket.emit('hello', { serverTime: Date.now() });
    socket.on('time', (ack) => typeof ack === 'function' && ack(Date.now()));
  });
  logger.info('Realtime (Socket.IO) enabled');
  return io;
}

// Coalesce bursts (e.g. several bids in the same second) into one broadcast per batch,
// so 50 connected browsers refetch once instead of once per bid.
function notify(batchId = null, reason = 'changed') {
  microCache.clear();
  if (!io) return;
  const key = batchId ? String(batchId) : '*';
  if (pending.has(key)) return;
  pending.set(key, setTimeout(() => {
    pending.delete(key);
    // Clear again: a read that started before the write may have re-filled the cache.
    microCache.clear();
    io.emit('auction:changed', { batchId: batchId ? String(batchId) : null, reason, serverTime: Date.now() });
  }, COALESCE_MS));
}

function connectedClients() {
  return io ? io.engine.clientsCount : 0;
}

function close() {
  for (const timer of pending.values()) clearTimeout(timer);
  pending.clear();
  if (io) io.close();
  io = null;
}

module.exports = { init, notify, connectedClients, close };
