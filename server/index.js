require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', process.env.CLIENT_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['leader', 'member', 'admin'], default: 'member' },
  team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null }
}, { timestamps: true });
const teamSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  inviteCode: { type: String, required: true, unique: true },
  leader: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  startingCredits: { type: Number, default: 100 },
  spent: { type: Number, default: 0 },
  projectLot: { type: mongoose.Schema.Types.ObjectId, ref: 'AuctionLot', default: null },
  projectReserve: { type: Number, default: 0 }
}, { timestamps: true });
const lotSchema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true },
  title: { type: String, required: true },
  type: { type: String, enum: ['project', 'technology', 'resource', 'powerup'], required: true },
  category: String,
  difficulty: String,
  openingBid: { type: Number, required: true },
  currentBid: { type: Number, default: 0 },
  minimumBuy: { type: Number, default: 0 },
  description: String,
  users: [String],
  mvp: [String],
  flow: String,
  hardPart: String,
  demoScript: String,
  techItems: [{ name: String, price: Number, need: String }],
  included: String,
  status: { type: String, enum: ['open', 'closed'], default: 'open' },
  currentLeaderTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
  currentLeaderUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  winningTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
  winningBid: { type: Number, default: 0 },
  order: { type: Number, default: 0 }
}, { timestamps: true });
const bidSchema = new mongoose.Schema({
  lot: { type: mongoose.Schema.Types.ObjectId, ref: 'AuctionLot', required: true },
  team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  amount: { type: Number, required: true }
}, { timestamps: true });

const User = mongoose.model('User', userSchema);
const Team = mongoose.model('Team', teamSchema);
const AuctionLot = mongoose.model('AuctionLot', lotSchema);
const Bid = mongoose.model('Bid', bidSchema);

const projectLots = [
  { slug:'civicfix', title:'CivicFix', type:'project', category:'Civic tech', difficulty:'Intermediate', openingBid:15, minimumBuy:23, order:1, description:'Citizens report potholes, garbage and broken streetlights, but complaints vanish with no status and no accountability.', users:['Citizen','Ward officer','Admin'], mvp:['Report form with photo, category, description and location pin','Status pipeline: Submitted → Assigned → In Progress → Resolved','Upvote and “me too” to raise priority on duplicates','Officer dashboard to assign, update and attach a resolution photo','Public map and ward-wise resolved-versus-pending charts'], flow:'React form → Express API → Multer/Cloudinary → MongoDB complaint with 2dsphere location → notification → map and aggregation charts.', hardPart:'Detect duplicate complaints in the same category within 50 metres using geospatial queries and calculate average resolution time per ward.', demoScript:'File a complaint with a photo, assign it as an officer, mark it resolved, then show the timeline and ward chart.', techItems:[{name:'JWT + role-based auth kit',price:5,need:'Must'},{name:'Cloudinary upload kit',price:8,need:'Must'},{name:'Leaflet + geospatial kit',price:10,need:'Must'},{name:'Charts dashboard kit',price:8,need:'Optional'},{name:'Email + cron bundle',price:8,need:'Optional'}] },
  { slug:'documind', title:'DocuMind', type:'project', category:'AI / RAG', difficulty:'Advanced', openingBid:20, minimumBuy:46, order:2, description:'Policy documents, circulars and handbooks run to hundreds of pages. Students and staff cannot find the one rule they need and may rely on inaccurate memory.', users:['Student','Staff member','Document admin'], mvp:['Upload PDF or DOCX with title and category','Extract text and chunk it with page numbers','Chat that answers only from uploaded documents','Show document/page citations and refuse when evidence is missing','Document library and chat history'], flow:'Upload → parse → chunk with overlap → embed → store → retrieve top relevant chunks → LLM answers from retrieved context with citations.', hardPart:'Ground answers in retrieved chunks, cite sources and refuse unsupported questions. Explain how conflicting policies should be handled.', demoScript:'Upload a hostel rulebook, ask when visitors must leave, show the cited page, then ask an unrelated question and show a refusal.', techItems:[{name:'JWT + role-based auth kit',price:5,need:'Must'},{name:'PDF parsing kit',price:6,need:'Must'},{name:'Embeddings + vector search kit',price:15,need:'Must'},{name:'LLM API credits',price:20,need:'Must'},{name:'File storage kit',price:8,need:'Optional'},{name:'Streaming chat UI helper',price:6,need:'Optional'}] },
  { slug:'skillswap', title:'SkillSwap', type:'project', category:'Student productivity', difficulty:'Intermediate', openingBid:15, minimumBuy:11, order:3, description:'Students have useful skills but no easy way to find peers who can teach them or learners who want their help.', users:['Peer teacher','Learner','Admin'], mvp:['Profile with skills offered and skills wanted','Skill post with level, mode and available slots','Search, filters and skill-match list','Request workflow: Requested → Accepted → Scheduled → Completed','Ratings and short reviews after a session'], flow:'Learner searches → request is created → teacher accepts a slot → notification → session completion → rating updates.', hardPart:'Prevent two learners from booking the same slot using a unique teacher/slot constraint or an atomic conditional update.', demoScript:'Create a skill post, request it from a second account, accept and schedule, complete the session and show the rating update.', techItems:[{name:'JWT + role-based auth kit',price:5,need:'Must'},{name:'Slot booking helper',price:6,need:'Must'},{name:'Socket.IO real-time kit',price:10,need:'Optional'},{name:'Email + cron bundle',price:8,need:'Optional'},{name:'Cloudinary upload kit',price:8,need:'Optional'}] },
  { slug:'studypilot', title:'StudyPilot', type:'project', category:'AI / EdTech', difficulty:'Advanced', openingBid:20, minimumBuy:40, order:4, description:'Students photograph handwritten notes or textbook pages, but the photos are unsearchable, unorganised and rarely revised.', users:['Student','Optional teacher'], mvp:['Upload photos or PDF pages of notes','Extract text with OCR and allow correction','Convert into structured notes with headings, key points and definitions','Link related notes by topic or keywords','Search, tags and a five-question revision quiz'], flow:'Image upload → OCR/vision → structured JSON → validate → save → keyword/embedding similarity → linked notes.', hardPart:'Handle messy handwriting, allow OCR correction, validate structured model output, and explain how note linking works.', demoScript:'Upload two related handwritten pages, show structured notes, then open one and show its linked note.', techItems:[{name:'JWT + role-based auth kit',price:5,need:'Must'},{name:'Vision / OCR credits',price:15,need:'Must'},{name:'LLM API credits',price:20,need:'Must'},{name:'Embeddings + vector search kit',price:15,need:'Optional'},{name:'Cloudinary upload kit',price:8,need:'Optional'}] },
  { slug:'foodbridge', title:'FoodBridge', type:'project', category:'Social impact', difficulty:'Intermediate–Advanced', openingBid:20, minimumBuy:25, order:5, description:'Hostels, restaurants and event halls discard edible food while nearby NGOs struggle to feed people. Coordination and timing are critical because food spoils within hours.', users:['Donor','NGO/volunteer','Admin'], mvp:['Donor posts food type, quantity, pickup point and expiry','NGOs see nearby donations sorted by distance and time left','Claim button locks a donation for one NGO','Status pipeline: Posted → Claimed → Picked up → Delivered','Impact dashboard for meals saved and kilograms diverted'], flow:'Donor posts → MongoDB geospatial/expiry data → nearby NGO updates → atomic claim → status tracking.', hardPart:'If two NGOs claim the same donation at once, exactly one must win. Use an atomic conditional update; explain expiry handling.', demoScript:'Open two NGO sessions, claim the same donation at once and show one success and one already-claimed result.', techItems:[{name:'JWT + role-based auth kit',price:5,need:'Must'},{name:'Leaflet + geospatial kit',price:10,need:'Must'},{name:'Socket.IO real-time kit',price:10,need:'Must'},{name:'Cloudinary upload kit',price:8,need:'Optional'},{name:'Email + cron bundle',price:8,need:'Optional'}] },
  { slug:'trustcert', title:'TrustCert', type:'project', category:'Security / EdTech', difficulty:'Advanced', openingBid:25, minimumBuy:16, order:6, description:'Fake degrees and certificates are difficult to detect. Employers and admission offices often verify by phone or email, which is slow and easy to fool.', users:['Institute issuer','Employer/verifier','Admin'], mvp:['Institute issues a certificate record with unique ID','Store SHA-256 hash and generate QR verification code','Public verify page returns Valid, Tampered or Not found','Issue/revoke history and audit log','Bulk issue from CSV'], flow:'Issue → canonical JSON → SHA-256 → save with audit history → QR verification URL → recompute and compare on verification.', hardPart:'Explain tamper detection, why re-saving a PDF can change its hash, and how signatures/audit logs/revocation help prevent rogue issuers.', demoScript:'Issue a certificate, verify it, change one digit in the data/PDF, and show verification fail.', techItems:[{name:'JWT + role-based auth kit',price:5,need:'Must'},{name:'QR + hash/crypto integrity kit',price:5,need:'Must'},{name:'PDF parsing kit',price:6,need:'Must'},{name:'CSV import/export kit',price:5,need:'Optional'},{name:'Vision / OCR credits',price:15,need:'Optional'}] },
  { slug:'safetrail', title:'SafeTrail', type:'project', category:'Safety / Geospatial', difficulty:'Advanced', openingBid:25, minimumBuy:25, order:7, description:'Tourists in unfamiliar regions can enter unsafe or restricted areas, and responders may not know where they are.', users:['Tourist','Control-room operator','Admin'], mvp:['Tourist registration with digital ID and QR','Admin draws danger zones on a map','Browser location warns on entry to a danger zone','SOS sends location to the control room','Control-room dashboard with incident queue and resolution flow'], flow:'Browser geolocation → Socket.IO → geofence check → create one alert on zone transition → notify tourist/control room → operator resolves incident.', hardPart:'Detect entry and exit once, avoid repeated alerts near boundaries, and explain privacy controls for live location.', demoScript:'Use a location simulator to enter a danger zone, show the warning, press SOS, and show the incident in the control room.', techItems:[{name:'JWT + role-based auth kit',price:5,need:'Must'},{name:'Leaflet + geospatial kit',price:10,need:'Must'},{name:'Socket.IO real-time kit',price:10,need:'Must'},{name:'QR + hash/crypto integrity kit',price:5,need:'Optional'},{name:'Location simulator script',price:8,need:'Optional'},{name:'PWA + offline kit',price:10,need:'Optional'}] },
  { slug:'uptimeradar', title:'UptimeRadar', type:'project', category:'Developer tools', difficulty:'Intermediate–Advanced', openingBid:20, minimumBuy:23, order:8, description:'Small startups, college clubs and freelancers host websites without knowing when they go down. Paid monitoring tools can be expensive for small projects.', users:['Site owner','Public status-page visitor'], mvp:['Add URL and check interval','Background worker records status code and response time','Dashboard with uptime percentage and response-time chart','Three consecutive failures open an incident; first success closes it','Email alert and public status page'], flow:'Scheduler/worker → HTTP ping → store result → failure streak check → incident + alert → dashboard aggregation.', hardPart:'Avoid false alarms, compute uptime correctly, and explain data retention for monitoring results.', demoScript:'Toggle a test endpoint down, show an incident after three failures, restore it and show the incident closing.', techItems:[{name:'JWT + role-based auth kit',price:5,need:'Must'},{name:'BullMQ + Redis background jobs kit',price:10,need:'Must'},{name:'Charts dashboard kit',price:8,need:'Must'},{name:'Email + cron bundle',price:8,need:'Optional'},{name:'Chaos test endpoint',price:4,need:'Optional'}] }
];
const techLots = [
  ['frontend-starter','Frontend Starter','technology','React / Vite','Reusable React/Vite starter, routing, and a basic UI setup.',10],
  ['backend-starter','Backend Starter','technology','Node / FastAPI','Node.js/Express or FastAPI scaffold with a sample route.',10],
  ['database-pack','Database Pack','technology','MongoDB / PostgreSQL','Schema examples, setup guide, and sample data.',10],
  ['auth-kit','JWT + Role-Based Auth Kit','resource','Authentication','Login/register starter flow and role-based authorization checklist.',5],
  ['socket-kit','Socket.IO Real-time Kit','resource','Realtime','A small working real-time event example.',10],
  ['ai-api','LLM API Credits','resource','AI integration','Organizer-approved API access or a mock AI endpoint.',20],
  ['vector-kit','Embeddings + Vector Search','resource','RAG','Chunking, embedding, and retrieval starter workflow.',15],
  ['cloudinary-kit','Cloudinary Upload Kit','resource','File uploads','Image upload starter with safe server-side credentials.',8],
  ['geo-kit','Leaflet + Geospatial Kit','resource','Maps','Map UI, location pins, and geospatial query examples.',10],
  ['charts-kit','Charts Dashboard Kit','resource','Analytics','Chart components and aggregation examples.',8],
  ['pdf-kit','PDF Parsing Kit','resource','Documents','PDF/DOCX parsing and chunking helper.',6],
  ['vision-kit','Vision / OCR Credits','resource','OCR','Approved OCR endpoint or sample OCR response fixture.',15],
  ['redis-jobs','BullMQ + Redis Jobs Kit','resource','Background jobs','A scheduled worker starter with a retry example.',10],
  ['deploy-kit','Deployment Pack','resource','Deployment','Deployment guide and approved free hosting option.',5],
  ['ui-kit','UI Component Pack','resource','UI','Reusable components and basic design tokens.',5],
  ['test-kit','Testing Pack','resource','Testing','Sample test cases and test checklist.',5],
  ['mentor-token','Mentor Token','powerup','Support','One short, scheduled mentor consultation.',10],
  ['debug-hint','Debug Hint','powerup','Support','One organizer-prepared hint for a defined technical challenge.',5]
];

function tokenFor(user) { return jwt.sign({ id: user._id.toString() }, process.env.JWT_SECRET || 'dev-only-change-me', { expiresIn: '7d' }); }
function safeUser(user) { return { id: user._id, name: user.name, email: user.email, role: user.role, team: user.team ? user.team._id || user.team : null }; }
function inviteCode() { return Math.random().toString(36).slice(2, 8).toUpperCase(); }
function asyncRoute(fn) { return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next); }
const auth = asyncRoute(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return res.status(401).json({ message: 'Please sign in to continue.' });
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'dev-only-change-me');
    const user = await User.findById(decoded.id).populate('team');
    if (!user) return res.status(401).json({ message: 'Session is no longer valid.' });
    req.user = user;
    next();
  } catch (err) { return res.status(401).json({ message: 'Session expired. Please sign in again.' }); }
});
const requireAdmin = (req, res, next) => req.user.role === 'admin' ? next() : res.status(403).json({ message: 'Admin access required.' });
const requireLeader = (req, res, next) => req.user.role === 'leader' && req.user.team ? next() : res.status(403).json({ message: 'Only the team leader can place bids. Ask your team lead to bid.' });

async function getTeamBalance(teamId, excludeLotId = null) {
  const team = await Team.findById(teamId);
  if (!team) return { team: null, available: 0, reserved: 0 };
  const query = { status: 'open', currentLeaderTeam: team._id };
  if (excludeLotId) query._id = { $ne: excludeLotId };
  const leaders = await AuctionLot.find(query).select('currentBid type minimumBuy');
  const reservedBids = leaders.reduce((sum, lot) => sum + lot.currentBid, 0);
  const activeProjectMinimums = leaders.reduce((sum, lot) => sum + (lot.type === 'project' ? lot.minimumBuy : 0), 0);
  const reserved = reservedBids + activeProjectMinimums + team.projectReserve;
  const available = Math.max(0, team.startingCredits - team.spent - reserved);
  return { team, available, reserved };
}
function presentLot(lot) {
  const x = lot.toObject ? lot.toObject() : lot;
  return { ...x, currentLeaderTeam: x.currentLeaderTeam ? { id: x.currentLeaderTeam._id || x.currentLeaderTeam, name: x.currentLeaderTeam.name } : null, winningTeam: x.winningTeam ? { id: x.winningTeam._id || x.winningTeam, name: x.winningTeam.name } : null };
}

app.get('/api/health', (req, res) => res.json({ ok: true, app: 'TechStack Wars', time: new Date().toISOString() }));
app.post('/api/auth/register-team', asyncRoute(async (req, res) => {
  const { name, email, password, teamName } = req.body || {};
  if (!name || !email || !password || !teamName) return res.status(400).json({ message: 'Name, email, password, and team name are required.' });
  if (String(password).length < 8) return res.status(400).json({ message: 'Use a password with at least 8 characters.' });
  if (await User.findOne({ email: String(email).toLowerCase().trim() })) return res.status(409).json({ message: 'An account with this email already exists.' });
  let code = inviteCode(); while (await Team.findOne({ inviteCode: code })) code = inviteCode();
  const team = await Team.create({ name: String(teamName).trim(), inviteCode: code });
  try {
    const user = await User.create({ name: String(name).trim(), email: String(email).toLowerCase().trim(), passwordHash: await bcrypt.hash(password, 12), role: 'leader', team: team._id });
    team.leader = user._id; team.members.push(user._id); await team.save();
    return res.status(201).json({ token: tokenFor(user), user: { ...safeUser(user), team: team._id }, team: { id: team._id, name: team.name, inviteCode: team.inviteCode, startingCredits: team.startingCredits, spent: team.spent } });
  } catch (err) { await Team.findByIdAndDelete(team._id); throw err; }
}));
app.post('/api/auth/join-team', asyncRoute(async (req, res) => {
  const { name, email, password, inviteCode: code } = req.body || {};
  if (!name || !email || !password || !code) return res.status(400).json({ message: 'Name, email, password, and team invite code are required.' });
  if (String(password).length < 8) return res.status(400).json({ message: 'Use a password with at least 8 characters.' });
  if (await User.findOne({ email: String(email).toLowerCase().trim() })) return res.status(409).json({ message: 'An account with this email already exists.' });
  const team = await Team.findOne({ inviteCode: String(code).trim().toUpperCase() });
  if (!team) return res.status(404).json({ message: 'That team code was not found.' });
  if (team.members.length >= 5) return res.status(400).json({ message: 'This team already has 5 members.' });
  const user = await User.create({ name: String(name).trim(), email: String(email).toLowerCase().trim(), passwordHash: await bcrypt.hash(password, 12), role: 'member', team: team._id });
  team.members.push(user._id); await team.save();
  res.status(201).json({ token: tokenFor(user), user: { ...safeUser(user), team: team._id }, team: { id: team._id, name: team.name, inviteCode: team.inviteCode, startingCredits: team.startingCredits, spent: team.spent } });
}));
app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const { email, password } = req.body || {};
  const user = await User.findOne({ email: String(email || '').toLowerCase().trim() }).populate('team');
  if (!user || !(await bcrypt.compare(String(password || ''), user.passwordHash))) return res.status(401).json({ message: 'Email or password is incorrect.' });
  res.json({ token: tokenFor(user), user: safeUser(user), team: user.team ? { id: user.team._id, name: user.team.name, inviteCode: user.team.inviteCode, startingCredits: user.team.startingCredits, spent: user.team.spent } : null });
}));
app.get('/api/auth/me', auth, asyncRoute(async (req, res) => {
  const user = await User.findById(req.user._id).populate('team');
  let team = null;
  if (user.team) {
    const balance = await getTeamBalance(user.team._id);
    team = { id: user.team._id, name: user.team.name, inviteCode: user.team.inviteCode, startingCredits: user.team.startingCredits, spent: user.team.spent, projectReserve: user.team.projectReserve, available: balance.available, members: await User.find({ team: user.team._id }).select('name email role') };
  }
  res.json({ user: safeUser(user), team });
}));
app.get('/api/lots', asyncRoute(async (req, res) => {
  const lots = await AuctionLot.find().populate('currentLeaderTeam', 'name').populate('winningTeam', 'name').sort({ type: 1, order: 1, createdAt: 1 });
  res.json({ lots: lots.map(presentLot) });
}));
app.get('/api/teams/leaderboard', asyncRoute(async (req, res) => {
  const teams = await Team.find().populate('leader', 'name').populate('projectLot', 'title').sort({ spent: 1, createdAt: 1 });
  const data = await Promise.all(teams.map(async (team) => {
    const balance = await getTeamBalance(team._id);
    const memberCount = team.members.length;
    const activeLeads = await AuctionLot.countDocuments({ status: 'open', currentLeaderTeam: team._id });
    return { id: team._id, name: team.name, leaderName: team.leader?.name || 'Team lead', creditsLeft: balance.available, spent: team.spent, project: team.projectLot?.title || null, memberCount, activeLeads };
  }));
  res.json({ teams: data.sort((a,b) => b.creditsLeft - a.creditsLeft) });
}));
app.get('/api/bids/recent', asyncRoute(async (req, res) => {
  const bids = await Bid.find().populate('team', 'name').populate('user', 'name').populate('lot', 'title type').sort({ createdAt: -1 }).limit(12);
  res.json({ bids: bids.map(b => ({ id:b._id, team:b.team?.name || 'Team', user:b.user?.name || 'Member', lot:b.lot?.title || 'Auction item', type:b.lot?.type, amount:b.amount, createdAt:b.createdAt })) });
}));
app.get('/api/team/balance', auth, asyncRoute(async (req, res) => {
  if (!req.user.team) return res.json({ team: null });
  const team = await Team.findById(req.user.team._id || req.user.team).populate('projectLot', 'title minimumBuy');
  const balance = await getTeamBalance(team._id);
  res.json({ team: { id: team._id, name: team.name, inviteCode: team.inviteCode, startingCredits: team.startingCredits, spent: team.spent, projectReserve: team.projectReserve, available: balance.available, project: team.projectLot } });
}));
app.post('/api/lots/:id/bid', auth, requireLeader, asyncRoute(async (req, res) => {
  const amount = Number(req.body?.amount);
  if (!Number.isInteger(amount) || amount <= 0 || amount % 5 !== 0) return res.status(400).json({ message: 'Bid must be a positive multiple of 5 TechCoins.' });
  const lot = await AuctionLot.findById(req.params.id);
  if (!lot) return res.status(404).json({ message: 'Auction item not found.' });
  if (lot.status !== 'open') return res.status(400).json({ message: 'This auction lot is closed.' });
  const teamId = req.user.team._id || req.user.team;
  const team = await Team.findById(teamId);
  if (!team) return res.status(400).json({ message: 'Your account is not linked to a team.' });
  if (lot.currentLeaderTeam && lot.currentLeaderTeam.toString() === team._id.toString() && amount <= lot.currentBid) return res.status(400).json({ message: 'Your new bid must exceed your current bid.' });
  if (amount < (lot.currentBid ? lot.currentBid + 5 : lot.openingBid)) return res.status(400).json({ message: `The next valid bid is ${lot.currentBid ? lot.currentBid + 5 : lot.openingBid} TC.` });
  if (lot.type === 'project') {
    if (team.projectLot && team.projectLot.toString() !== lot._id.toString()) return res.status(400).json({ message: 'Your team already owns a project idea.' });
    const otherProjectLead = await AuctionLot.findOne({ _id: { $ne: lot._id }, type: 'project', status: 'open', currentLeaderTeam: team._id });
    if (otherProjectLead) return res.status(400).json({ message: `Your team is already leading ${otherProjectLead.title}. Drop that lead before bidding on another idea.` });
  }
  const existing = lot.currentLeaderTeam?.toString() === team._id.toString() ? lot.currentBid : 0;
  const balance = await getTeamBalance(team._id, lot._id);
  const wasLeadingProject = lot.type === 'project' && lot.currentLeaderTeam?.toString() === team._id.toString();
  const availableForThisLot = balance.available + existing + (wasLeadingProject ? lot.minimumBuy : 0);
  const minimumReserve = lot.type === 'project' ? lot.minimumBuy : 0;
  if (amount + minimumReserve > availableForThisLot) {
    const needed = amount + minimumReserve;
    return res.status(400).json({ message: lot.type === 'project' ? `Your bid must leave at least ${lot.minimumBuy} TC available for the required tech stack. You have ${availableForThisLot} TC available for this lot.` : `Not enough available credits. You have ${availableForThisLot} TC available for this lot.` });
  }
  lot.currentBid = amount; lot.currentLeaderTeam = team._id; lot.currentLeaderUser = req.user._id;
  await lot.save();
  await Bid.create({ lot: lot._id, team: team._id, user: req.user._id, amount });
  const freshBalance = await getTeamBalance(team._id);
  res.status(201).json({ message: 'Bid placed successfully.', lot: presentLot(await AuctionLot.findById(lot._id).populate('currentLeaderTeam', 'name')), available: freshBalance.available });
}));
app.post('/api/admin/lots/:id/close', auth, requireAdmin, asyncRoute(async (req, res) => {
  const lot = await AuctionLot.findById(req.params.id);
  if (!lot) return res.status(404).json({ message: 'Auction item not found.' });
  if (lot.status === 'closed') return res.status(400).json({ message: 'This lot is already closed.' });
  lot.status = 'closed';
  if (lot.currentLeaderTeam) {
    const team = await Team.findById(lot.currentLeaderTeam);
    if (team) {
      if (lot.type === 'project') {
        if (team.projectLot && team.projectLot.toString() !== lot._id.toString()) return res.status(400).json({ message: 'This team already owns a different project.' });
        team.projectLot = lot._id; team.projectReserve = lot.minimumBuy;
      }
      team.spent += lot.currentBid;
      await team.save();
    }
    lot.winningTeam = lot.currentLeaderTeam; lot.winningBid = lot.currentBid;
  }
  await lot.save();
  res.json({ message: 'Lot closed.', lot: presentLot(await AuctionLot.findById(lot._id).populate('winningTeam', 'name')) });
}));
app.post('/api/admin/lots/:id/reopen', auth, requireAdmin, asyncRoute(async (req, res) => {
  const lot = await AuctionLot.findById(req.params.id);
  if (!lot) return res.status(404).json({ message: 'Auction item not found.' });
  if (lot.status !== 'closed') return res.status(400).json({ message: 'Lot is already open.' });
  if (lot.winningTeam) {
    const team = await Team.findById(lot.winningTeam);
    if (team) {
      team.spent = Math.max(0, team.spent - lot.winningBid);
      if (lot.type === 'project' && team.projectLot?.toString() === lot._id.toString()) { team.projectLot = null; team.projectReserve = 0; }
      await team.save();
    }
  }
  lot.status = 'open'; lot.winningTeam = null; lot.winningBid = 0;
  await lot.save();
  res.json({ message: 'Lot reopened.', lot: presentLot(lot) });
}));
app.post('/api/admin/auction/reset', auth, requireAdmin, asyncRoute(async (req, res) => {
  await Bid.deleteMany({});
  await AuctionLot.updateMany({}, { $set: { currentBid: 0, currentLeaderTeam: null, currentLeaderUser: null, winningTeam: null, winningBid: 0, status: 'open' } });
  await Team.updateMany({}, { $set: { spent: 0, projectLot: null, projectReserve: 0 } });
  res.json({ message: 'Auction reset. All lots are open and team balances are restored.' });
}));
app.get('/api/admin/summary', auth, requireAdmin, asyncRoute(async (req, res) => {
  const [teams, users, openLots, closedLots, bids] = await Promise.all([Team.countDocuments(), User.countDocuments({ role: { $ne: 'admin' } }), AuctionLot.countDocuments({ status: 'open' }), AuctionLot.countDocuments({ status: 'closed' }), Bid.countDocuments()]);
  res.json({ teams, users, openLots, closedLots, bids });
}));

async function seedData() {
  for (const item of projectLots) {
    const { _id, ...data } = item;
    await AuctionLot.updateOne({ slug: data.slug }, { $setOnInsert: data }, { upsert: true });
  }
  for (let i = 0; i < techLots.length; i++) {
    const [slug,title,type,category,description,openingBid] = techLots[i];
    await AuctionLot.updateOne({ slug }, { $setOnInsert: { slug,title,type,category,description,openingBid,order:20+i,status:'open' } }, { upsert: true });
  }
  const adminEmail = String(process.env.ADMIN_EMAIL || '').toLowerCase().trim();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (adminEmail && adminPassword && !(await User.findOne({ email: adminEmail }))) {
    await User.create({ name:'Auction Admin', email:adminEmail, passwordHash:await bcrypt.hash(adminPassword,12), role:'admin' });
    console.log(`Seeded admin account for ${adminEmail}`);
  }
}

app.use(express.static(path.join(__dirname, '../client/dist')));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(__dirname, '../client/dist/index.html'));
});
app.use((err, req, res, next) => {
  console.error(err);
  if (err && err.code === 11000) return res.status(409).json({ message: 'This email or team code is already in use.' });
  res.status(500).json({ message: process.env.NODE_ENV === 'production' ? 'Something went wrong. Please try again.' : (err.message || 'Internal server error') });
});

const port = Number(process.env.PORT || 10000);
if (!process.env.MONGODB_URI) {
  console.error('MONGODB_URI is required. Copy .env.example to .env and configure MongoDB Atlas.');
  process.exit(1);
}
mongoose.connect(process.env.MONGODB_URI).then(async () => {
  await seedData();
  app.listen(port, () => console.log(`TechStack Wars running on port ${port}`));
}).catch(err => { console.error('MongoDB connection failed:', err.message); process.exit(1); });
