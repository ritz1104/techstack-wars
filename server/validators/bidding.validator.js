'use strict';

function bidBody(req) {
  const amount = Number(req.body?.amount);
  return Number.isInteger(amount) && amount > 0 && amount % 5 === 0 ? [] : ['Bid must be a positive multiple of 5 TechCoins.'];
}

module.exports = { bidBody };
