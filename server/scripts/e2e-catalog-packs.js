'use strict';
// End-to-end check of catalog import (CSV/XLSX) and the pack store (required categories), against the real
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
    const sum = pre.data.summary || {};
    check('New batch comes with the default store; Excel preview updates its 27 packs + adds 8 problem statements, 5 extras', pre.status === 200 && sum.problems?.create === 8 && sum.packs?.update === 27 && sum.tech?.create === 5 && pre.data.invalidRows === 0, JSON.stringify(pre.data.summary || pre.data));
    let done = await api(`/api/admin/batches/${B}/catalog/import/confirm`, { token: T, method: 'POST', body: { token: pre.data.token } });
    check('Import confirmed', done.status === 201 && done.data.packsUpdated === 27 && done.data.problemsCreated === 8 && done.data.techCreated === 5, JSON.stringify(done.data));
    const lots = (await api(`/api/admin/batches/${B}/lots`, { token: T })).data.lots;
    const civic = lots.find(l => l.problemStatementId === 'CIVICFIX');
    check('CivicFix needs 5 categories and reserves the cheapest way to cover them (38 TC)', civic?.requiredCategories?.length === 5 && civic.minimumBuy === 38, JSON.stringify({ req: civic?.requiredCategories, min: civic?.minimumBuy }));
    let overview = (await api(`/api/admin/batches/${B}/packs`, { token: T })).data;
    check('Admin store lists packs by category', overview.totalPacks === 27 && overview.categories.some(c => c.name === 'Database' && c.packs.length === 4), JSON.stringify(overview.categories?.map(c => c.name)));
    const allPacks = overview.categories.flatMap(c => c.packs);
    check('Default store has real access info and organiser stock limits', allPacks.every(p => p.hasAccessInfo) && allPacks.find(p => p.name === 'LLM API Credits Pack').stock === 4 && allPacks.find(p => p.name === 'LLM API Credits Pack').organiserProvided && allPacks.find(p => p.name === 'Google Maps Pack').stock === 3, JSON.stringify(allPacks.filter(p => !p.hasAccessInfo).map(p => p.name)));
    // Simulate packs from an older version (placeholder text) and one the admin customised; Load default packs upgrades only the first.
    const legacyCsv = ['category,name,price,accessUrl,accessInstructions,slug', 'Tech stack,MERN Stack Pack,10,,"Your instructor shares the starter repo link and setup guide here. Clone it.",mern-stack', 'Database,MongoDB Atlas Pack,8,https://example.org/our-own-guide,Our own steps,mongodb-atlas'].join('\n') + '\n';
    pre = await upload(T, B, Buffer.from(legacyCsv), 'legacy.csv');
    await api(`/api/admin/batches/${B}/catalog/import/confirm`, { token: T, method: 'POST', body: { token: pre.data.token } });
    const upgrade = await api(`/api/admin/batches/${B}/packs/load-defaults`, { token: T, method: 'POST', body: {} });
    const adminStore = (await api(`/api/admin/batches/${B}/packs`, { token: T })).data.categories.flatMap(c => c.packs);
    check('Load default packs upgrades placeholder packs and keeps admin-edited ones', upgrade.data.upgraded === 1 && adminStore.find(p => p.name === 'MERN Stack Pack').hasAccessInfo, JSON.stringify(upgrade.data));
    const packsCsv = (await api(`/api/admin/batches/${B}/catalog/template?format=csv&kind=packs`, { token: T })).data.toString().replace(/,,yes,supabase,/, ',1,yes,supabase,'); // slug is unique; fields can span lines
    if (!packsCsv.includes(',1,yes,supabase,')) check('Test setup: set Supabase stock to 1', false, 'pattern not found');
    pre = await upload(T, B, Buffer.from(packsCsv), 'packs.csv');
    check('Re-importing the packs CSV updates (stock limit on Supabase)', pre.status === 200 && pre.data.summary.packs.update === 27 && pre.data.invalidRows === 0, JSON.stringify(pre.data.summary || pre.data));
    await api(`/api/admin/batches/${B}/catalog/import/confirm`, { token: T, method: 'POST', body: { token: pre.data.token } });
    const badCsv = 'problemStatementId,title,description,openingBid,requiredCategories,minimumBuy\nPS-Q,Quantum app,x,20,Tech stack|Quantum,\nPS-R,Cheap reserve,x,20,Tech stack|Database,5\n';
    pre = await upload(T, B, Buffer.from(badCsv), 'bad.csv');
    const rowErrors = (pre.data.rows || []).filter(r => !r.valid).flatMap(r => r.errors).join(' | ');
    check('Unknown categories and too-small reserves are reported per row', pre.data.invalidRows === 2 && /No pack available in required category: Quantum/.test(rowErrors) && /must cover the cheapest required packs \(18 TC/.test(rowErrors), rowErrors);
    check('Import with errors cannot be confirmed', (await api(`/api/admin/batches/${B}/catalog/import/confirm`, { token: T, method: 'POST', body: { token: pre.data.token } })).status === 400);

    // ---- Teams win problem statements ----
    const reg = async (i) => (await api('/api/auth/register-team', { method: 'POST', body: { name: `Lead ${i}`, email: `lead${i}@e2e.local`, password: 'password123', teamName: `Team ${i}`, batchCode: 'E2E' } })).data;
    const [A, Bt, C] = [await reg('A'), await reg('B'), await reg('C')];
    const member = (await api('/api/auth/join-team', { method: 'POST', body: { name: 'Member', email: 'm@e2e.local', password: 'password123', inviteCode: A.team.inviteCode } })).data;
    const ps = id => lots.find(l => l.problemStatementId === id);
    // Bidding is only possible while the item's auction is running.
    const early = await api(`/api/lots/${ps('CIVICFIX')._id}/bid`, { token: A.token, method: 'POST', body: { amount: 30 } });
    const waitingLot = (await api(`/api/lots?batchId=${B}`)).data.lots.find(l => l.problemStatementId === 'CIVICFIX');
    check('No bids before the auction for that item starts; card shows NOT STARTED', early.status === 400 && /has not started/.test(early.data.message) && waitingLot.auctionState === 'waiting', JSON.stringify({ status: early.status, msg: early.data.message, state: waitingLot?.auctionState }));
    const extra = (await api(`/api/lots?batchId=${B}`)).data.lots.find(l => l.type !== 'project' && l.status === 'open');
    const earlyExtra = await api(`/api/admin/batches/${B}/timed-auctions`, { token: T, method: 'POST', body: { lotId: extra._id, durationSeconds: 300 } });
    check('Tech & resources cannot be auctioned, and stay locked until the problem-statement auction ends', earlyExtra.status === 400 && /not auctioned/.test(earlyExtra.data.message) && extra.auctionState === 'locked', JSON.stringify({ status: earlyExtra.status, msg: earlyExtra.data.message, state: extra.auctionState }));
    const earlyBuyNow = await api(`/api/lots/${extra._id}/buy`, { token: A.token, method: 'POST', body: {} });
    await api(`/api/admin/batches/${B}/resources-unlock`, { token: T, method: 'POST', body: { unlocked: true } });
    const unlockedExtra = (await api(`/api/lots?batchId=${B}`)).data.lots.find(l => l._id === extra._id);
    const unlockedView = (await api(`/api/batches/${B}/problem-auction`, { token: A.token })).data;
    await api(`/api/admin/batches/${B}/resources-unlock`, { token: T, method: 'POST', body: { unlocked: false } });
    const relocked = (await api(`/api/lots?batchId=${B}`)).data.lots.find(l => l._id === extra._id);
    check('Buy now is locked too; the admin can unlock buying early and lock it again', earlyBuyNow.status === 400 && unlockedExtra.auctionState === 'waiting' && unlockedView.resourcesManualUnlock === true && relocked.auctionState === 'locked', JSON.stringify({ early: earlyBuyNow.status, unlocked: unlockedExtra?.auctionState, relocked: relocked?.auctionState }));
    const runAuction = async (lot, amount) => {
      const made = await api(`/api/admin/batches/${B}/timed-auctions`, { token: T, method: 'POST', body: { lotId: lot._id, durationSeconds: 300, startingBid: Math.min(amount, lot.openingBid) } });
      return api(`/api/admin/batches/${B}/timed-auctions/${made.data.auction._id}/start`, { token: T, method: 'POST', body: {} });
    };
    const win = async (team, lot, amount) => { await runAuction(lot, amount); const bid = await api(`/api/lots/${lot._id}/bid`, { token: team.token, method: 'POST', body: { amount } }); if (bid.status >= 300) check(`Bid on ${lot.title}`, false, JSON.stringify(bid.data)); return api(`/api/admin/batches/${B}/lots/${lot._id}/close`, { token: T, method: 'POST', body: {} }); };
    await runAuction(ps('CIVICFIX'), 30);
    const liveView = (await api(`/api/batches/${B}/problem-auction`, { token: A.token })).data;
    const liveLot = (await api(`/api/lots?batchId=${B}`)).data.lots.find(l => l.problemStatementId === 'CIVICFIX');
    check('A single-item auction shows on the Live auction screen and the card shows LIVE', liveView.standaloneAuction?.lot?.problemStatementId === 'CIVICFIX' && liveLot.auctionState === 'live', JSON.stringify({ standalone: liveView.standaloneAuction?.lot?.title, state: liveLot?.auctionState }));
    await api(`/api/lots/${ps('CIVICFIX')._id}/bid`, { token: A.token, method: 'POST', body: { amount: 30 } });
    const closedCivic = await api(`/api/admin/batches/${B}/lots/${ps('CIVICFIX')._id}/close`, { token: T, method: 'POST', body: {} });
    const afterClose = (await api(`/api/batches/${B}/problem-auction`, { token: A.token })).data;
    check('Closing the lot by hand ends its auction (no double charge later)', closedCivic.status === 200 && !afterClose.standaloneAuction, JSON.stringify(closedCivic.data).slice(0, 200));
    const lockedStore = (await api('/api/team/packs', { token: A.token })).data;
    const anyPack = lockedStore.store?.categories?.flatMap(c => c.packs)[0] || lockedStore.categories?.flatMap(c => c.packs)[0];
    const earlyBuy = await api(`/api/team/packs/${anyPack?.id}/buy`, { token: A.token, method: 'POST', body: {} });
    check('Pack store stays locked while other teams still need a problem statement', earlyBuy.status === 400 && /after the problem-statement auction/.test(earlyBuy.data.message) && (lockedStore.store || lockedStore).open === false, JSON.stringify({ status: earlyBuy.status, msg: earlyBuy.data.message }));
    await win(Bt, ps('SKILLSWAP'), 20);
    await win(C, ps('TRUSTCERT'), 25);
    const extraBid = await api(`/api/lots/${extra._id}/bid`, { token: A.token, method: 'POST', body: { amount: 30 } });
    const extraOpen = (await api(`/api/lots?batchId=${B}`)).data.lots.find(l => l._id === extra._id);
    check('Once every team has its problem statement, tech & resources are for sale (never bid on)', extraBid.status === 400 && /not auctioned/.test(extraBid.data.message) && extraOpen.auctionState === 'waiting', JSON.stringify({ bid: extraBid.data.message, state: extraOpen?.auctionState }));
    let meA = (await api('/api/auth/me', { token: A.token })).data.team;
    check('Winning team is told which categories it still needs', meA.packsMissing.length === 5 && meA.available === 100 - 30 - 38, JSON.stringify({ missing: meA.packsMissing, available: meA.available }));
    let startRes = await api(`/api/admin/batches/${B}/build-sprint/start`, { token: T, method: 'POST', body: { durationMinutes: 30 } });
    check('Build sprint is blocked while required packs are missing', startRes.status === 409 && startRes.data.needsOverride === 'packs' && /Team A \(Tech stack/.test(startRes.data.message), JSON.stringify(startRes.data));

    // ---- Store ----
    let store = (await api('/api/team/packs', { token: member.token })).data.store;
    const findPack = name => store.categories.flatMap(c => c.packs).find(p => p.name === name);
    check('Store shows required categories first, contents visible, access hidden', store.categories.slice(0, 5).every(c => c.required) && findPack('Supabase Pack').contents.length > 0 && findPack('Supabase Pack').access === null, JSON.stringify(store.categories.map(c => `${c.name}:${c.required}`)));
    const buy = (team, name) => api(`/api/team/packs/${findPack(name).id}/buy`, { token: team.token, method: 'POST', body: {} });
    check('Members cannot buy', (await buy(member, 'MERN Stack Pack')).status === 403);
    check('Extra (non-required) pack can be bought with spare credits', (await buy(A, 'LLM API Credits Pack')).status === 201);
    const deadEnd = await buy(A, 'Embeddings + Vector Search Pack');
    check('Dead-end guard: cannot spend credits needed for required categories', deadEnd.status === 400 && /still need at least 38 TC/.test(deadEnd.data.message), JSON.stringify(deadEnd.data));
    for (const name of ['MERN Stack Pack', 'Supabase Pack', 'ImageKit Pack', 'Clerk Auth Pack', 'Leaflet + Geospatial Pack']) {
      const r = await buy(A, name); if (r.status !== 201) check(`Buy ${name}`, false, JSON.stringify(r.data));
    }
    meA = (await api('/api/auth/me', { token: A.token })).data.team;
    check('All 5 categories covered: reserve released, wallet correct', meA.packsMissing.length === 0 && meA.projectReserve === 0 && meA.spent === 30 + 20 + 39 && meA.available === 11, JSON.stringify({ missing: meA.packsMissing, reserve: meA.projectReserve, spent: meA.spent, available: meA.available }));
    check('Same pack cannot be bought twice', (await buy(A, 'MERN Stack Pack')).status === 409);
    store = (await api('/api/team/packs', { token: member.token })).data.store;
    check('Access details unlock for bought packs only (whole team sees them)', findPack('Supabase Pack').access?.instructions?.length > 0 && findPack('MongoDB Atlas Pack').access === null, JSON.stringify(findPack('Supabase Pack').access));
    const soldOut = await buy(Bt, 'Supabase Pack');
    check('Stock limit: Supabase (stock 1) is sold out for the next team', soldOut.status === 409 && /sold out/.test(soldOut.data.message), JSON.stringify(soldOut.data));
    check('Team B buys MongoDB instead', (await buy(Bt, 'MongoDB Atlas Pack')).status === 201);

    // ---- Reopen refunds packs and restores stock ----
    await buy(C, 'Django + React Pack');
    await api(`/api/admin/batches/${B}/lots/${ps('TRUSTCERT')._id}/reopen`, { token: T, method: 'POST', body: {} });
    const meC = (await api('/api/auth/me', { token: C.token })).data.team;
    overview = (await api(`/api/admin/batches/${B}/packs`, { token: T })).data;
    const django = overview.categories.flatMap(c => c.packs).find(p => p.name === 'Django + React Pack');
    check('Reopening a won problem statement refunds its packs and restores stock', meC.spent === 0 && !meC.projectLot && django.sold === 0, JSON.stringify({ spent: meC.spent, djangoSold: django.sold }));
    await api(`/api/admin/batches/${B}/lots/${ps('TRUSTCERT')._id}/close`, { token: T, method: 'POST', body: {} });

    // ---- Auto-buy and start ----
    startRes = await api(`/api/admin/batches/${B}/build-sprint/start`, { token: T, method: 'POST', body: { durationMinutes: 30, autoBuyPacks: true } });
    const progress = (await api(`/api/admin/batches/${B}/build-sprint`, { token: T })).data;
    check('Auto-buy fills every missing category with the cheapest pack, then the sprint starts', startRes.status === 200 && progress.batch.phase === 'build_sprint' && progress.teams.filter(t => t.packs).every(t => !t.packs.missing.length) && progress.teams.find(t => t.name === 'Team B').packs.names.some(n => /\(auto\)/.test(n)), `${startRes.status} ${JSON.stringify(startRes.data).slice(0, 300)}`);

    // ---- Submission: build with what you bought ----
    const finalBody = { projectName: 'CivicFix by A', projectDescription: 'Built it', githubUrl: 'https://github.com/example/a' };
    const noConfirm = await api('/api/submissions/mine/finalize', { token: A.token, method: 'POST', body: finalBody });
    check('Final submission needs the "built with our packs" confirmation', noConfirm.status === 400 && /packs your team bought/.test(noConfirm.data.message), JSON.stringify(noConfirm.data));
    const finalRes = await api('/api/submissions/mine/finalize', { token: A.token, method: 'POST', body: { ...finalBody, packsConfirmed: true } });
    check('Submission records the packs used for judges', finalRes.status === 201 && finalRes.data.submission.packsUsed.length === 6 && finalRes.data.submission.packsConfirmed === true, JSON.stringify(finalRes.data.submission?.packsUsed));

    // ---- Reset ----
    await api(`/api/admin/batches/${B}/build-sprint/end`, { token: T, method: 'POST', body: {} });
    check('Reset is refused once a final submission is locked', (await api(`/api/admin/batches/${B}/auction/reset`, { token: T, method: 'POST', body: {} })).status === 409);
    // An unsold problem statement can be handed to the team that has none.
    const D = await reg('D');
    const unsold = (await api(`/api/admin/batches/${B}/lots`, { token: T })).data.lots.find(l => l.type === 'project' && !l.winningTeam);
    const tooDear = await api(`/api/admin/batches/${B}/lots/${unsold._id}/assign`, { token: T, method: 'POST', body: { teamId: D.team.id, price: 95 } });
    const assigned = await api(`/api/admin/batches/${B}/lots/${unsold._id}/assign`, { token: T, method: 'POST', body: { teamId: D.team.id, price: 0 } });
    const again = await api(`/api/admin/batches/${B}/lots/${unsold._id}/assign`, { token: T, method: 'POST', body: { teamId: A.team.id } });
    const meD = (await api('/api/auth/me', { token: D.token })).data.team;
    check('Admin can assign an unsold problem statement to a team without one (price checked, no double assign)', tooDear.status === 400 && assigned.status === 200 && again.status === 400 && String(meD.projectLot?._id || meD.projectLot) === String(unsold._id) && meD.spent === 0, JSON.stringify({ tooDear: tooDear.data.message, assigned: assigned.data.message, again: again.data.message, lot: meD.projectLot }));
    // Two teams can trade problem statements.
    const me = async t => (await api('/api/auth/me', { token: t.token })).data.team;
    const lotId = t => String(t.projectLot?._id || t.projectLot);
    const [b0, c0] = [await me(Bt), await me(C)];
    const swap = await api(`/api/admin/batches/${B}/swap-projects`, { token: T, method: 'POST', body: { teamAId: Bt.team.id, teamBId: C.team.id } });
    const [b1, c1] = [await me(Bt), await me(C)];
    check('Swap: two teams trade problem statements, each keeps what it paid, packs kept', swap.status === 200 && lotId(b1) === lotId(c0) && lotId(c1) === lotId(b0) && b1.spent === b0.spent && c1.spent === c0.spent, JSON.stringify({ msg: swap.data.message, b0: lotId(b0), c1: lotId(c1), spent: [b0.spent, b1.spent] }));
    const lockedSwap = await api(`/api/admin/batches/${B}/swap-projects`, { token: T, method: 'POST', body: { teamAId: A.team.id, teamBId: C.team.id } });
    check('Swap refused when a team has locked its final submission', lockedSwap.status === 400 && /locked its final submission/.test(lockedSwap.data.message), JSON.stringify(lockedSwap.data));
    const refundSwap = await api(`/api/admin/batches/${B}/swap-projects`, { token: T, method: 'POST', body: { teamAId: Bt.team.id, teamBId: D.team.id, refundPacks: true } });
    const [b2, d2] = [await me(Bt), await me(D)];
    const bStore = (await api('/api/team/packs', { token: Bt.token })).data;
    check('Swap with "refund packs" returns pack credits so both teams shop again', refundSwap.status === 200 && lotId(b2) === lotId(meD) && lotId(d2) === lotId(b1) && b2.spent < b1.spent && ((bStore.store || bStore).owned || []).length === 0, JSON.stringify({ msg: refundSwap.data.message, spent: [b1.spent, b2.spent] }));
    // Tech & resources: a fixed-price shop. Many teams can buy the same item, once each, while stock lasts.
    const forSale = (await api(`/api/lots?batchId=${B}`)).data.lots.find(l => l.type !== 'project' && l.status === 'open' && l.auctionState === 'waiting' && l.openingBid <= 15);
    const dBefore = await me(D);
    const bought = await api(`/api/lots/${forSale._id}/buy`, { token: D.token, method: 'POST', body: {} });
    const twice = await api(`/api/lots/${forSale._id}/buy`, { token: D.token, method: 'POST', body: {} });
    const other = await api(`/api/lots/${forSale._id}/buy`, { token: Bt.token, method: 'POST', body: {} });
    const dAfter = await me(D);
    const dWorkspace = (await api('/api/team/workspace', { token: D.token })).data;
    const listed = (await api(`/api/lots?batchId=${B}`)).data.lots.find(l => l._id === forSale._id);
    check('Shop: several teams buy the same item at its price, each only once; it shows in their toolkit', bought.status === 201 && twice.status === 409 && other.status === 201 && dAfter.spent === dBefore.spent + forSale.openingBid && dWorkspace.resources?.some(r => r.name === forSale.title) && listed.sold === 2 && listed.buyers.length === 2, JSON.stringify({ bought: bought.data.message, twice: twice.data.message, other: other.data.message, sold: listed?.sold }));
    const techCsv = `title,type,openingBid,stock,category,slug
${forSale.title},${forSale.type},${forSale.openingBid},2,${forSale.category},${forSale.slug}
`;
    pre = await upload(T, B, Buffer.from(techCsv), 'tech.csv');
    await api(`/api/admin/batches/${B}/catalog/import/confirm`, { token: T, method: 'POST', body: { token: pre.data.token } });
    const extraSoldOut = await api(`/api/lots/${forSale._id}/buy`, { token: C.token, method: 'POST', body: {} });
    const after = (await api(`/api/lots?batchId=${B}`)).data.lots.find(l => l._id === forSale._id);
    check('Shop: stock limit from the import (stock 2) stops the third buyer', pre.status === 200 && extraSoldOut.status === 409 && /sold out/.test(extraSoldOut.data.message) && after.auctionState === 'soldout' && after.stockLeft === 0, JSON.stringify({ pre: pre.data.summary || pre.data, extraSoldOut: extraSoldOut.data.message, state: after?.auctionState }));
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
