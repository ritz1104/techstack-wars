'use strict';
// End-to-end check of catalog import (CSV/XLSX) and the compulsory tech pack, against the real
// server and a throwaway in-memory MongoDB. Never touches the database in .env.
// Run: npm run test:e2e
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const ROOT = path.resolve(__dirname, '../..');
const PORT = 19000 + Math.floor(Math.random() * 900);
const BASE = `http://localhost:${PORT}`;
const ADMIN = { email: 'admin@e2e.local', password: crypto.randomBytes(10).toString('hex') };
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  → ${detail}`}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function api(p, { token, method = 'GET', body, form } = {}) {
  const res = await fetch(BASE + p, { method, headers: { Origin: BASE, ...(form ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: form || (body ? JSON.stringify(body) : undefined) });
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data };
}
const upload = (token, batchId, buffer, name) => { const form = new FormData(); form.append('file', new Blob([buffer]), name); return api(`/api/admin/batches/${batchId}/catalog/import/preview`, { token, method: 'POST', form }); };

async function main() {
  const repl = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  const server = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, MONGODB_URI: repl.getUri('tsw_e2e'), PORT: String(PORT), JWT_SECRET: crypto.randomBytes(32).toString('hex'), ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, NODE_ENV: 'production', CLIENT_ORIGIN: BASE } });
  const errors = []; server.stderr.on('data', d => errors.push(String(d)));
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/health`); break; } catch { await sleep(500); } }
    const T = (await api('/api/auth/login', { method: 'POST', body: ADMIN })).data.token;
    const batch = (await api('/api/admin/batches', { token: T, method: 'POST', body: { name: 'E2E', code: 'E2E', startingCredits: 100 } })).data.batch;
    await api(`/api/admin/batches/${batch._id}`, { token: T, method: 'PATCH', body: { status: 'active' } });
    const B = batch._id;

    // ---- Import ----
    const xlsx = await api(`/api/admin/batches/${B}/catalog/template?format=xlsx`, { token: T });
    check('Excel template downloads with admin token', xlsx.status === 200 && xlsx.data.length > 5000, xlsx.status);
    check('Template download is refused without login', (await api(`/api/admin/batches/${B}/catalog/template?format=xlsx`)).status === 401);
    let pre = await upload(T, B, xlsx.data, 'catalog.xlsx');
    check('Excel preview: 8 problem statements + 18 tech items, no errors', pre.status === 200 && pre.data.summary.problems.create === 8 && pre.data.summary.tech.create === 18 && pre.data.invalidRows === 0, JSON.stringify(pre.data.summary || pre.data));
    let done = await api(`/api/admin/batches/${B}/catalog/import/confirm`, { token: T, method: 'POST', body: { token: pre.data.token } });
    check('Excel import creates 26 lots', done.status === 201 && done.data.problemsCreated === 8 && done.data.techCreated === 18, JSON.stringify(done.data));
    const lots = (await api(`/api/admin/batches/${B}/lots`, { token: T })).data.lots;
    const civic = lots.find(l => l.problemStatementId === 'CIVICFIX');
    check('Imported problem statement keeps its tech stack (Must/Optional)', civic?.techItems?.length === 5 && civic.minimumBuy === 23 && civic.techItems.filter(i => i.need === 'Must').length === 3, JSON.stringify(civic?.techItems));

    const csv = (await api(`/api/admin/batches/${B}/catalog/template?format=csv&kind=tech`, { token: T })).data.toString().replace('Frontend Starter', 'Frontend Starter Pro');
    pre = await upload(T, B, Buffer.from(csv), 'tech.csv');
    check('Re-importing a CSV updates existing rows instead of failing', pre.status === 200 && pre.data.summary.tech.update === 18 && pre.data.invalidRows === 0, JSON.stringify(pre.data.summary || pre.data));
    await api(`/api/admin/batches/${B}/catalog/import/confirm`, { token: T, method: 'POST', body: { token: pre.data.token } });
    const renamed = (await api(`/api/admin/batches/${B}/lots`, { token: T })).data.lots.find(l => l.slug === 'frontend-starter');
    check('Update applied', renamed?.title === 'Frontend Starter Pro', renamed?.title);

    const badCsv = 'problemStatementId,title,description,openingBid,minimumBuy,techItems\nPS-X,Good,Fine,20,,Auth:5:Must\nPS-X,Dup,Twice,20,,\nPS-Y,,No title,abc,5,Auth:10:Must|Oops\n';
    pre = await upload(T, B, Buffer.from(badCsv), 'bad.csv');
    const rowErrors = (pre.data.rows || []).filter(r => !r.valid).flatMap(r => r.errors).join(' | ');
    check('Bad rows are reported, row by row', pre.status === 200 && pre.data.invalidRows === 2 && /Duplicate/.test(rowErrors) && /title is required/.test(rowErrors) && /openingBid/.test(rowErrors) && /techItems entry "Oops"/.test(rowErrors), rowErrors);
    check('Import with errors cannot be confirmed', (await api(`/api/admin/batches/${B}/catalog/import/confirm`, { token: T, method: 'POST', body: { token: pre.data.token } })).status === 400);
    check('Unsupported file type is rejected', (await upload(T, B, Buffer.from('x'), 'notes.txt')).status === 400);

    // ---- Teams win problem statements ----
    const reg = async (i) => (await api('/api/auth/register-team', { method: 'POST', body: { name: `Lead ${i}`, email: `lead${i}@e2e.local`, password: 'password123', teamName: `Team ${i}`, batchCode: 'E2E' } })).data;
    const [A, Bt, C] = [await reg('A'), await reg('B'), await reg('C')];
    const member = (await api('/api/auth/join-team', { method: 'POST', body: { name: 'Member', email: 'm@e2e.local', password: 'password123', inviteCode: A.team.inviteCode } })).data;
    const freshLots = (await api(`/api/admin/batches/${B}/lots`, { token: T })).data.lots;
    const ps = id => freshLots.find(l => l.problemStatementId === id);
    const win = async (team, lot, amount) => { await api(`/api/lots/${lot._id}/bid`, { token: team.token, method: 'POST', body: { amount } }); return api(`/api/admin/batches/${B}/lots/${lot._id}/close`, { token: T, method: 'POST', body: {} }); };
    await win(A, ps('CIVICFIX'), 30);   // pack 23 (3 Must) + 2 optional
    await win(Bt, ps('SKILLSWAP'), 20); // pack 11
    await win(C, ps('TRUSTCERT'), 25);  // pack 10
    let meA = (await api('/api/auth/me', { token: A.token })).data.team;
    check('Winning team is told its tech pack is due', meA.techPackDue === true && meA.available === 100 - 30 - 23, JSON.stringify({ due: meA.techPackDue, available: meA.available }));

    // ---- Sprint blocked until packs are bought ----
    let start = await api(`/api/admin/batches/${B}/build-sprint/start`, { token: T, method: 'POST', body: { durationMinutes: 30 } });
    check('Build sprint is blocked while packs are unpaid', start.status === 409 && start.data.needsOverride === 'packs' && /Team A/.test(start.data.message), JSON.stringify(start.data));

    // ---- Buying ----
    check('Members cannot buy the pack', (await api('/api/team/tech-pack/required', { token: member.token, method: 'POST', body: {} })).status === 403);
    const status = (await api('/api/team/tech-pack', { token: member.token })).data.pack;
    check('Members can see the pack', status?.required?.total === 23 && status.required.items.length === 3 && status.optional.length === 2, JSON.stringify(status));
    check('Optional items need the required pack first', (await api('/api/team/tech-pack/optional', { token: A.token, method: 'POST', body: { name: status.optional[0].name } })).status === 400);
    const buy = await api('/api/team/tech-pack/required', { token: A.token, method: 'POST', body: {} });
    meA = (await api('/api/auth/me', { token: A.token })).data.team;
    check('Lead buys the required pack: reserve becomes spend, free credits unchanged', buy.status === 201 && meA.spent === 53 && meA.projectReserve === 0 && meA.available === 47 && meA.techPackDue === false, JSON.stringify({ status: buy.status, spent: meA.spent, reserve: meA.projectReserve, available: meA.available }));
    check('Pack cannot be bought twice', (await api('/api/team/tech-pack/required', { token: A.token, method: 'POST', body: {} })).status === 409);
    const opt = await api('/api/team/tech-pack/optional', { token: A.token, method: 'POST', body: { name: status.optional[0].name } });
    meA = (await api('/api/auth/me', { token: A.token })).data.team;
    check('Optional add-on charges free credits', opt.status === 201 && meA.available === 47 - status.optional[0].price, JSON.stringify({ status: opt.status, available: meA.available }));
    check('Unknown optional item is rejected', (await api('/api/team/tech-pack/optional', { token: A.token, method: 'POST', body: { name: 'Free pizza' } })).status === 404);
    const ws = (await api('/api/team/workspace', { token: member.token })).data;
    check('Workspace lists the bought pack items as resources', ws.resources.filter(r => r.type === 'tech-pack').length === 4 && ws.techPack.required.purchased, JSON.stringify(ws.resources.map(r => r.name)));

    // ---- Reopen refunds the pack ----
    await api(`/api/admin/batches/${B}/lots/${ps('TRUSTCERT')._id}/close`, { token: T, method: 'POST', body: {} }).catch(() => {});
    await api('/api/team/tech-pack/required', { token: C.token, method: 'POST', body: {} });
    await api(`/api/admin/batches/${B}/lots/${ps('TRUSTCERT')._id}/reopen`, { token: T, method: 'POST', body: {} });
    const meC = (await api('/api/auth/me', { token: C.token })).data.team;
    const packC = (await api('/api/team/tech-pack', { token: C.token })).data.pack;
    // Reopen puts the lot back up with Team C still leading, so its bid + reserve are held again (59 free).
    check('Reopening a won problem statement refunds the bid and the pack', meC.spent === 0 && !meC.projectLot && packC === null && meC.available === 100 - 25 - 16, JSON.stringify({ spent: meC.spent, available: meC.available, packC }));
    await win(C, ps('TRUSTCERT'), 25);

    // ---- Auto-buy and start ----
    start = await api(`/api/admin/batches/${B}/build-sprint/start`, { token: T, method: 'POST', body: { durationMinutes: 30, autoBuyPacks: true } });
    const progress = (await api(`/api/admin/batches/${B}/build-sprint`, { token: T })).data;
    const packs = progress.teams.map(t => `${t.name}:${t.techPack?.purchased}${t.techPack?.auto ? '(auto)' : ''}`).join(' ');
    check('Admin can auto-buy missing packs and start the sprint', start.status === 200 && progress.batch.phase === 'build_sprint' && progress.teams.every(t => t.techPack?.purchased) && /Team B:true\(auto\)/.test(packs), `${start.status} ${JSON.stringify(start.data).slice(0, 200)} ${packs}`);

    // ---- Reset clears packs ----
    await api(`/api/admin/batches/${B}/build-sprint/end`, { token: T, method: 'POST', body: {} });
    const reset = await api(`/api/admin/batches/${B}/auction/reset`, { token: T, method: 'POST', body: {} });
    meA = (await api('/api/auth/me', { token: A.token })).data.team;
    const packAfter = (await api('/api/team/tech-pack', { token: A.token })).data.pack;
    check('Reset clears tech packs and restores wallets', reset.status === 200 && meA.spent === 0 && meA.available === 100 && packAfter === null && !meA.techPackDue, JSON.stringify({ status: reset.status, spent: meA.spent, packAfter }));
    check('No server errors logged', !errors.some(line => line.includes('[error]')), errors.join('').slice(0, 400));
  } finally {
    server.kill();
    await repl.stop();
  }
  const failed = results.filter(r => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
}

main().catch(error => { console.error(error); process.exit(1); });
