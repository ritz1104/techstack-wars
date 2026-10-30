'use strict';

const ApiError = require('../utils/ApiError');

function validate(schema) {
  return (req, res, next) => {
    const result = schema(req);
    if (result.length) return next(new ApiError(400, result.join(' ')));
    next();
  };
}

module.exports = validate;
