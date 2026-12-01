'use strict';

const adminService = require('../services/admin.service');

const close = async (req, res) => res.json({ message: 'Lot closed.', lot: await adminService.closeLot(req.params.id) });
const reopen = async (req, res) => res.json({ message: 'Lot reopened.', lot: await adminService.reopenLot(req.params.id) });
const reset = async (req, res) => { await adminService.resetAuction(req.query.batchId); res.json({ message: 'Auction reset. All lots are open and team balances are restored.' }); };
const summary = async (req, res) => res.json(await adminService.summary());

module.exports = { close, reopen, reset, summary };
