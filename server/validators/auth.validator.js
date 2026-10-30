'use strict';

function authBody(req) {
  const body = req.body || {};
  const required = req.path.endsWith('login') ? ['email', 'password'] : req.path.endsWith('join-team') ? ['name', 'email', 'password', 'inviteCode'] : ['name', 'email', 'password', 'teamName'];
  const missing = required.filter(key => !String(body[key] || '').trim());
  if (missing.length) return [`${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} required.`];
  if (String(body.password).length < 8) return ['Use a password with at least 8 characters.'];
  return [];
}

module.exports = { authBody };
