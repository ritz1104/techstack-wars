'use strict';

// Browsers send an Origin header on same-origin POST/PUT requests too. On Render the
// frontend and API share one host, so same-origin requests must always be allowed,
// even when CLIENT_ORIGIN still only lists the local Vite URL.
function isSameOrigin(origin, req) {
  try {
    return new URL(origin).host === req.get('host');
  } catch {
    return false;
  }
}

function createCorsOptions(origins) {
  return (req, callback) => {
    const origin = req.get('origin');
    const base = {
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      optionsSuccessStatus: 204
    };
    if (!origin || origins.includes(origin) || isSameOrigin(origin, req)) return callback(null, { ...base, origin: true });
    const error = new Error('Origin is not allowed by CORS.');
    error.statusCode = 403;
    return callback(error);
  };
}

module.exports = { createCorsOptions, isSameOrigin };
