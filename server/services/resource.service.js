'use strict';

const { Resource, ResourceAllocation, Team } = require('../models');
const ApiError = require('../utils/ApiError');

function checkUrl(value) {
  if (!value) return;
  try { const url = new URL(value); if (!['http:', 'https:'].includes(url.protocol)) throw new Error(); } catch { throw new ApiError(400, 'Documentation URL must be a valid HTTP or HTTPS URL.'); }
}
async function create(batchId, input) {
  const quantity = Number(input.quantityAvailable);
  if (!Number.isInteger(quantity) || quantity < 0) throw new ApiError(400, 'Quantity available must be a non-negative integer.');
  checkUrl(input.documentationUrl);
  try {
    return await Resource.create({ batch: batchId, name: String(input.name || '').trim(), description: String(input.description || '').trim(), category: String(input.category || '').trim(), quantityAvailable: quantity, openingBid: Number(input.openingBid), minimumIncrement: Number(input.minimumIncrement || 5), usageLimits: String(input.usageLimits || '').trim(), documentationUrl: input.documentationUrl || '', activationInstructions: String(input.activationInstructions || '').trim() });
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'A resource with that name already exists in this batch.');
    throw error;
  }
}
async function list(batchId) { return Resource.find({ batch: batchId }).sort({ name: 1 }); }
async function allocationsForTeam(teamId) { return ResourceAllocation.find({ team: teamId, status: 'allocated' }).populate('resource'); }
async function allocationsForAdmin(batchId) { return ResourceAllocation.find({ batch: batchId, status: 'allocated' }).populate('resource').populate('team', 'name'); }
module.exports = { create, list, allocationsForTeam, allocationsForAdmin };
