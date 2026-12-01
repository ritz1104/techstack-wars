'use strict';
// 50-student live-auction load test against a throwaway in-memory MongoDB replica set.
// It never touches the database in your .env. Run: npm run loadtest
// Tunables: SIM_TEAMS (10), SIM_LOTS (10), SIM_DURATION seconds per problem statement (15).
const path = require('path');
const crypto = require('crypto');
const { spawn, execSync } = require('child_process');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const PROJECT = path.resolve(__dirname, '../..');
const { io } = require(path.join(PROJECT, 'client/node_modules/socket.io-client'));
const mongoose = require(path.join(PROJECT, 'node_modules/mongoose'));

const TEAMS = Number(process.env.SIM_TEAMS || 10);
const MEMBERS_PER_TEAM = 4;
const LOTS = Number(process.env.SIM_LOTS || 10);
const DURATION = Number(process.env.SIM_DURATION || 15);
const PORT = 18000 + Math.floor(Math.random() * 1000);
const BASE = `http://localhost:${PORT}`;
const ADMIN = { email: 'admin@loadtest.local', password: crypto.randomBytes(12).toString('hex') };

const stats = { req: {}, status: {}, events: 0, eventDelay: [], visibility: [], bids: { ok: 0, rejected: {}, }, opsPerSec: [], proc: [] };
const rec = (name, ms, status) => { (stats.req[name] ||= []).push(ms); stats.status[status] = (stats.status[status] || 0) + 1; };
const pct = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))]); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function api(name, p, { token, method = 'GET', body } = {}) {
  const t = performance.now();
  const res = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', Origin: BASE, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  rec(name, performance.now() - t, res.status);
  if (!res.ok) { const e = new Error(data.message || res.status); e.status = res.status; throw e; }
  return data;
}

const latestBids = []; // { lot, amount, t }

class Browser {
  constructor(token, role) { this.token = token; this.role = role; this.inFlight = false; this.queued = false; this.view = null; this.seen = new Set(); }
  async refresh() {
    if (this.inFlight) { this.queued = true; return; }
    this.inFlight = true;
    try {
      const me = await api('me', '/api/auth/me', { token: this.token });
      const b = me.team.batch._id || me.team.batch;
      const [, , , seq] = await Promise.all([
        api('lots', `/api/lots?batchId=${b}`), api('recentBids', `/api/bids/recent?batchId=${b}`), api('leaderboard', `/api/teams/leaderboard?batchId=${b}`),
        api('problemAuction', `/api/batches/${b}/problem-auction`, { token: this.token })
      ]);
      if (this.role === 'leader') await api('submission', '/api/submissions/mine', { token: this.token }).catch(() => {});
      const phase = me.team?.batch?.phase;
      const ws = this.role === 'admin' || ['registration', 'registration_closed', 'problem_auction', 'resource_auction'].includes(phase) ? (this.view?.ws && phase ? { ...this.view.ws, batch: { ...this.view.ws.batch, phase } } : null) : await api('workspace', '/api/team/workspace', { token: this.token });
      this.view = { me, seq, ws };
      const lot = seq.sequence?.currentAuction?.lot;
      const now = Date.now();
      for (const bid of latestBids) {
        const key = `${bid.lot}:${bid.amount}`;
        if (!this.seen.has(key) && lot && String(lot._id) === bid.lot && lot.currentBid >= bid.amount) { this.seen.add(key); stats.visibility.push(now - bid.t); }
      }
    } catch { /* counted in stats */ }
    finally {
      this.inFlight = false;
      if (this.queued) { this.queued = false; setTimeout(() => this.refresh(), 50); }
    }
  }
  connect() {
    this.socket = io(BASE, { transports: ['websocket'] });
    this.socket.on('auction:changed', p => { stats.events++; stats.eventDelay.push(Date.now() - p.serverTime); setTimeout(() => this.refresh(), Math.random() * 400); });
    this.poll = setInterval(() => this.refresh(), 20000);
    return new Promise(r => this.socket.on('connect', r));
  }
  close() { clearInterval(this.poll); this.socket?.disconnect(); }
}

async function main() {
  console.log('Starting in-memory MongoDB replica set…');
  const repl = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  const uri = repl.getUri('tsw_loadtest');
  const server = spawn(process.execPath, ['server/index.js'], { cwd: PROJECT, env: { ...process.env, MONGODB_URI: uri, PORT: String(PORT), JWT_SECRET: crypto.randomBytes(32).toString('hex'), ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, NODE_ENV: 'production', CLIENT_ORIGIN: BASE } });
  let serverErrors = 0; const serverLog = [];
  server.stdout.on('data', d => serverLog.push(String(d)));
  server.stderr.on('data', d => { serverErrors++; serverLog.push('ERR ' + String(d)); });
  const cleanup = async () => { try { server.kill(); } catch {} await repl.stop(); };
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/health`); break; } catch { await sleep(500); } }
    const monitor = mongoose.createConnection(uri); await monitor.asPromise();
    let lastOps = null;
    const opsTimer = setInterval(async () => {
      try {
        const s = await monitor.db.admin().command({ serverStatus: 1 });
        const o = s.opcounters; const total = o.insert + o.query + o.update + o.delete + o.getmore + o.command;
        if (lastOps !== null) stats.opsPerSec.push(total - lastOps); lastOps = total;
      } catch {}
    }, 1000);
    const procTimer = setInterval(() => {
      try { const out = execSync(`powershell -NoProfile -Command "$p=Get-Process -Id ${server.pid}; '{0} {1}' -f $p.CPU,$p.WorkingSet64"`).toString().trim().split(' '); stats.proc.push({ t: Date.now(), cpu: Number(out[0]), mem: Number(out[1]) }); } catch {}
    }, 5000);

    // Admin setup
    const admin = await api('login', '/api/auth/login', { method: 'POST', body: ADMIN });
    const T = admin.token;
    const { batch } = await api('admin', '/api/admin/batches', { token: T, method: 'POST', body: { name: 'Load test', code: 'LOADTEST', startingCredits: 100 } });
    await api('admin', `/api/admin/batches/${batch._id}`, { token: T, method: 'PATCH', body: { status: 'active' } });
    for (let i = 1; i <= LOTS; i++) await api('admin', `/api/admin/batches/${batch._id}/problem-statements`, { token: T, method: 'POST', body: { problemStatementId: `PS-${i}`, title: `Challenge ${i}`, description: `Problem ${i}`, openingBid: 10, minimumBuy: 20, category: 'General', difficulty: 'Intermediate' } });

    // 50 students register at the same moment, from one IP (like a classroom)
    console.log(`Registering ${TEAMS} leads, then ${TEAMS * MEMBERS_PER_TEAM} members simultaneously…`);
    let t0 = Date.now();
    const leads = await Promise.all(Array.from({ length: TEAMS }, (_, i) => api('register', '/api/auth/register-team', { method: 'POST', body: { name: `Lead ${i}`, email: `lead${i}@loadtest.local`, password: 'password123', teamName: `Team ${i}`, batchCode: 'loadtest' } })));
    const leadSignupMs = Date.now() - t0; t0 = Date.now();
    const members = await Promise.all(leads.flatMap((l, i) => Array.from({ length: MEMBERS_PER_TEAM }, (_, j) => api('join', '/api/auth/join-team', { method: 'POST', body: { name: `M${i}-${j}`, email: `m${i}-${j}@loadtest.local`, password: 'password123', inviteCode: l.team.inviteCode } }))));
    const memberSignupMs = Date.now() - t0;
    if (leads.some(l => String(l.team.batch) !== String(batch._id))) throw new Error('A team did not land in the LOADTEST batch');

    const browsers = [new Browser(T, 'admin'), ...leads.map(l => Object.assign(new Browser(l.token, 'leader'), { lead: l })), ...members.map(m => new Browser(m.token, 'member'))];
    await Promise.all(browsers.map(b => b.connect()));
    const health = await api('health', '/api/health');
    console.log(`${browsers.length} browsers connected (server reports ${health.liveClients} live sockets)`);
    await Promise.all(browsers.filter(b => b.role !== 'admin').map(b => b.refresh()));

    // Sequential auction
    const sprintChecks = [];
    const oid = new mongoose.Types.ObjectId(batch._id);
    const resetChecks = sprintChecks; // reported together
    async function cleanState(label) {
      const db = monitor.db;
      const [bidCount, auctions, dirtyLots, dirtyTeams, seq] = await Promise.all([
        db.collection('bids').countDocuments({ batch: oid }),
        db.collection('timedauctions').countDocuments({ batch: oid }),
        db.collection('auctionlots').countDocuments({ batch: oid, $or: [{ status: 'closed' }, { currentBid: { $ne: 0 } }, { winningTeam: { $ne: null } }] }),
        db.collection('teams').countDocuments({ batch: oid, $or: [{ spent: { $ne: 0 } }, { projectLot: { $ne: null } }] }),
        db.collection('auctionsequences').findOne({ batch: oid })
      ]);
      const issues = [];
      if (bidCount) issues.push(`${bidCount} bids left`);
      if (auctions) issues.push(`${auctions} timed auctions left`);
      if (dirtyLots) issues.push(`${dirtyLots} lots not reopened`);
      if (dirtyTeams) issues.push(`${dirtyTeams} teams not restored`);
      if (seq && (seq.status !== 'draft' || seq.completedResults.length || seq.currentAuction)) issues.push(`sequence is ${seq.status} with ${seq.completedResults.length} results`);
      if (issues.length) resetChecks.push(`${label}: ${issues.join(', ')}`);
      return !issues.length;
    }
    const resetUrl = `/api/admin/batches/${batch._id}/auction/reset`;
    await api('admin', `/api/batches/${batch._id}/problem-auction/configure`, { token: T, method: 'POST', body: { durationSeconds: 6, transitionDelaySeconds: 1, startingBid: 10, minimumIncrement: 5 } });

    // Reset scenario 1: reset in the middle of a live lot that already has a bid.
    console.log('Reset test: resetting in the middle of a live lot…');
    await api('admin', `/api/batches/${batch._id}/problem-auction/start`, { token: T, method: 'POST', body: {} });
    const live = await api('admin', `/api/batches/${batch._id}/problem-auction`, { token: T });
    await api('BID', `/api/lots/${live.sequence.currentAuction.lot._id}/bid`, { token: browsers[1].token, method: 'POST', body: { amount: 10 } });
    await api('admin', resetUrl, { token: T, method: 'POST', body: {} });
    await sleep(9000); // longer than the 6s lot: the old timer must NOT award anything
    await cleanState('Reset mid-auction');
    await sleep(1500);
    const sawDraft = browsers.filter(b => b.role !== 'admin' && b.view?.seq?.sequence?.status !== 'draft').length;
    if (sawDraft) resetChecks.push(`${sawDraft} students still saw the old auction after reset`);

    async function runAuction(duration, label) {
      await api('admin', `/api/batches/${batch._id}/problem-auction/configure`, { token: T, method: 'POST', body: { durationSeconds: duration, transitionDelaySeconds: 3, startingBid: 10, minimumIncrement: 5 } });
      await api('admin', `/api/batches/${batch._id}/problem-auction/start`, { token: T, method: 'POST', body: {} });
      console.log(`${label}: ${LOTS} problem statements x ${duration}s`);
      const started = Date.now();
      let done = false;
      const bidders = browsers.filter(b => b.role === 'leader').map(async b => {
        while (!done) {
          await sleep(400 + Math.random() * 2000);
          const seq = b.view?.seq?.sequence; const auction = seq?.currentAuction; const lot = auction?.lot;
          if (!lot || auction.state !== 'active') continue;
          const myId = String(b.view.me.team.id);
          if (!auction.eligibleTeams.some(id => String(id) === myId)) continue;
          if (String(lot.currentLeaderTeam?._id || '') === myId) continue;
          const next = (lot.currentBid ? lot.currentBid + 5 : 10) + (Math.random() < 0.3 ? 5 : 0);
          if (next + lot.minimumBuy > b.view.me.team.available + 0 || next > 40 + Math.random() * 30) continue;
          try {
            await api('BID', `/api/lots/${lot._id}/bid`, { token: b.token, method: 'POST', body: { amount: next } });
            stats.bids.ok++; latestBids.push({ lot: String(lot._id), amount: next, t: Date.now() });
            b.refresh();
          } catch (e) { const k = `${e.status} ${String(e.message).slice(0, 50)}`; stats.bids.rejected[k] = (stats.bids.rejected[k] || 0) + 1; }
        }
      });
      while (true) {
        await sleep(2000);
        const s = await api('admin', `/api/batches/${batch._id}/problem-auction`, { token: T });
        process.stdout.write(`\r  status=${s.sequence.status} lot ${s.sequence.currentIndex + 1}/${LOTS} done=${s.sequence.completedResults.length} bids=${stats.bids.ok}   `);
        if (['completed', 'cancelled'].includes(s.sequence.status) || Date.now() - started > LOTS * (duration + 15) * 1000) break;
      }
      done = true; await Promise.all(bidders); await sleep(1500);
      console.log('');
      return Math.round((Date.now() - started) / 1000);
    }

    // Reset scenario 2: a full auction finishes, the admin resets, and runs it again.
    await runAuction(Math.max(5, Math.round(DURATION / 2)), 'First auction (will be reset)');
    try { await api('admin', `/api/admin/batches/${batch._id}/build-sprint/start`, { token: T, method: 'POST', body: { durationMinutes: 60, autoBuyPacks: true } }); } catch {}
    await sleep(1000);
    console.log('Reset test: resetting a completed auction (with a running build sprint)…');
    await api('admin', resetUrl, { token: T, method: 'POST', body: {} });
    await cleanState('Reset after completed auction');
    const phaseAfter = (await monitor.db.collection('batches').findOne({ _id: oid })).phase;
    if (phaseAfter !== 'problem_auction') resetChecks.push(`Batch phase after reset is ${phaseAfter}, expected problem_auction`);
    await sleep(2000);

    latestBids.length = 0; stats.visibility.length = 0; // lots are reused after reset; measure the real auction only
    const startAt = Date.now();
    const auctionPromise = runAuction(DURATION, 'Auction after reset');
    await sleep(500);
    try { await api('admin', `/api/admin/batches/${batch._id}/build-sprint/start`, { token: T, method: 'POST', body: { durationMinutes: 60 } }); sprintChecks.push('Sprint started while the auction was still running'); }
    catch (e) { if (e.status !== 400) sprintChecks.push(`Unexpected ${e.status} starting sprint during auction`); }
    await auctionPromise;
    const auctionSeconds = Math.round((Date.now() - startAt) / 1000);

    // ---- Build sprint scenario ----
    const sprintUrl = `/api/admin/batches/${batch._id}/build-sprint`;
    console.log('Build sprint: starting…');
    const late = await api('register', '/api/auth/register-team', { method: 'POST', body: { name: 'Late Lead', email: 'late@loadtest.local', password: 'password123', teamName: 'Late Team', batchCode: 'LOADTEST' } });
    try { await api('admin', `${sprintUrl}/start`, { token: T, method: 'POST', body: { durationMinutes: 60, graceMinutes: 10 } }); sprintChecks.push('Sprint started without confirming the team that has no problem statement'); }
    catch (e) { if (e.status !== 409 || !/Late Team/.test(e.message)) sprintChecks.push(`Expected 409 naming Late Team, got ${e.status} ${e.message}`); }
    await api('admin', `${sprintUrl}/start`, { token: T, method: 'POST', body: { durationMinutes: 60, graceMinutes: 10, override: true, autoBuyPacks: true } });
    await sleep(2500);
    const students = browsers.filter(b => b.role !== 'admin');
    const notSwitched = students.filter(b => b.view?.ws?.batch?.phase !== 'build_sprint').length;
    if (notSwitched) sprintChecks.push(`${notSwitched} students still did not see build_sprint 2.5s after start`);
    const soldLots = new Map((await monitor.db.collection('timedauctions').find({ batch: oid, state: 'sold' }).toArray()).map(a => [String(a.winningTeam), String(a.lot)]));
    for (const b of students) {
      const teamId = String(b.view.me.team.id);
      if (String(b.view.ws.project?.id || '') !== (soldLots.get(teamId) || '')) sprintChecks.push(`${b.view.me.user.name} sees the wrong problem statement`);
    }
    const leaders = browsers.filter(b => b.role === 'leader');
    await Promise.all(leaders.map((b, i) => api('draft', '/api/submissions/mine/draft', { token: b.token, method: 'PUT', body: { projectName: `Project ${i}`, projectDescription: 'Built during the sprint', githubUrl: `https://github.com/example/team-${i}`, techStack: ['React', 'Express'] } })));
    try { await api('draft', '/api/submissions/mine/draft', { token: students.find(b => b.role === 'member').token, method: 'PUT', body: { projectName: 'x' } }); sprintChecks.push('A team member was able to edit the submission'); } catch (e) { if (e.status !== 403) sprintChecks.push(`Member draft: expected 403, got ${e.status}`); }
    await sleep(2500);
    const staleMembers = students.filter(b => b.role === 'member' && !/github\.com\/example\/team-/.test(b.view?.ws?.submission?.githubUrl || '')).length;
    if (staleMembers) sprintChecks.push(`${staleMembers} members did not see their lead's draft within 2.5s`);
    let progress = await api('admin', sprintUrl, { token: T });
    if (progress.teams.filter(t => t.submission).length !== TEAMS) sprintChecks.push(`Admin sees ${progress.teams.filter(t => t.submission).length} drafts, expected ${TEAMS}`);
    console.log('Build sprint: forcing the deadline to pass…');
    await monitor.db.collection('batches').updateOne({ _id: oid }, { $set: { buildSprintDeadline: new Date(Date.now() - 1000) } });
    await sleep(4000);
    const notClosed = students.filter(b => b.view?.ws?.batch?.phase !== 'submission_closed').length;
    if (notClosed) sprintChecks.push(`${notClosed} students did not see the sprint auto-close`);
    try { await api('draft', '/api/submissions/mine/draft', { token: leaders[0].token, method: 'PUT', body: { projectName: 'late edit' } }); sprintChecks.push('Draft accepted after the sprint closed'); } catch (e) { if (e.status !== 400) sprintChecks.push(`Late draft: expected 400, got ${e.status}`); }
    const half = leaders.slice(0, Math.ceil(leaders.length / 2));
    await Promise.all(half.map((b, i) => api('finalize', '/api/submissions/mine/finalize', { token: b.token, method: 'POST', body: { projectName: `Project ${i}`, projectDescription: 'Final', githubUrl: `https://github.com/example/team-${i}`, packsConfirmed: true } }).catch(e => sprintChecks.push(`Finalize in grace period failed: ${e.message}`))));
    await monitor.db.collection('batches').updateOne({ _id: oid }, { $set: { submissionDeadline: new Date(Date.now() - 1000) } });
    try { await api('finalize', '/api/submissions/mine/finalize', { token: leaders.at(-1).token, method: 'POST', body: { projectName: 'p', projectDescription: 'd', githubUrl: 'https://github.com/example/late' } }); sprintChecks.push('Final submission accepted after the deadline'); } catch (e) { if (e.status !== 400) sprintChecks.push(`Late finalize: expected 400, got ${e.status}`); }
    await api('admin', `${sprintUrl}/extend`, { token: T, method: 'POST', body: { minutes: 15 } });
    progress = await api('admin', sprintUrl, { token: T });
    if (progress.batch.phase !== 'build_sprint') sprintChecks.push('Extending a closed sprint did not reopen it');
    await api('admin', `${sprintUrl}/end`, { token: T, method: 'POST', body: {} });
    progress = await api('admin', sprintUrl, { token: T });
    if (progress.batch.phase !== 'submission_closed') sprintChecks.push('Ending the sprint did not close it');
    const locked = progress.teams.filter(t => t.submission?.finalSubmittedAt).length;
    if (locked !== half.length) sprintChecks.push(`Admin sees ${locked} locked submissions, expected ${half.length}`);
    try { await api('admin', resetUrl, { token: T, method: 'POST', body: {} }); sprintChecks.push('Reset was allowed after teams locked final submissions'); }
    catch (e) { if (e.status !== 409) sprintChecks.push(`Reset with locked submissions: expected 409, got ${e.status}`); }
    console.log(`Build sprint: ${sprintChecks.length ? sprintChecks.length + ' problem(s)' : 'all checks passed'}`);

    // Correctness checks straight from the database
    const db = monitor.db;
    const teams = await db.collection('teams').find({ batch: new mongoose.Types.ObjectId(batch._id) }).toArray();
    const timed = await db.collection('timedauctions').find({ batch: new mongoose.Types.ObjectId(batch._id) }).toArray();
    const seq = await db.collection('auctionsequences').findOne({ batch: new mongoose.Types.ObjectId(batch._id) });
    const problems = [...sprintChecks];
    const winners = timed.filter(a => a.state === 'sold').map(a => String(a.winningTeam));
    if (new Set(winners).size !== winners.length) problems.push('A team won more than one problem statement');
    for (const team of teams) {
      const userCount = await db.collection('users').countDocuments({ team: team._id });
      if (team.name !== 'Late Team' && team.members.length !== 1 + MEMBERS_PER_TEAM || userCount !== team.members.length) problems.push(`${team.name}: ${team.members.length} members listed, ${userCount} users`);
      const won = timed.filter(a => a.state === 'sold' && String(a.winningTeam) === String(team._id));
      const bought = await db.collection('packpurchases').find({ team: team._id }).toArray();
      const spent = won.reduce((s, a) => s + a.winningBid, 0) + bought.reduce((s, p) => s + p.price, 0);
      if (spent !== team.spent) problems.push(`${team.name}: spent ${team.spent} but winning bids + packs total ${spent}`);
      if (won.length) {
        const have = new Set(bought.map(p => p.category));
        const lot = await db.collection('auctionlots').findOne({ _id: won[0].lot });
        const missing = (lot.requiredCategories || []).filter(c => !have.has(c));
        if (missing.length) problems.push(`${team.name}: won a problem statement but is missing packs for ${missing.join(', ')}`);
      }
      if (team.startingCredits - team.spent - team.projectReserve < 0) problems.push(`${team.name}: negative balance`);
      if (won.length && String(team.projectLot) !== String(won[0].lot)) problems.push(`${team.name}: projectLot mismatch`);
    }
    const finalizeLag = timed.filter(a => a.deadline && a.finalizedAt).map(a => a.finalizedAt - a.deadline);
    if (seq.status !== 'completed') problems.push(`Sequence ended as ${seq.status}`);
    if (seq.completedResults.length !== LOTS) problems.push(`Only ${seq.completedResults.length}/${LOTS} lots completed`);

    clearInterval(opsTimer); clearInterval(procTimer);
    browsers.forEach(b => b.close());
    await monitor.close();

    // Report
    const all = Object.values(stats.req).flat();
    const cpuSec = stats.proc.length > 1 ? stats.proc.at(-1).cpu - stats.proc[0].cpu : 0;
    const wall = stats.proc.length > 1 ? (stats.proc.at(-1).t - stats.proc[0].t) / 1000 : 1;
    const report = {
      setup: { browsers: browsers.length, teams: TEAMS, lots: LOTS, lotSeconds: DURATION, auctionWallSeconds: auctionSeconds },
      signup: { leadsConcurrentMs: leadSignupMs, membersConcurrentMs: memberSignupMs },
      requests: { total: all.length, p50: pct(all, 50), p95: pct(all, 95), p99: pct(all, 99), max: pct(all, 100), byStatus: stats.status },
      perEndpointP95: Object.fromEntries(Object.entries(stats.req).map(([k, v]) => [k, `${v.length} req, p50 ${pct(v, 50)}ms, p95 ${pct(v, 95)}ms`])),
      bids: stats.bids,
      liveUpdates: { eventsDelivered: stats.events, pushDelayP50: pct(stats.eventDelay, 50), pushDelayP95: pct(stats.eventDelay, 95), bidVisibleOnOtherScreensP50: pct(stats.visibility, 50), p95: pct(stats.visibility, 95), max: pct(stats.visibility, 100), samples: stats.visibility.length },
      auctionClock: { finalizeAfterDeadlineP50: pct(finalizeLag, 50), max: pct(finalizeLag, 100) },
      mongo: { opsPerSecAvg: Math.round(stats.opsPerSec.reduce((a, b) => a + b, 0) / Math.max(1, stats.opsPerSec.length)), opsPerSecPeak: Math.max(0, ...stats.opsPerSec), secondsOver100: stats.opsPerSec.filter(x => x > 100).length, secondsSampled: stats.opsPerSec.length },
      server: { avgCpuPercentOfOneCore: Math.round(cpuSec / wall * 100), peakMemMB: Math.round(Math.max(0, ...stats.proc.map(p => p.mem)) / 1e6), stderrLines: serverErrors },
      results: seq.completedResults.map(r => `${r.status}${r.winningTeam ? ' ' + teams.find(t => String(t._id) === String(r.winningTeam))?.name + ' @' + r.winningBid : ''}`),
      correctnessProblems: problems
    };
    console.log(JSON.stringify(report, null, 2));
    if (serverErrors) console.log('--- server stderr ---\n' + serverLog.filter(l => l.startsWith('ERR')).slice(0, 15).join(''));
  } finally { await cleanup(); }
}

main().catch(e => { console.error('SIM FAILED', e); process.exit(1); });
