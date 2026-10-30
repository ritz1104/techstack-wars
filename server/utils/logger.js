'use strict';

function info(message) {
  console.log(`[info] ${message}`);
}

function error(message) {
  console.error(`[error] ${message}`);
}

module.exports = { info, error };
