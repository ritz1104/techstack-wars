'use strict';

const authService = require('../services/auth.service');

const registerTeam = async (req, res) => res.status(201).json(await authService.registerTeam(req.body));
const joinTeam = async (req, res) => res.status(201).json(await authService.joinTeam(req.body));
const login = async (req, res) => res.json(await authService.login(req.body));

module.exports = { registerTeam, joinTeam, login };
