import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, BadgeCheck, Banknote, BarChart3,
  Bell, Blocks, BookOpen, Check, ChevronDown, ChevronRight, CircleHelp, Clock3, Code2,
  Copy, Crown, Flame, Gavel, Github, Globe2, LayoutDashboard, LogOut, Menu, Plus,
  Radio, RefreshCw, ShieldCheck, Sparkles, Trophy, Users, Wallet, X, Zap
} from 'lucide-react';
import { io } from 'socket.io-client';
import './styles.css';

const API = import.meta.env.VITE_API_URL || '';
const money = (n) => `${Number(n || 0).toLocaleString('en-IN')} TC`;
const fmtTime = (v) => v ? new Date(v).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—';

async function api(path, { token, ...options } = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.message || 'Something went wrong'), { status: response.status, data });
  return data;
}

const typeLabel = { project: 'Problem statement', technology: 'Technology', resource: 'Resource', powerup: 'Power-up' };
const categoryIcon = (category = '') => /AI|RAG|OCR|EdTech/i.test(category) ? Sparkles : /Security/i.test(category) ? ShieldCheck : /Civic|Social|Safety/i.test(category) ? Globe2 : /Developer/i.test(category) ? Code2 : Blocks;

function App() {
  const [token, setToken] = useState(localStorage.getItem('tsw_token') || '');
  const [user, setUser] = useState(null);
  const [team, setTeam] = useState(null);
  const [lots, setLots] = useState([]);
  const [bids, setBids] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [adminSummary, setAdminSummary] = useState(null);
  const [batches, setBatches] = useState([]);
  // Remembered per browser so a reload keeps the admin on the batch they are running.
  const [selectedBatchId, setSelectedBatchIdState] = useState(() => { try { return localStorage.getItem('tsw_admin_batch') || ''; } catch { return ''; } });
  const setSelectedBatchId = useCallback((id) => { setSelectedBatchIdState(id); try { localStorage.setItem('tsw_admin_batch', id || ''); } catch { /* storage optional */ } }, []);
  const [problemStatements, setProblemStatements] = useState([]);
  const [problemOrder, setProblemOrder] = useState([]);
  const [timedAuctions, setTimedAuctions] = useState([]);
  const [problemAuction, setProblemAuction] = useState(null);
  const [auctionNow, setAuctionNow] = useState(Date.now());
  const [mySubmission, setMySubmission] = useState(null);
  const [submissionForm, setSubmissionForm] = useState({ projectName: '', projectDescription: '', githubUrl: '', deployedUrl: '', demoVideoUrl: '', documentationUrl: '', techStack: [], knownLimitations: '', aiUsageDisclosure: '' });
  const [problemForm, setProblemForm] = useState({ problemStatementId: '', title: '', description: '', openingBid: 20, minimumBuy: '', techItems: '', organization: '', sourceUrl: '', sourceEdition: '', category: 'General', difficulty: 'Intermediate' });
  const [importFile, setImportFile] = useState(null);
  const [importPreview, setImportPreview] = useState(null);
  const [activeView, setActiveView] = useState('overview');
  const [authMode, setAuthMode] = useState('create');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [notice, setNotice] = useState(null);
  const [selectedLot, setSelectedLot] = useState(null);
  const [bidAmount, setBidAmount] = useState({});
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [refreshing, setRefreshing] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const loadInFlight = useRef(false);
  const loadQueued = useRef(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);
  const [currentBids, setCurrentBids] = useState([]);
  const [workspace, setWorkspace] = useState(null);
  const [sprintAdmin, setSprintAdmin] = useState(null);
  const [packAdmin, setPackAdmin] = useState(null);
  const formDirty = useRef(false);
  const lastPhase = useRef(null);
  const activeViewRef = useRef('overview');

  const flash = useCallback((message, kind = 'success') => {
    setNotice({ message, kind });
    window.setTimeout(() => setNotice(null), 3600);
  }, []);

  const applyProblemAuction = useCallback((data) => {
    setProblemAuction(data);
    setCurrentBids(data?.currentBids || []);
    if (data?.serverTime) setClockOffset(data.serverTime - Date.now());
  }, []);

  const loadData = useCallback(async (showLoader = false) => {
    // If an update arrives while a load is running, remember it and load once more
    // afterwards instead of dropping it (otherwise a fast bid could be missed).
    if (loadInFlight.current) { loadQueued.current = true; return; }
    loadInFlight.current = true;
    if (showLoader) setRefreshing(true);
    try {
      let me = null;
      if (token) {
        try {
          me = await api('/api/auth/me', { token });
          setUser(me.user); setTeam(me.team);
        } catch (e) {
          if (/session|sign in/i.test(e.message)) { setToken(''); localStorage.removeItem('tsw_token'); setUser(null); setTeam(null); }
        }
      }
      if (me?.user?.role !== 'admin') {
        // Students only ever see their own batch: lots, bid tape, leaderboard and live auction.
        const teamBatch = me?.team?.batch?._id || me?.team?.batch || '';
        const scope = teamBatch ? `?batchId=${teamBatch}` : '';
        const [lotData, bidData, teamData] = await Promise.all([
          api(`/api/lots${scope}`), api(`/api/bids/recent${scope}`), api(`/api/teams/leaderboard${scope}`)
        ]);
        setLots(lotData.lots || []); setBids(bidData.bids || []); setLeaderboard(teamData.teams || []);
        if (me && teamBatch) {
          try { applyProblemAuction(await api(`/api/batches/${teamBatch}/problem-auction`, { token })); }
          catch (error) { if (!/No problem-statement auction/.test(error.message)) throw error; }
        }
        if (me?.user?.role === 'leader') {
          try {
            const submission = await api('/api/submissions/mine', { token });
            setMySubmission(submission.submission || null);
            // Never overwrite what the lead is typing with the last saved copy.
            if (submission.submission && !formDirty.current) setSubmissionForm(submission.submission);
          } catch { /* submission is optional until the build sprint */ }
        }
        if (me?.team) {
          // The phase comes with /me, so during the auction we skip the heavier workspace call.
          const phase = me.team.batch?.phase;
          // When the admin starts the sprint, take everyone straight to their workspace once.
          if (lastPhase.current && lastPhase.current !== 'build_sprint' && phase === 'build_sprint') { setActiveView('build'); flash('The build sprint has started. Your workspace is open.'); }
          lastPhase.current = phase;
          if (!PRE_SPRINT.includes(phase) || activeViewRef.current === 'build') {
            try {
              const ws = await api('/api/team/workspace', { token });
              setWorkspace(ws);
              if (ws.serverTime) setClockOffset(ws.serverTime - Date.now());
            } catch { /* workspace is optional before the sprint */ }
          }
        }
      }
      if (me) {
        try {
          if (me.user.role === 'admin') {
            const batchData = await api('/api/admin/batches', { token });
            setBatches(batchData.batches || []);
            const list = batchData.batches || [];
            // Default to the newest active batch (where the event is running), not the oldest one.
            const newestFirst = [...list].reverse();
            const fallback = (newestFirst.find(batch => batch.status === 'active') || newestFirst.find(batch => batch.status !== 'archived') || newestFirst[0])?._id;
            const batchId = list.some(batch => batch._id === selectedBatchId) ? selectedBatchId : fallback;
            if (batchId) {
              if (batchId !== selectedBatchId) setSelectedBatchId(batchId);
              const [summary, scopedLots, scopedBids, scopedTeams, statements, auctions] = await Promise.all([
                api(`/api/admin/batches/${batchId}/summary`, { token }),
                api(`/api/admin/batches/${batchId}/lots`, { token }),
                api(`/api/bids/recent?batchId=${batchId}`),
                api(`/api/teams/leaderboard?batchId=${batchId}`),
                api(`/api/admin/batches/${batchId}/problem-statements`, { token }),
                api(`/api/admin/batches/${batchId}/timed-auctions`, { token })
              ]);
              setAdminSummary(summary);
              setLots(scopedLots.lots || []);
              setBids(scopedBids.bids || []);
              setLeaderboard(scopedTeams.teams || []);
              setProblemStatements(statements.problemStatements || []);
              setProblemOrder(previous => {
                const ids = (statements.problemStatements || []).map(statement => statement._id);
                return previous.length === ids.length && previous.every(id => ids.includes(id)) ? previous : ids;
              });
              setTimedAuctions(auctions.auctions || []);
              const [sequence, sprint, packs] = await Promise.all([
                api(`/api/batches/${batchId}/problem-auction`, { token }),
                api(`/api/admin/batches/${batchId}/build-sprint`, { token }),
                api(`/api/admin/batches/${batchId}/packs`, { token })
              ]);
              applyProblemAuction(sequence);
              setSprintAdmin(sprint);
              setPackAdmin(packs);
            }
          }
        } catch (e) {
          if (/session|sign in/i.test(e.message)) { setToken(''); localStorage.removeItem('tsw_token'); setUser(null); setTeam(null); }
        }
      }
    } catch (e) {
      if (showLoader) flash(e.message, 'error');
    } finally {
      loadInFlight.current = false;
      if (showLoader) setRefreshing(false);
      if (loadQueued.current) { loadQueued.current = false; window.setTimeout(() => loadData(), 50); }
    }
  }, [token, flash, selectedBatchId, applyProblemAuction]);

  // Live updates: the server pushes "auction:changed" over Socket.IO after every bid,
  // deadline, or admin action, and the browser refetches immediately. Polling stays as
  // a safety net: slow (20s) while the socket is connected, fast (4s) if it drops.
  const loadRef = useRef(loadData);
  useEffect(() => { loadRef.current = loadData; }, [loadData]);
  useEffect(() => { loadData(); }, [loadData]);
  useEffect(() => { activeViewRef.current = activeView; if (activeView === 'build') loadData(); }, [activeView]);
  useEffect(() => {
    if (!token) return undefined;
    const socket = io(API || undefined, { transports: ['websocket', 'polling'], reconnectionDelayMax: 5000 });
    socket.on('connect', () => { setLiveConnected(true); loadRef.current(); });
    socket.on('disconnect', () => setLiveConnected(false));
    socket.on('hello', ({ serverTime }) => serverTime && setClockOffset(serverTime - Date.now()));
    socket.on('auction:changed', () => {
      // Small random spread so 50 browsers don't all hit the API in the same millisecond.
      window.setTimeout(() => loadRef.current(), Math.random() * 400);
    });
    return () => { socket.disconnect(); setLiveConnected(false); };
  }, [token]);
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') loadData(); }, liveConnected ? 20000 : 4000);
    return () => clearInterval(id);
  }, [loadData, liveConnected]);
  useEffect(() => { const id = setInterval(() => setAuctionNow(Date.now() + clockOffset), 250); return () => clearInterval(id); }, [clockOffset]);

  const projects = useMemo(() => lots.filter(x => x.type === 'project'), [lots]);
  const techLots = useMemo(() => lots.filter(x => x.type !== 'project'), [lots]);
  const openLots = lots.filter(x => x.status === 'open').length;
  const totalBids = bids.length;
  const liveLeaders = lots.filter(x => x.status === 'open' && x.currentLeaderTeam).length;
  const isLeader = user?.role === 'leader';
  const isAdmin = user?.role === 'admin';
  const teamIsLeadingProject = projects.some(p => p.status === 'open' && p.currentLeaderTeam?.id === team?.id);

  async function submitAuth(e) {
    e.preventDefault(); setAuthError(''); setAuthBusy(true);
    const fd = new FormData(e.currentTarget);
    const payload = Object.fromEntries(fd.entries());
    try {
      const endpoint = authMode === 'create' ? '/api/auth/register-team' : authMode === 'join' ? '/api/auth/join-team' : '/api/auth/login';
      const result = await api(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      localStorage.setItem('tsw_token', result.token); setToken(result.token); setUser(result.user); setTeam(result.team);
      flash(authMode === 'create' ? 'Team created. Your invite code is ready.' : authMode === 'join' ? 'You joined the team.' : 'Welcome back.');
      await loadData();
    } catch (e) { setAuthError(e.message); }
    finally { setAuthBusy(false); }
  }

  function logout() { localStorage.removeItem('tsw_token'); setToken(''); setUser(null); setTeam(null); setAdminSummary(null); setActiveView('overview'); setProfileMenuOpen(false); flash('You have been signed out.'); }

  async function buyNow(lot) {
    if (!isLeader) { flash('Only your team lead can buy.', 'error'); return; }
    if (!window.confirm(`Buy ${lot.title} now for ${money(lot.openingBid)}?`)) return;
    try { const r = await api(`/api/lots/${lot._id}/buy`, { method: 'POST', token, body: '{}' }); flash(r.message); setSelectedLot(null); await loadData(); }
    catch (e) { flash(e.message, 'error'); loadData(); }
  }

  async function setResourcesUnlocked(unlocked) {
    if (!window.confirm(unlocked ? 'Open Tech & resources buying and the pack store now, before the problem-statement auction ends?' : 'Lock buying again until the problem-statement auction ends?')) return;
    try { const r = await api(`/api/admin/batches/${selectedBatchId}/resources-unlock`, { method: 'POST', token, body: JSON.stringify({ unlocked }) }); flash(r.message); await loadData(); }
    catch (e) { flash(e.message, 'error'); }
  }

  async function placeBid(lot, amountOverride) {
    if (!token) { flash('Sign in to place a bid.', 'error'); return; }
    if (!isLeader) { flash('Only your team lead can place bids.', 'error'); return; }
    const amount = Number(amountOverride ?? (bidAmount[lot._id] || (lot.currentBid ? lot.currentBid + 5 : lot.openingBid)));
    try {
      const result = await api(`/api/lots/${lot._id}/bid`, { method: 'POST', token, body: JSON.stringify({ amount }) });
      flash(`Bid placed: ${money(amount)} on ${lot.title}`);
      setBidAmount(prev => ({ ...prev, [lot._id]: amount + 5 }));
      setSelectedLot(null);
      await loadData();
    } catch (e) { flash(e.message, 'error'); loadData(); /* someone outbid us: show the new price now */ }
  }

  async function adminAction(path, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return;
    try { const result = await api(path, { method: 'POST', token, body: '{}' }); flash(result.message || 'Updated.'); await loadData(); }
    catch (e) { flash(e.message, 'error'); }
  }

  async function assignLot(lot, teamId, price) {
    const teamName = leaderboard.find(t => String(t.id) === String(teamId))?.name || 'this team';
    if (!window.confirm(`Assign "${lot.title}" to ${teamName} for ${price === '' ? lot.openingBid : price} TC?`)) return;
    try { const r = await api(`/api/admin/batches/${selectedBatchId}/lots/${lot._id}/assign`, { method: 'POST', token, body: JSON.stringify({ teamId, price: price === '' ? undefined : Number(price) }) }); flash(r.message); await loadData(); }
    catch (e) { flash(e.message, 'error'); }
  }

  async function swapProjects(teamAId, teamBId, refundPacks) {
    const name = id => leaderboard.find(t => String(t.id) === String(id));
    const [a, b] = [name(teamAId), name(teamBId)];
    if (!window.confirm(`Swap problem statements?

${a?.name}: ${a?.project} → ${b?.project}
${b?.name}: ${b?.project} → ${a?.project}

Each team keeps what it paid. ${refundPacks ? 'Both teams get their pack credits back and must buy packs again.' : 'Bought packs are kept; any newly required categories must still be bought.'}`)) return;
    try { const r = await api(`/api/admin/batches/${selectedBatchId}/swap-projects`, { method: 'POST', token, body: JSON.stringify({ teamAId, teamBId, refundPacks }) }); flash(r.message); await loadData(); }
    catch (e) { flash(e.message, 'error'); }
  }

  async function createBatch(e) {
    e.preventDefault();
    const formEl = e.currentTarget; // React clears currentTarget after the await below
    const form = new FormData(formEl);
    try {
      const result = await api('/api/admin/batches', { method: 'POST', token, body: JSON.stringify(Object.fromEntries(form.entries())) });
      setBatches(prev => [...prev, result.batch]);
      setSelectedBatchId(result.batch._id);
      flash(`Batch ${result.batch.code} created with the default pack store.`);
      formEl.reset();
    } catch (e) { flash(e.message, 'error'); }
  }

  const selectedBatch = batches.find(batch => batch._id === selectedBatchId);
  async function activateBatch() {
    if (!selectedBatchId) return;
    try {
      const result = await api(`/api/admin/batches/${selectedBatchId}`, { method: 'PATCH', token, body: JSON.stringify({ status: 'active' }) });
      setBatches(prev => prev.map(batch => batch._id === selectedBatchId ? result.batch : batch));
      flash('Batch is active. Students can now bid.');
    } catch (e) { flash(e.message, 'error'); }
  }

  async function sprintAction(action, body = {}) {
    if (!selectedBatchId) return;
    try {
      await api(`/api/admin/batches/${selectedBatchId}/build-sprint/${action}`, { method: 'POST', token, body: JSON.stringify(body) });
      flash(action === 'start' ? 'Build sprint started. Students were moved to their workspace.' : action === 'end' ? 'Build sprint ended. Submission grace period running.' : 'Build sprint extended.');
      await loadData(true);
    } catch (e) {
      if (action === 'start' && e.data?.needsOverride && window.confirm(e.message)) {
        return sprintAction('start', { ...body, ...(e.data.needsOverride === 'packs' ? { autoBuyPacks: true } : { override: true }) });
      }
      flash(e.message, 'error');
    }
  }

  async function createProblemStatement(e) {
    e.preventDefault();
    if (!selectedBatchId) return flash('Select a batch first.', 'error');
    try {
      await api(`/api/admin/batches/${selectedBatchId}/problem-statements`, { method: 'POST', token, body: JSON.stringify(problemForm) });
      flash('Problem statement created.');
      setProblemForm({ problemStatementId: '', title: '', description: '', openingBid: 20, minimumBuy: '', techItems: '', organization: '', sourceUrl: '', sourceEdition: '', category: 'General', difficulty: 'Intermediate' });
      await loadData(true);
    } catch (e) { flash(e.message, 'error'); }
  }

  async function previewImport() {
    if (!selectedBatchId || !importFile) return flash('Select a batch and a .csv or .xlsx file first.', 'error');
    const form = new FormData();
    form.append('file', importFile);
    try {
      const response = await fetch(`${API}/api/admin/batches/${selectedBatchId}/catalog/import/preview`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Import preview failed.');
      setImportPreview(data);
      flash(data.invalidRows ? `${data.invalidRows} row(s) need fixing. See the list below.` : 'Preview ready. Check it, then confirm.', data.invalidRows ? 'error' : 'success');
    } catch (e) { setImportPreview(null); flash(e.message, 'error'); }
  }

  async function confirmImport() {
    if (!importPreview?.token) return;
    try {
      const r = await api(`/api/admin/batches/${selectedBatchId}/catalog/import/confirm`, { method: 'POST', token, body: JSON.stringify({ token: importPreview.token }) });
      setImportPreview(null); setImportFile(null);
      flash(`Imported: ${r.problemsCreated} new + ${r.problemsUpdated} updated problem statements, ${r.techCreated} new + ${r.techUpdated} updated tech/resources.`);
      await loadData(true);
    } catch (e) { flash(e.message, 'error'); }
  }

  // Template downloads need the admin token, so fetch them instead of using a plain link.
  async function downloadTemplate(format, kind = 'problems') {
    if (!selectedBatchId) return flash('Select a batch first.', 'error');
    try {
      const response = await fetch(`${API}/api/admin/batches/${selectedBatchId}/catalog/template?format=${format}&kind=${kind}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || 'Download failed.');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = format === 'csv' ? ({ tech: 'auction-extras-template.csv', packs: 'packs-template.csv' }[kind] || 'problem-statements-template.csv') : 'techstack-wars-catalog-template.xlsx';
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { flash(e.message, 'error'); }
  }

  async function buyPack(pack, category) {
    if (!window.confirm(`Buy ${pack.name} (${category}) for ${money(pack.price)}? Purchases are final.`)) return;
    try { const r = await api(`/api/team/packs/${pack.id}/buy`, { method: 'POST', token, body: '{}' }); flash(r.message); await loadData(); }
    catch (e) { flash(e.message, 'error'); loadData(); }
  }

  async function packAdminAction(action, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return;
    try { const r = await api(`/api/admin/batches/${selectedBatchId}/packs/${action}`, { method: 'POST', token, body: '{}' }); flash(r.message, r.failed?.length ? 'error' : 'success'); await loadData(true); }
    catch (e) { flash(e.message, 'error'); }
  }

  async function saveSubmission(finalize = false, extra = {}) {
    try {
      const payload = { ...submissionForm, ...extra, techStack: Array.isArray(submissionForm.techStack) ? submissionForm.techStack : String(submissionForm.techStack || '').split(',').map(value => value.trim()).filter(Boolean) };
      const result = await api(finalize ? '/api/submissions/mine/finalize' : '/api/submissions/mine/draft', { method: finalize ? 'POST' : 'PUT', token, body: JSON.stringify(payload) });
      setMySubmission(result.submission);
      formDirty.current = false;
      flash(finalize ? 'Submission finalized. Good luck!' : 'Draft saved. Your team can see it now.');
      loadData();
    } catch (e) { flash(e.message, 'error'); }
  }

  async function configureTimedAuction(lot) {
    if (!selectedBatchId) return;
    try {
      await api(`/api/admin/batches/${selectedBatchId}/timed-auctions`, { method: 'POST', token, body: JSON.stringify({ lotId: lot._id, name: `${lot.title} auction`, category: lot.type, durationSeconds: 300, startingBid: lot.openingBid, minimumIncrement: 5 }) });
      flash('Timed auction scheduled.');
      await loadData(true);
    } catch (e) { flash(e.message, 'error'); }
  }

  async function timedAuctionAction(id, action) {
    try {
      await api(`/api/admin/batches/${selectedBatchId}/timed-auctions/${id}/${action}`, { method: 'POST', token, body: '{}' });
      flash(`Auction ${action}ed.`);
      await loadData(true);
    } catch (e) { flash(e.message, 'error'); }
  }

  async function configureProblemAuction(e) {
    e.preventDefault();
    try {
      const payload = Object.fromEntries(new FormData(e.currentTarget).entries());
      payload.durationSeconds = Number(payload.durationSeconds);
      payload.transitionDelaySeconds = Number(payload.transitionDelaySeconds);
      payload.startingBid = Number(payload.startingBid);
      payload.minimumIncrement = Number(payload.minimumIncrement);
      payload.lotOrder = problemOrder.length ? problemOrder : problemStatements.map(statement => statement._id);
      const result = await api(`/api/batches/${selectedBatchId}/problem-auction/configure`, { method: 'POST', token, body: JSON.stringify(payload) });
      setProblemAuction({ sequence: result.sequence, eligibleTeams: 0 });
      flash('Sequential auction configured.');
    } catch (e) { flash(e.message, 'error'); }
  }

  async function problemAuctionAction(action, confirmation) {
    if (confirmation && !window.confirm(confirmation)) return;
    try {
      const result = await api(`/api/batches/${selectedBatchId}/problem-auction/${action}`, { method: 'POST', token, body: '{}' });
      setProblemAuction(result);
      flash(action === 'start' ? 'Problem statement auction started.' : `Auction sequence ${action}d.`);
    } catch (e) { flash(e.message, 'error'); }
  }

  const filteredLots = useMemo(() => {
    let source = activeView === 'projects' ? projects : activeView === 'technology' ? techLots : lots;
    if (filter !== 'all') source = source.filter(l => l.status === filter);
    if (search.trim()) source = source.filter(l => `${l.title} ${l.category} ${l.description}`.toLowerCase().includes(search.toLowerCase()));
    return source;
  }, [activeView, projects, techLots, lots, filter, search]);

  if (!user) return <AuthScreen mode={authMode} setMode={setAuthMode} onSubmit={submitAuth} busy={authBusy} error={authError} />;

  return <div className="app-shell">
    <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
      <div className="brand"><div className="brand-mark"><Gavel size={19} strokeWidth={2.6}/></div><div><span className="brand-name">TECHSTACK<span>WARS</span></span><small>THE AUCTION BUILDATHON</small></div><button className="icon-button sidebar-close" onClick={() => setSidebarOpen(false)}><X size={18}/></button></div>
      <div className="event-pill"><span className="live-dot"/> <span>AUCTION ARENA</span><span className="event-edition">01 / LIVE</span></div>
      <div className="nav-label">WORKSPACE</div>
      <nav className="side-nav">
        <button className={activeView === 'overview' ? 'nav-active' : ''} onClick={() => {setActiveView('overview');setSidebarOpen(false)}}><LayoutDashboard size={17}/> Overview</button>
        <button className={activeView === 'projects' ? 'nav-active' : ''} onClick={() => {setActiveView('projects');setSidebarOpen(false)}}><Blocks size={17}/> Problem statements <span className="nav-count">{projects.length}</span></button>
        <button className={activeView === 'technology' ? 'nav-active' : ''} onClick={() => {setActiveView('technology');setSidebarOpen(false)}}><Code2 size={17}/> Tech & resources</button>
        <button className={activeView === 'leaderboard' ? 'nav-active' : ''} onClick={() => {setActiveView('leaderboard');setSidebarOpen(false)}}><Trophy size={17}/> Leaderboard</button>
        <button className={activeView === 'activity' ? 'nav-active' : ''} onClick={() => {setActiveView('activity');setSidebarOpen(false)}}><Activity size={17}/> Bid activity</button>
        <button className={activeView === 'problem-auction' ? 'nav-active' : ''} onClick={() => {setActiveView('problem-auction');setSidebarOpen(false)}}><Gavel size={17}/> Live auction {(problemAuction?.sequence?.status === 'active' || problemAuction?.standaloneAuction) && <span className="nav-live">LIVE</span>}</button>
        {!isAdmin && team && <button className={activeView === 'build' ? 'nav-active' : ''} onClick={() => {setActiveView('build');setSidebarOpen(false)}}><Code2 size={17}/> Build sprint {workspace?.batch?.phase === 'build_sprint' && <span className="nav-live">LIVE</span>}</button>}
        {isAdmin && <><div className="nav-label nav-label-spaced">CONTROL ROOM</div><button className={activeView === 'admin' ? 'nav-active' : ''} onClick={() => {setActiveView('admin');setSidebarOpen(false)}}><ShieldCheck size={17}/> Admin controls</button></>}
      </nav>
      <div className="sidebar-bottom">
        <div className="help-card"><div className="help-icon"><CircleHelp size={17}/></div><div><strong>Need a quick guide?</strong><span>Learn how bidding works.</span></div><ChevronRight size={15}/><button aria-label="Show guide" onClick={() => setSelectedLot({ guide: true })}/></div>
        <div className="sidebar-user"><div className="avatar">{user.name?.slice(0,1).toUpperCase()}</div><div className="sidebar-user-info"><strong>{user.name}</strong><span>{isAdmin ? 'Auction administrator' : isLeader ? 'Team lead' : 'Team member'}</span></div><button className="logout-button" title="Sign out" aria-label="Log out" onClick={logout}><LogOut size={15}/><span>Log out</span></button></div>
      </div>
    </aside>

    <main className="main-area">
      <header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" onClick={() => setSidebarOpen(true)}><Menu size={20}/></button><div className="breadcrumb">ARENA <ChevronRight size={13}/> <span>{activeView === 'overview' ? 'OVERVIEW' : activeView.replace('-', ' ').toUpperCase()}</span></div>{isAdmin && batches.length > 0 && <label className="topbar-batch" title="Every page shows this batch's auction, bids, teams and leaderboard">BATCH<select value={selectedBatchId} onChange={e => setSelectedBatchId(e.target.value)}>{batches.map(batch => <option key={batch._id} value={batch._id}>{batch.code} · {batch.status}</option>)}</select></label>}</div><div className="topbar-right"><div className={`sync-status ${liveConnected ? '' : 'sync-offline'}`}><span className="live-dot"/> {liveConnected ? 'LIVE' : 'RECONNECTING'}</div><button className={`icon-button refresh-button ${refreshing ? 'spin' : ''}`} title="Refresh data" onClick={() => loadData(true)}><RefreshCw size={16}/></button><div className="topbar-divider"/><div className="profile-menu-wrap"><button className="top-user profile-menu-trigger" aria-expanded={profileMenuOpen} onClick={() => setProfileMenuOpen(open => !open)}><div className="avatar avatar-small">{user.name?.slice(0,1).toUpperCase()}</div><div><strong>{user.name}</strong><span>{team?.name || (isAdmin ? 'Control room' : 'No team')}</span></div><ChevronDown size={14}/></button>{profileMenuOpen && <div className="profile-menu"><button onClick={logout}><LogOut size={15}/> Log out</button></div>}</div></div></header>
      <div className="page-content">
        {!isAdmin && team?.packsMissing?.length > 0 && problemAuction?.resourcesUnlocked !== false && activeView !== 'build' && <button className="live-banner live-banner-warn" onClick={() => setActiveView('build')}><span className="live-dot"/><strong>PACKS REQUIRED</strong><span>{isLeader ? 'Buy' : 'Your lead must buy'} a pack in: {team.packsMissing.join(', ')} before the build sprint.</span><span className="live-banner-cta">{isLeader ? 'Open store' : 'View'} <ArrowRight size={14}/></span></button>}
        {!isAdmin && workspace?.batch?.phase === 'build_sprint' && activeView !== 'build' && <button className="live-banner" onClick={() => setActiveView('build')}><span className="live-dot"/><strong>BUILD SPRINT LIVE</strong><span>{fmtDuration(new Date(workspace.batch.buildSprintDeadline).getTime() - auctionNow)} left{workspace.project ? ` · ${workspace.project.title}` : ''}</span><span className="live-banner-cta">Open workspace <ArrowRight size={14}/></span></button>}
        {(problemAuction?.sequence?.status === 'active' || problemAuction?.standaloneAuction) && activeView !== 'problem-auction' && <button className="live-banner" onClick={() => setActiveView('problem-auction')}><span className="live-dot"/><strong>LIVE AUCTION RUNNING</strong><span>{(problemAuction.standaloneAuction?.lot || problemAuction.sequence?.currentAuction?.lot)?.title ? `Now bidding: ${(problemAuction.standaloneAuction?.lot || problemAuction.sequence?.currentAuction?.lot).title}` : 'Next challenge opening'}</span><span className="live-banner-cta">Watch now <ArrowRight size={14}/></span></button>}
        {activeView === 'overview' && <>
          <section className="hero-panel"><div className="hero-copy"><div className="eyebrow"><span className="eyebrow-line"/> THE GAME IS ON</div><h1>Bid smart.<br/><em>Build boldly.</em></h1><p>Ideas are up for grabs. Stack your advantage, protect your credits, and build something worth shipping.</p><div className="hero-actions"><button className="btn-primary" onClick={() => setActiveView('projects')}>Explore problem statements <ArrowRight size={16}/></button><button className="btn-ghost" onClick={() => setSelectedLot({guide:true})}>How it works <CircleHelp size={16}/></button></div><div className="hero-footnote"><span><Check size={13}/> 8 curated challenges</span><span><Check size={13}/> Virtual credits only</span></div></div><div className="hero-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="hero-glow"/><div className="hero-token token-one"><Code2 size={19}/></div><div className="hero-token token-two"><Zap size={18}/></div><div className="hero-token token-three"><Blocks size={19}/></div><div className="auction-gavel"><Gavel size={74} strokeWidth={1.15}/></div><div className="hero-sticker"><span>TC</span><strong>100</strong><small>STARTING WALLET</small></div><div className="hero-art-label">MAKE EVERY<br/>CREDIT COUNT<span>↗</span></div></div><div className="hero-index">TSW / 001</div></section>
          <section className="metric-grid"><Metric icon={Wallet} label="YOUR AVAILABLE CREDITS" value={team ? money(team.available) : '—'} foot={team ? `${money(team.spent)} spent so far` : 'Create or join a team'} accent/><Metric icon={Gavel} label="OPEN AUCTION LOTS" value={openLots} foot={`${lots.length - openLots} lots closed`}/><Metric icon={Activity} label="BIDS PLACED" value={totalBids} foot="Across all teams"/><Metric icon={Users} label="TEAMS IN ARENA" value={leaderboard.length} foot={`${liveLeaders} active bidding leads`}/></section>
          {team && <section className="team-banner"><div className="team-emblem"><Users size={20}/></div><div className="team-banner-main"><span className="section-kicker">YOUR SQUAD</span><h3>{team.name}</h3><p>{isLeader ? 'You are the team lead. Your bids decide your team’s strategy.' : 'You are a team member. Only the team lead can place bids.'}</p></div><div className="team-code"><span>TEAM INVITE CODE</span><strong>{team.inviteCode}</strong><button onClick={() => {navigator.clipboard?.writeText(team.inviteCode);flash('Invite code copied.')}}><Copy size={13}/> Copy</button></div><div className="team-members"><span>MEMBERS</span><div className="member-stack">{(team.members || []).slice(0,5).map((m,i)=><div key={m._id || m.email} className={`member-dot member-${i}`} title={m.name}>{m.name?.slice(0,1).toUpperCase()}</div>)}<span>{team.members?.length || 1}/5</span></div></div></section>}
          <section className="section-heading"><div><div className="section-kicker">THE OPPORTUNITY BOARD</div><h2>Problem statements <span className="heading-count">{projects.length}</span></h2><p>Every idea has a different challenge. Find the one worth your credits.</p></div><button className="btn-outline" onClick={() => setActiveView('projects')}>View all ideas <ArrowRight size={15}/></button></section>
          <div className="project-grid">{projects.slice(0,3).map((lot,i)=><ProjectCard key={lot._id} lot={lot} index={i} onOpen={() => setSelectedLot(lot)} onBid={() => {setSelectedLot(lot)}} isLeader={isLeader} isAdmin={isAdmin} team={team}/>)}</div>
          <section className="lower-grid"><div className="panel recent-panel"><div className="panel-heading"><div><span className="section-kicker">LIVE FROM THE FLOOR</span><h3>Recent bids</h3></div><button className="text-button" onClick={() => setActiveView('activity')}>All activity <ArrowRight size={14}/></button></div>{bids.length ? <div className="bid-list">{bids.slice(0,5).map((b,i)=><div className="bid-row" key={b.id}><div className={`bid-symbol bid-symbol-${i%4}`}><Gavel size={15}/></div><div className="bid-row-copy"><strong>{b.team}</strong><span>bid on {b.lot}</span></div><div className="bid-row-amount"><strong>{money(b.amount)}</strong><span>{fmtTime(b.createdAt)}</span></div></div>)}</div> : <EmptyState icon={Gavel} title="No bids just yet" text="The first move is yours. Explore the lots and make a strategy."/>}</div><div className="panel leaderboard-panel"><div className="panel-heading"><div><span className="section-kicker">CREDITS & COMPETITION</span><h3>Wallet leaderboard</h3></div><button className="icon-button" onClick={() => setActiveView('leaderboard')}><ArrowUpRight size={16}/></button></div>{leaderboard.length ? leaderboard.slice(0,5).map((t,i)=><div className={`rank-row ${t.id === team?.id ? 'rank-self' : ''}`} key={t.id}><span className="rank-number">{String(i+1).padStart(2,'0')}</span><div className={`rank-avatar rank-avatar-${i%4}`}>{t.name?.slice(0,1).toUpperCase()}</div><div className="rank-copy"><strong>{t.name}{t.id === team?.id && <span className="you-tag">YOU</span>}</strong><span>{t.project || (t.activeLeads ? 'Leading an auction lot' : `${t.memberCount} members`)}</span></div><strong className="rank-credits">{money(t.creditsLeft)}</strong></div>) : <EmptyState icon={Trophy} title="Leaderboard is waiting" text="Teams appear here once they join the arena."/>}<button className="leaderboard-link" onClick={() => setActiveView('leaderboard')}>Open leaderboard <ArrowRight size={14}/></button></div></section>
        </>}

        {activeView === 'problem-auction' && <LiveAuction data={problemAuction} bids={currentBids} now={auctionNow} team={team} isLeader={isLeader} isAdmin={isAdmin} liveConnected={liveConnected} onBid={placeBid}/>}

        {(activeView === 'projects' || activeView === 'technology') && <>
          <section className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-line"/> AUCTION CATALOGUE</div><h1>{activeView === 'projects' ? <>Choose your <em>challenge.</em></> : <>Stack your <em>advantage.</em></>}</h1><p>{activeView === 'projects' ? 'Eight problem statements. Different difficulty levels. One project per team.' : 'Technology packages, resources, and power-ups to help you build your MVP.'}</p></div><div className="page-title-stamp"><span>YOUR WALLET</span><strong>{team ? money(team.available) : '—'}</strong><small>AVAILABLE TO SPEND</small></div></section>
          <div className="catalog-toolbar"><div className="search-box"><span>⌕</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search ideas, stacks, categories..."/></div><div className="filter-pills">{['all','open','closed'].map(x=><button key={x} className={filter===x?'filter-active':''} onClick={()=>setFilter(x)}>{x==='all'?'All lots':x==='open'?'Open now':'Closed'}</button>)}</div><span className="results-count">{filteredLots.length} LOTS</span></div>
          <div className={activeView === 'projects' ? 'project-grid catalog-projects' : 'resource-grid'}>{filteredLots.map((lot,i)=>lot.type==='project' ? <ProjectCard key={lot._id} lot={lot} index={i} onOpen={() => setSelectedLot(lot)} onBid={() => setSelectedLot(lot)} isLeader={isLeader} isAdmin={isAdmin} team={team}/> : <ResourceCard key={lot._id} lot={lot} onOpen={() => setSelectedLot(lot)} onBid={() => setSelectedLot(lot)} onBuy={() => buyNow(lot)} isLeader={isLeader} isAdmin={isAdmin} team={team}/>)}</div>
          {!filteredLots.length && <EmptyState icon={Blocks} title="No lots match that search" text="Try another keyword or change the status filter."/>}
        </>}

        {activeView === 'leaderboard' && <><section className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-line"/> THE STANDINGS</div><h1>Who’s playing <em>smart?</em></h1><p>Team wallets, current project wins, and the live bidding race.</p></div><div className="page-title-stamp"><span>TEAMS REGISTERED</span><strong>{leaderboard.length.toString().padStart(2,'0')}</strong><small>IN THE ARENA</small></div></section><div className="panel full-table-panel"><div className="table-head"><span>RANK / TEAM</span><span>PROJECT WON</span><span>MEMBERS</span><span>CREDITS LEFT</span></div>{leaderboard.map((t,i)=><div className={`table-row ${t.id===team?.id?'table-row-self':''}`} key={t.id}><div className="table-team"><span className="table-rank">{String(i+1).padStart(2,'0')}</span><div className={`rank-avatar rank-avatar-${i%4}`}>{t.name?.slice(0,1).toUpperCase()}</div><div><strong>{t.name} {t.id===team?.id&&<span className="you-tag">YOUR TEAM</span>}</strong><small>{t.leaderName}</small></div></div><div className="table-project">{t.project || <span className="muted">Not secured yet</span>}</div><div className="table-members"><Users size={14}/>{t.memberCount}/5</div><div className="table-balance"><strong>{money(t.creditsLeft)}</strong><span>{money(t.spent)} spent</span></div></div>)}{!leaderboard.length&&<EmptyState icon={Users} title="No teams registered" text="Create a team to enter the auction."/>}</div></>}

        {activeView === 'activity' && <><section className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-line"/> THE BID TAPE</div><h1>Every move <em>counts.</em></h1><p>A running record of bids placed across the arena.</p></div><button className="btn-outline" onClick={() => loadData(true)}><RefreshCw size={15}/> Refresh feed</button></section><div className="panel full-table-panel activity-table"><div className="table-head"><span>TEAM / BIDDER</span><span>AUCTION LOT</span><span>TIME</span><span>BID AMOUNT</span></div>{bids.map((b,i)=><div className="table-row" key={b.id}><div className="table-team"><div className={`bid-symbol bid-symbol-${i%4}`}><Gavel size={15}/></div><div><strong>{b.team}</strong><small>{b.user}</small></div></div><div className="table-project">{b.lot}</div><div className="table-time">{fmtTime(b.createdAt)}</div><div className="table-balance"><strong>{money(b.amount)}</strong></div></div>)}{!bids.length&&<EmptyState icon={Activity} title="The bid tape is quiet" text="Bids will show up here as teams compete."/>}</div></>}

        {activeView === 'build' && !isAdmin && <BuildWorkspace data={workspace} now={auctionNow} isLeader={isLeader} onBuyPack={buyPack} form={submissionForm} setForm={(updater) => { formDirty.current = true; setSubmissionForm(updater); }} onSave={saveSubmission} submission={mySubmission}/>}
        {activeView === 'admin' && isAdmin && <><section className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-line"/> CONTROL ROOM</div><h1>Run the <em>auction.</em></h1><p>Manage independent batches, problem statements, and auction state.</p></div><div className="page-title-stamp"><span>ADMIN ACCESS</span><strong>ON</strong><small>PRIVILEGED SESSION</small></div></section><div className="panel batch-admin-panel"><div className="panel-heading"><div><span className="section-kicker">BATCH MANAGEMENT</span><h3>Select an auction batch</h3></div><div className="import-controls"><select value={selectedBatchId} onChange={e => setSelectedBatchId(e.target.value)}>{batches.map(batch => <option key={batch._id} value={batch._id}>{batch.code} · {batch.name} · {batch.status}</option>)}</select>{selectedBatch && selectedBatch.status !== 'active' && <button type="button" className="btn-primary" onClick={activateBatch}>Activate batch</button>}</div></div>{selectedBatch && <p className="batch-share-note">Students create teams with batch code <strong>{selectedBatch.code}</strong>; teammates join with their team invite code. The live auction can only start while the batch is <strong>active</strong> (now: {selectedBatch.status}).</p>}<form className="batch-create-form" onSubmit={createBatch}><input name="name" placeholder="Batch name" required maxLength={80}/><input name="code" placeholder="Code e.g. FS36" required maxLength={30}/><input name="startingCredits" type="number" min="0" defaultValue="100" required/><input name="description" placeholder="Description"/><button className="btn-primary">Create batch</button></form></div><div className="panel batch-admin-panel"><div className="panel-heading"><div><span className="section-kicker">PROBLEM STATEMENTS</span><h3>{problemStatements.length} in selected batch</h3></div><span className="muted">Add one below, or import many at once</span></div><form className="problem-create-form" onSubmit={createProblemStatement}>{Object.entries(problemForm).map(([key, value]) => key === 'description' ? <textarea key={key} value={value} onChange={e => setProblemForm(prev => ({ ...prev, [key]: e.target.value }))} placeholder={key} required={['problemStatementId','title','description'].includes(key)}/> : <input key={key} value={value} onChange={e => setProblemForm(prev => ({ ...prev, [key]: e.target.value }))} placeholder={key === 'techItems' ? 'techItems e.g. Auth kit:5:Must|Charts kit:8:Optional' : key === 'minimumBuy' ? 'minimumBuy (blank = Must items total)' : key} type={['openingBid','minimumBuy'].includes(key) ? 'number' : 'text'} required={['problemStatementId','title','openingBid'].includes(key)}/>)}<button className="btn-primary">Add problem statement</button></form></div><CatalogImport file={importFile} setFile={file => { setImportFile(file); setImportPreview(null); }} preview={importPreview} onPreview={previewImport} onConfirm={confirmImport} onCancel={() => setImportPreview(null)} onTemplate={downloadTemplate} disabled={!selectedBatchId}/>        <div className="panel batch-admin-panel"><div className="panel-heading"><div><span className="section-kicker">TIMED AUCTIONS · SHOP</span><h3>{timedAuctions.length} configured</h3></div><span>Auctions are for problem statements only. Tech &amp; resources are sold at fixed prices</span></div>{problemAuction && !problemAuction.resourcesUnlocked && <p className="batch-share-note"><strong>Tech &amp; resources and the pack store are locked.</strong> They open when the problem-statement auction ends, so every team buys knowing its challenge. {problemAuction.resourcesLockedReason || ''} <button type="button" className="btn-small btn-primary" onClick={() => setResourcesUnlocked(true)}>Unlock buying now</button></p>}{problemAuction?.resourcesManualUnlock && <p className="batch-share-note"><strong>Buying is unlocked by you.</strong> Teams can buy Tech &amp; resources and packs now. <button type="button" className="btn-small btn-outline" onClick={() => setResourcesUnlocked(false)}>Lock again</button></p>}{timedAuctions.map(auction => { const locked = auction.lot?.type !== 'project' && problemAuction && !problemAuction.resourcesUnlocked; return <div className="admin-lot-row" key={auction._id}><div className="admin-lot-type">{auction.state.toUpperCase()}</div><div className="admin-lot-copy"><strong>{auction.name}</strong><span>{auction.lot?.title || 'Lot'} {auction.deadline ? `· ends ${fmtTime(auction.deadline)}` : ''}</span></div><button className="btn-small btn-primary" disabled={auction.state !== 'scheduled' || locked} title={locked ? 'Opens after the problem-statement auction' : ''} onClick={() => timedAuctionAction(auction._id, 'start')}>Start</button>{auction.state === 'active' && auction.canPause && <button className="btn-small btn-outline" onClick={() => timedAuctionAction(auction._id, 'pause')}>Pause</button>}{auction.state === 'paused' && <button className="btn-small btn-outline" onClick={() => timedAuctionAction(auction._id, 'resume')}>Resume</button>}</div>; })}{lots.filter(lot => lot.status === 'open' && !timedAuctions.some(auction => auction.lot?._id === lot._id && ['scheduled', 'active', 'paused', 'finalizing'].includes(auction.state)) && lot.type === 'project' && !problemAuction?.sequence).map(lot => { const locked = false; return <div className="admin-lot-row" key={lot._id}><div className="admin-lot-type">{lot.type === 'project' ? 'IDEA' : lot.type.toUpperCase()}</div><div className="admin-lot-copy"><strong>{lot.title}</strong><span>{lot.category || lot.type} · opens at {money(lot.openingBid)}</span></div><button className="btn-small btn-primary" disabled={locked} title={locked ? 'Opens after the problem-statement auction' : ''} onClick={() => configureTimedAuction(lot)}>Schedule 5 min auction</button></div>; })}</div>        <AdminPackPanel data={packAdmin} onAction={packAdminAction}/><AdminSprintPanel data={sprintAdmin} now={auctionNow} onAction={sprintAction} onBuyMissing={() => packAdminAction('buy-missing', 'Buy the cheapest available pack in every missing required category, for every team?')}/><div className="panel batch-admin-panel"><div className="panel-heading"><div><span className="section-kicker">PROBLEM STATEMENT AUCTION</span><h3>{problemAuction?.sequence?.status?.toUpperCase() || 'NOT CONFIGURED'}</h3></div><div className="import-controls">{problemAuction?.sequence?.status === 'active' && <><button className="btn-outline" onClick={() => problemAuctionAction('pause')}>Pause sequence</button><button className="btn-danger" onClick={() => problemAuctionAction('cancel', 'Cancel the remaining problem statement auctions? Completed results will be preserved.')}>Cancel remaining</button></>}{problemAuction?.sequence?.status === 'paused' && <button className="btn-primary" onClick={() => problemAuctionAction('resume')}>Resume sequence</button>}</div></div>        <div className="admin-lots">{problemOrder.map((id, index) => { const statement = problemStatements.find(item => item._id === id); return <div className="admin-lot-row" key={id}><strong>{index + 1}</strong><div className="admin-lot-copy"><strong>{statement?.title || 'Problem statement'}</strong><span>{statement?.problemStatementId || ''}</span></div><button type="button" className="btn-small btn-outline" disabled={index === 0} onClick={() => setProblemOrder(order => { const next = [...order]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return next; })}>Up</button><button type="button" className="btn-small btn-outline" disabled={index === problemOrder.length - 1} onClick={() => setProblemOrder(order => { const next = [...order]; [next[index], next[index + 1]] = [next[index + 1], next[index]]; return next; })}>Down</button></div>; })}</div><form className="batch-create-form" onSubmit={configureProblemAuction}><input name="durationSeconds" type="number" min="5" defaultValue="120" placeholder="Duration seconds" required/><input name="transitionDelaySeconds" type="number" min="0" defaultValue="5" placeholder="Transition delay" required/><input name="startingBid" type="number" min="0" defaultValue="10" placeholder="Starting bid" required/><input name="minimumIncrement" type="number" min="1" defaultValue="5" placeholder="Bid increment" required/><label><input name="repeatUnsold" type="checkbox"/> Retry unsold once</label><button className="btn-outline" disabled={!selectedBatchId || !problemStatements.length || ['active','paused','completed'].includes(problemAuction?.sequence?.status)}>Configure order</button>{problemAuction?.sequence?.status === 'draft' && <button type="button" className="btn-primary" onClick={() => problemAuctionAction('start')}>START AUCTION</button>}</form><p>{problemAuction?.sequence ? `${problemAuction.sequence.completedResults?.length || 0} completed · ${problemAuction.eligibleTeams || 0} eligible teams` : 'Add and validate problem statements, then configure the sequential auction.'}</p></div><div className="metric-grid admin-metrics"><Metric icon={Users} label="TEAMS" value={adminSummary?.teams ?? leaderboard.length} foot="Registered teams"/><Metric icon={Users} label="PARTICIPANTS" value={adminSummary?.users ?? '—'} foot="Non-admin accounts"/><Metric icon={Radio} label="OPEN LOTS" value={adminSummary?.openLots ?? openLots} foot="Still accepting bids"/><Metric icon={Gavel} label="RECORDED BIDS" value={adminSummary?.bids ?? totalBids} foot="All-time bid count"/></div><SwapProjects teams={leaderboard.filter(t => t.project)} onSwap={swapProjects}/><div className="panel admin-lots"><div className="panel-heading"><div><span className="section-kicker">LOT MANAGEMENT</span><h3>Control each auction</h3></div><button className="btn-danger" disabled={!selectedBatchId} onClick={() => adminAction(`/api/admin/batches/${selectedBatchId}/auction/reset`,`Reset the auction for batch ${selectedBatch?.code || ''}? This clears every bid and result, reopens all lots, restores team credits, resets the problem auction to "ready to start", and clears the build sprint and draft submissions. Teams, members and problem statements are kept.`)}>Reset auction</button></div>{lots.map(lot=><div className="admin-lot-row" key={lot._id}><div className="admin-lot-type">{lot.type==='project'?'IDEA':lot.type.toUpperCase()}</div><div className="admin-lot-copy"><strong>{lot.title}</strong><span>{lot.type !== 'project' ? `${money(lot.openingBid)} · ${lot.sold || 0} bought${lot.stock !== null && lot.stock !== undefined ? ` / ${lot.stock} stock` : ''}${lot.buyers?.length ? ` · ${lot.buyers.map(id => leaderboard.find(t => String(t.id) === id)?.name || 'team').join(', ')}` : ''}${lot.status !== 'open' ? ' · sales stopped' : ''}` : lot.winningTeam ? `Won by ${lot.winningTeam.name}` : lot.status==='open' ? 'Not sold yet' : 'Unsold'}</span>{lot.type==='project' && !lot.winningTeam && <AssignToTeam lot={lot} teams={leaderboard.filter(t => !t.project)} onAssign={assignLot}/>}</div><div className="admin-lot-bid"><span>{lot.currentLeaderTeam?.name || 'No bids'}</span><strong>{money(lot.currentBid || lot.openingBid)}</strong></div>{lot.type !== 'project' ? (lot.status==='open'?<button className="btn-small btn-outline" onClick={() => adminAction(`/api/admin/lots/${lot._id}/close`,`Stop selling “${lot.title}”? Teams that bought it keep it.`)}>Stop selling</button>:<button className="btn-small btn-outline" onClick={() => adminAction(`/api/admin/lots/${lot._id}/reopen`,`Sell “${lot.title}” again?`)}>Resume selling</button>) : lot.status==='open'?<button className="btn-small btn-primary" onClick={() => adminAction(`/api/admin/lots/${lot._id}/close`,`Close “${lot.title}” at ${money(lot.currentBid)}?`)}>Close lot</button>:<button className="btn-small btn-outline" onClick={() => adminAction(`/api/admin/lots/${lot._id}/reopen`,`Reopen “${lot.title}”?`)}>Reopen</button>}</div>)}</div></>}
        <footer className="page-footer"><div className="footer-brand"><span className="brand-mark mini-mark"><Gavel size={13}/></span> TECHSTACK WARS <span>© 2026</span></div><div className="footer-right"><span><span className="live-dot"/> {liveConnected ? 'INSTANT LIVE UPDATES' : 'RECONNECTING — REFRESHING EVERY 4S'}</span><span>BUILT FOR THE BUILDATHON <Zap size={12}/></span></div></footer>
      </div>
    </main>
    {notice && <div className={`toast toast-${notice.kind}`}><span>{notice.kind==='error'?<X size={16}/>:<Check size={16}/>}</span>{notice.message}<button onClick={()=>setNotice(null)}><X size={14}/></button></div>}
    {selectedLot && <LotModal lot={selectedLot} onClose={() => setSelectedLot(null)} token={token} user={user} team={team} isLeader={isLeader} isAdmin={isAdmin} bidAmount={bidAmount} setBidAmount={setBidAmount} onBid={placeBid} onBuy={buyNow} onAdminAction={adminAction} flash={flash}/>}
  </div>;
}

const fmtClock = (ms) => { const total = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`; };
const roundUpTo5 = (n) => Math.ceil(Number(n || 0) / 5) * 5;

// The live problem-statement auction. Every signed-in student (leader or member) sees the
// same stage: current challenge, server-synced countdown, highest bid, and the bid tape.
// Only eligible team leads get the bid controls.
function LiveAuction({ data, bids, now, team, isLeader, isAdmin, liveConnected, onBid }) {
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  // A single item auctioned outside the sequence (Timed auctions panel) shows on this same stage.
  const standalone = data?.standaloneAuction || null;
  const sequenceLive = ['active', 'paused'].includes(data?.sequence?.currentAuction?.state);
  const isStandalone = Boolean(standalone) && !sequenceLive;
  const sequence = data?.sequence || (standalone ? { status: 'active', lotOrder: [], completedResults: [], currentIndex: -1 } : null);
  const auction = isStandalone ? standalone : sequence?.currentAuction;
  const lot = auction?.lot;
  useEffect(() => { setAmount(''); }, [lot?._id]);

  if (!sequence) return <><section className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-line"/> SEQUENTIAL ARENA</div><h1>One challenge.<br/><em>One winner.</em></h1><p>The live auction appears here the moment your instructor starts it. Keep this page open.</p></div></section><div className="panel empty-state"><Gavel size={22}/><h3>Waiting for the auction to be set up</h3><p>{isAdmin ? 'Configure the problem statement order in Admin controls, then press START AUCTION.' : 'Nothing to do yet. This page updates by itself.'}</p></div></>;

  const myTeamId = String(team?.id || '');
  const increment = auction?.minimumIncrement || sequence.minimumIncrement || 5;
  const startingBid = auction?.startingBid ?? sequence.startingBid ?? 0;
  const currentBid = lot?.currentBid || 0;
  const nextMin = roundUpTo5(currentBid ? currentBid + increment : startingBid);
  const leaderId = String(lot?.currentLeaderTeam?._id || lot?.currentLeaderTeam || '');
  const leaderName = lot?.currentLeaderTeam?.name;
  const youLead = Boolean(leaderId) && leaderId === myTeamId;
  const youBid = bids.some(b => String(b.teamId) === myTeamId);
  const eligible = isStandalone ? (!auction?.eligibleTeams?.length || auction.eligibleTeams.some(id => String(id) === myTeamId)) : Boolean(auction?.eligibleTeams?.some(id => String(id) === myTeamId));
  const paused = auction?.state === 'paused' || (!isStandalone && sequence.status === 'paused');
  const deadline = auction?.deadline ? new Date(auction.deadline).getTime() : null;
  const remainingMs = paused ? (auction?.remainingMilliseconds ?? 0) : deadline ? Math.max(0, deadline - now) : 0;
  const totalMs = (auction?.durationSeconds || sequence.durationSeconds || 1) * 1000;
  const urgent = !paused && remainingMs > 0 && remainingMs <= 10000;
  const closing = auction && !paused && remainingMs === 0;
  const index = sequence.currentIndex ?? -1;
  const upcoming = (sequence.lotOrder || []).slice(index + 1);
  const nextStartsIn = sequence.nextStartAt ? Math.max(0, new Date(sequence.nextStartAt).getTime() - now) : 0;

  async function submit(value) {
    if (busy) return;
    setBusy(true);
    try { await onBid(lot, roundUpTo5(value)); setAmount(''); } finally { setBusy(false); }
  }

  let status = null;
  if (auction && lot) {
    if (isAdmin) status = { kind: 'info', text: 'You are viewing as the administrator. Students see this same screen.' };
    else if (!eligible) status = { kind: 'info', text: team?.id ? 'Your team already holds a problem statement, so you are watching this round.' : 'Join a team to take part.' };
    else if (youLead) status = { kind: 'lead', text: `Your team is leading at ${money(currentBid)}.` };
    else if (youBid) status = { kind: 'outbid', text: `You have been outbid by ${leaderName || 'another team'}. The next valid bid is ${money(nextMin)}.` };
    else if (!isLeader) status = { kind: 'info', text: 'Only your team lead can bid. Watch live and tell them your strategy.' };
  }

  return <>
    <section className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-line"/> LIVE AUCTION</div><h1>One challenge.<br/><em>One winner.</em></h1><p>The server controls the order, the clock and who wins. Everyone sees the same screen at the same time.</p></div><div className="page-title-stamp"><span>{liveConnected ? 'LIVE CONNECTION' : 'RECONNECTING…'}</span><strong>{sequence.status.toUpperCase()}</strong><small>{data.eligibleTeams ?? '—'} TEAMS STILL BIDDING</small></div></section>
    {auction && lot ? <div className={`panel live-stage ${urgent ? 'live-stage-urgent' : ''}`}>
      <div className="live-stage-head">
        <div><span className="section-kicker">{isStandalone ? `LIVE AUCTION · ${lot?.type === 'project' ? 'PROBLEM STATEMENT' : (lot?.type || 'ITEM').toUpperCase()}` : `PROBLEM STATEMENT ${index + 1} OF ${sequence.lotOrder?.length || 0}`}</span><h2 className="live-title">{lot.title}</h2><div className="modal-tags">{lot.category && <span>{lot.category}</span>}{lot.difficulty && <span>{lot.difficulty}</span>}{lot.minimumBuy ? <span>Keep {money(lot.minimumBuy)} for your stack</span> : null}</div></div>
        <div className={`live-timer ${urgent ? 'live-timer-urgent' : ''}`}><span>{paused ? 'PAUSED' : closing ? 'CLOSING…' : 'TIME LEFT'}</span><strong>{fmtClock(remainingMs)}</strong></div>
      </div>
      <div className="live-progress"><span style={{ width: `${Math.min(100, (remainingMs / totalMs) * 100)}%` }}/></div>
      <p className="live-description">{lot.description}</p>
      <div className="live-bid-board">
        <div className="live-high"><span>{currentBid ? 'HIGHEST BID' : 'OPENING BID'}</span><strong>{money(currentBid || startingBid)}</strong><small>{leaderName ? <><Crown size={12}/> {leaderName}</> : 'No bids yet'}</small></div>
        {isLeader && eligible && !paused && !closing && <div className="live-bid-controls">
          <div className="quick-bids">{[nextMin, nextMin + roundUpTo5(increment), nextMin + 2 * roundUpTo5(increment)].map(value => <button key={value} className="btn-outline" disabled={busy} onClick={() => submit(value)}>Bid {money(value)}</button>)}</div>
          <div className="import-controls"><input type="number" step="5" min={nextMin} value={amount} placeholder={`Custom bid, min ${nextMin}`} onChange={e => setAmount(e.target.value)}/><button className="btn-primary" disabled={busy || !amount} onClick={() => submit(amount)}>{busy ? 'Placing…' : 'Place bid'}</button></div>
        </div>}
      </div>
      {status && <div className={`live-status live-status-${status.kind}`}>{status.kind === 'lead' ? <Crown size={16}/> : status.kind === 'outbid' ? <Flame size={16}/> : <Radio size={16}/>}<span>{status.text}</span></div>}
      <div className="live-tape"><span className="section-kicker">BIDS ON THIS CHALLENGE</span>{bids.length ? bids.map((b, i) => <div className={`live-tape-row ${String(b.teamId) === myTeamId ? 'live-tape-self' : ''} ${i === 0 ? 'live-tape-top' : ''}`} key={b.id}><strong>{b.team}</strong><span>{fmtTime(b.createdAt)}</span><strong>{money(b.amount)}</strong></div>) : <p className="muted">No bids yet. The first team lead to bid takes the lead.</p>}</div>
    </div> : <div className="panel empty-state"><Gavel size={22}/><h3>{sequence.status === 'completed' ? 'Problem auction complete' : sequence.status === 'paused' ? 'Auction paused by the instructor' : sequence.status === 'cancelled' ? 'Auction cancelled' : sequence.status === 'draft' ? 'Auction not started yet' : nextStartsIn > 0 ? `Next problem statement in ${Math.ceil(nextStartsIn / 1000)}s` : 'Opening the next problem statement…'}</h3><p>Results so far are listed below.</p></div>}
    <div className="panel batch-admin-panel"><div className="panel-heading"><div><span className="section-kicker">AUCTION PROGRESS</span><h3>Results and upcoming challenges</h3></div></div>
      {sequence.completedResults?.map(result => <div className={`admin-lot-row ${String(result.winningTeam?._id || '') === myTeamId ? 'live-tape-self' : ''}`} key={`${result.auction}-${result.sequenceNumber}`}><div className="admin-lot-type">{result.status.toUpperCase()}</div><div className="admin-lot-copy"><strong>{result.lot?.title || `Auction ${result.sequenceNumber}`}</strong><span>{result.winningTeam?.name || 'No eligible winner'}</span></div><strong>{result.winningBid ? money(result.winningBid) : '—'}</strong></div>)}
      {upcoming.map((item, i) => <div className="admin-lot-row" key={`${item._id}-${i}`}><div className="admin-lot-type">NEXT</div><div className="admin-lot-copy"><strong>{item.title}</strong><span>{item.problemStatementId || 'Problem statement'}</span></div></div>)}
      {!sequence.completedResults?.length && !upcoming.length && <p className="muted">Nothing here yet.</p>}
    </div>
  </>;
}

const fmtDuration = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); const s = t % 60; return `${h ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`; };
const PRE_SPRINT = ['registration', 'registration_closed', 'problem_auction', 'resource_auction'];
const PHASE_LABEL = { registration: 'Registration', registration_closed: 'Registration closed', problem_auction: 'Problem auction', resource_auction: 'Resource auction', build_sprint: 'Build sprint', submission_closed: 'Final submissions', judging: 'Judging', results_published: 'Results published', completed: 'Completed' };

// Student workspace: the challenge the team won, what to build (MVP checklist), what they bought,
// the server-synced sprint clock, and the submission. Members see everything; only the lead edits.
function BuildWorkspace({ data, now, isLeader, form, setForm, onSave, submission, onBuyPack }) {
  const [packsConfirmed, setPacksConfirmed] = useState(false);
  const [checked, setChecked] = useState({});
  const project = data?.project;
  const storageKey = project && data?.team ? `tsw_mvp_${data.team.id}_${project.id}` : null;
  useEffect(() => { if (storageKey) { try { setChecked(JSON.parse(localStorage.getItem(storageKey) || '{}')); } catch { setChecked({}); } } }, [storageKey]);
  if (!data) return <div className="panel empty-state"><Code2 size={22}/><h3>Loading your workspace…</h3></div>;

  const batch = data.batch || {};
  const phase = batch.phase;
  const pre = !phase || PRE_SPRINT.includes(phase);
  const running = phase === 'build_sprint';
  const start = batch.buildSprintStartsAt ? new Date(batch.buildSprintStartsAt).getTime() : null;
  const sprintEnd = batch.buildSprintDeadline ? new Date(batch.buildSprintDeadline).getTime() : null;
  const submitEnd = batch.submissionDeadline ? new Date(batch.submissionDeadline).getTime() : null;
  const sprintLeft = running && sprintEnd ? Math.max(0, sprintEnd - now) : 0;
  const graceLeft = phase === 'submission_closed' && submitEnd ? Math.max(0, submitEnd - now) : 0;
  const saved = data.submission || submission;
  const locked = Boolean(submission?.finalSubmittedAt || data.submission?.finalSubmittedAt);
  const canDraft = isLeader && running && sprintLeft > 0 && !locked;
  const canFinalize = isLeader && !locked && Boolean(project) && ((running && sprintLeft > 0) || graceLeft > 0);
  const mvp = project?.mvp || [];
  const done = mvp.filter((_, i) => checked[i]).length;
  const urgent = running && sprintLeft > 0 && sprintLeft <= 10 * 60000;
  const toggle = (i) => setChecked(prev => { const next = { ...prev, [i]: !prev[i] }; if (storageKey) localStorage.setItem(storageKey, JSON.stringify(next)); return next; });

  const clock = running ? { label: 'SPRINT TIME LEFT', value: fmtDuration(sprintLeft) }
    : graceLeft > 0 ? { label: 'LOCK YOUR SUBMISSION IN', value: fmtDuration(graceLeft) }
    : pre ? { label: 'SPRINT STATUS', value: 'SOON' } : { label: 'SPRINT STATUS', value: 'CLOSED' };

  return <>
    <section className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-line"/> {running ? 'BUILD SPRINT · LIVE' : PHASE_LABEL[phase]?.toUpperCase() || 'BUILD SPRINT'}</div><h1>{project ? <>Build <em>{project.title}.</em></> : <>Your <em>workspace.</em></>}</h1><p>{pre ? 'The build sprint starts when your instructor opens it. Everything you won is collected here.' : running ? 'Ship the MVP below. Save drafts as you go. Your team lead locks the final submission before the deadline.' : graceLeft > 0 ? 'Building time is over. Your team lead has a short grace period to lock the final links.' : 'The build sprint is over. Submissions are locked for judging.'}</p></div><div className={`live-timer ${urgent ? 'live-timer-urgent' : ''}`}><span>{clock.label}</span><strong>{clock.value}</strong>{sprintEnd && <small className="muted">Ends {fmtTime(sprintEnd)}{submitEnd && submitEnd !== sprintEnd ? ` · submit by ${fmtTime(submitEnd)}` : ''}</small>}</div></section>
    {running && start && sprintEnd && <div className="live-progress"><span style={{ width: `${Math.min(100, Math.max(0, ((now - start) / (sprintEnd - start)) * 100))}%` }}/></div>}

    {!project ? <div className="panel empty-state"><Blocks size={22}/><h3>No problem statement yet</h3><p>{pre ? 'Win a problem statement in the live auction and it will appear here.' : 'Your team did not get a problem statement. Talk to your instructor about which challenge to build.'}</p></div> : <>
      <section className="metric-grid">
        <Metric icon={Trophy} label="YOUR CHALLENGE" value={project.problemStatementId || project.title} foot={`Won for ${money(project.winningBid)}`} accent/>
        <Metric icon={Check} label="MVP PROGRESS" value={`${done} / ${mvp.length}`} foot="Tick items as your team finishes them"/>
        <Metric icon={Blocks} label="PACKS OWNED" value={data.store?.owned?.length || 0} foot={data.store?.missing?.length ? `Still required: ${data.store.missing.join(', ')}` : 'All required categories covered'}/>
        <Metric icon={Github} label="SUBMISSION" value={(saved?.status || 'not started').toUpperCase()} foot={locked ? `Locked ${fmtTime(saved.finalSubmittedAt)}` : saved?.updatedAt ? `Draft saved ${fmtTime(saved.updatedAt)}` : 'Nothing saved yet'}/>
      </section>
      {data.store && <PackStore store={data.store} isLeader={isLeader} onBuy={onBuyPack}/>}

      <div className="build-grid">
        <div className="panel build-panel"><span className="section-kicker">THE PROBLEM</span><h3>{project.title}</h3><div className="modal-tags">{project.category && <span>{project.category}</span>}{project.difficulty && <span>{project.difficulty}</span>}</div><p className="live-description">{project.description}</p>{project.users?.length > 0 && <><h4 className="build-h4">WHO IT'S FOR</h4><div className="modal-tags">{project.users.map(u => <span key={u}>{u}</span>)}</div></>}{project.sourceUrl && <p><a className="text-button" href={project.sourceUrl} target="_blank" rel="noreferrer">Source brief <ArrowUpRight size={13}/></a></p>}</div>
        <div className="panel build-panel"><span className="section-kicker">THE MVP CHECKLIST</span><h3>What you must ship</h3><div className="live-progress"><span style={{ width: `${mvp.length ? (done / mvp.length) * 100 : 0}%` }}/></div>{mvp.length ? <ul className="build-checklist">{mvp.map((item, i) => <li key={item} className={checked[i] ? 'build-done' : ''}><label><input type="checkbox" checked={Boolean(checked[i])} onChange={() => toggle(i)}/><span>{item}</span></label></li>)}</ul> : <p className="muted">No checklist was provided for this challenge. Agree on your core user flow as a team.</p>}<small className="muted">Ticks are saved on this device to help you track progress.</small></div>
      </div>
      <div className="build-grid">
        {project.flow && <div className="panel build-panel"><span className="section-kicker">SUGGESTED TECHNICAL FLOW</span><div className="flow-box">{project.flow}</div></div>}
        {project.hardPart && <div className="panel build-panel"><span className="section-kicker">WHAT JUDGES WILL PROBE</span><div className="hard-part"><Sparkles size={16}/><p>{project.hardPart}</p></div></div>}
        {project.demoScript && <div className="panel build-panel"><span className="section-kicker">YOUR DEMO SHOULD SHOW</span><p className="demo-script">{project.demoScript}</p></div>}
        <div className="panel build-panel"><span className="section-kicker">YOUR TOOLKIT</span><h3>Auction extras you won</h3>{data.resources?.length ? <div className="tech-items-list">{data.resources.map(r => <div key={r.id}><div><strong>{r.name}</strong><span>{r.description || r.category}</span>{r.contents?.length > 0 && <ul className="pack-contents">{r.contents.map(c => <li key={c}>{c}</li>)}</ul>}{r.activationInstructions && <p className="pack-access-text">{r.activationInstructions}</p>}{r.documentationUrl && <a className="text-button" href={r.documentationUrl} target="_blank" rel="noreferrer">Open <ArrowUpRight size={12}/></a>}</div><strong>{money(r.price)}</strong></div>)}</div> : <p className="muted">No auction extras won. Your store packs are listed above.</p>}{project.techItems?.length > 0 && <><h4 className="build-h4">RECOMMENDED STACK</h4><div className="modal-tags">{project.techItems.map(t => <span key={t.name}>{t.name}{t.need === 'Must' ? ' · must' : ''}</span>)}</div></>}</div>
      </div>

      <div className="panel batch-admin-panel"><div className="panel-heading"><div><span className="section-kicker">SUBMISSION</span><h3>{locked ? 'Final submission locked' : isLeader ? 'Your project links' : 'Latest saved by your team lead'}</h3></div><div className="modal-tags"><span>{data.team?.name}</span><span>{data.team?.members?.length || 0} members</span></div></div>
        {isLeader && !locked ? <div className="problem-create-form">
          {[['projectName', 'Project name *'], ['githubUrl', 'GitHub repository URL *'], ['deployedUrl', 'Deployed project URL'], ['demoVideoUrl', 'Demo video URL'], ['documentationUrl', 'Documentation / README URL']].map(([key, label]) => <input key={key} value={form[key] || ''} onChange={e => setForm(prev => ({ ...prev, [key]: e.target.value }))} placeholder={label} disabled={!canFinalize}/>)}
          <textarea value={form.projectDescription || ''} onChange={e => setForm(prev => ({ ...prev, projectDescription: e.target.value }))} placeholder="What did you build? Describe the core flow. *" disabled={!canFinalize}/>
          <div className="import-controls"><input className="grow-input" value={Array.isArray(form.techStack) ? form.techStack.join(', ') : form.techStack || ''} onChange={e => setForm(prev => ({ ...prev, techStack: e.target.value.split(',').map(x => x.trim()).filter(Boolean) }))} placeholder="Tech stack, comma separated" disabled={!canFinalize}/>{data.store?.owned?.length > 0 && <button type="button" className="btn-small btn-outline" disabled={!canFinalize} onClick={() => setForm(prev => ({ ...prev, techStack: [...new Set([...(Array.isArray(prev.techStack) ? prev.techStack : []), ...data.store.owned.map(p => p.name.replace(/ Pack$/, ''))])] }))}>Fill from my packs</button>}</div>
          <textarea value={form.knownLimitations || ''} onChange={e => setForm(prev => ({ ...prev, knownLimitations: e.target.value }))} placeholder="Known limitations (optional)" disabled={!canFinalize}/>
          <textarea value={form.aiUsageDisclosure || ''} onChange={e => setForm(prev => ({ ...prev, aiUsageDisclosure: e.target.value }))} placeholder="How did you use AI tools? (optional)" disabled={!canFinalize}/>
          {data.store?.owned?.length > 0 && <label className="pack-confirm"><input type="checkbox" checked={packsConfirmed} onChange={e => setPacksConfirmed(e.target.checked)} disabled={!canFinalize}/><span>We built this project with the packs our team bought: <strong>{data.store.owned.map(p => p.name).join(', ')}</strong>. Judges will see this list.</span></label>}
          <div className="import-controls"><button className="btn-outline" type="button" disabled={!canDraft} onClick={() => onSave(false)}>Save draft</button><button className="btn-primary" type="button" disabled={!canFinalize || (data.store?.owned?.length > 0 && !packsConfirmed)} title={data.store?.owned?.length > 0 && !packsConfirmed ? 'Tick the confirmation first' : ''} onClick={() => window.confirm('Lock the final submission? You cannot edit it afterwards.') && onSave(true, { packsConfirmed })}>Lock final submission</button>{pre && <span className="muted">Opens when the sprint starts.</span>}{!pre && !canFinalize && <span className="muted">The submission window has closed.</span>}</div>
        </div> : saved ? <div className="submission-readonly">{[['Project', saved.projectName], ['GitHub', saved.githubUrl], ['Live app', saved.deployedUrl], ['Demo video', saved.demoVideoUrl], ['Docs', saved.documentationUrl]].filter(([, v]) => v).map(([k, v]) => <div key={k}><span>{k}</span>{/^https?:/.test(v) ? <a href={v} target="_blank" rel="noreferrer">{v}</a> : <strong>{v}</strong>}</div>)}{saved.packsUsed?.length > 0 && <div><span>Built with</span><strong>{saved.packsUsed.map(p => p.name).join(', ')}</strong></div>}{saved.projectDescription && <p className="live-description">{saved.projectDescription}</p>}</div> : <p className="muted">{isLeader ? 'Submission is locked.' : 'Your team lead has not saved anything yet. Send them your repo and deploy links.'}</p>}
      </div>
    </>}
  </>;
}

// The pack store: one section per category. Required categories (from the problem statement the
// team won) must each get at least one pack. Contents are visible to all; access details only to buyers.
function PackStore({ store, isLeader, onBuy }) {
  const [busy, setBusy] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const buy = async (pack, category) => { if (busy) return; setBusy(pack.id); try { await onBuy(pack, category); } finally { setBusy(null); } };
  if (!store.project) return null;
  const categories = showAll ? store.categories : store.categories.filter(c => c.required || c.packs.some(p => p.purchased));
  const hidden = store.categories.length - categories.length;
  return <div className={`panel batch-admin-panel pack-store ${store.missing.length ? 'tech-pack-due' : ''}`}>
    <div className="panel-heading"><div><span className="section-kicker">PACK STORE · {store.missing.length ? `${store.missing.length} REQUIRED LEFT` : 'REQUIREMENTS MET'}</span><h3>{store.missing.length ? `Buy one pack in: ${store.missing.join(', ')}` : 'Your build stack is complete'}</h3></div>
      <div className="modal-tags"><span>Spent on packs: {money(store.spentOnPacks)}</span>{store.missing.length > 0 && <span>Cheapest to finish: {money(store.cheapestToFinish)}</span>}</div>
    </div>
    {!store.open && store.lockedReason && <p className="batch-share-note"><strong>Store locked.</strong> {store.lockedReason}</p>}
    <p className="batch-share-note">{store.project.title} needs <strong>{store.required.join(', ')}</strong>. Pick one pack in each required category; you will build with what you buy. {isLeader ? 'Only you (the team lead) can buy.' : 'Your team lead buys; agree on the choice together.'} After buying, the pack's starter repo and setup instructions unlock below.</p>
    {categories.map(category => <div key={category.name} className="pack-category">
      <div className="pack-category-head"><h4>{category.name}</h4>{category.required ? <span className={`pack-badge ${category.satisfied ? 'pack-badge-ok' : 'pack-badge-req'}`}>{category.satisfied ? '✓ Required · covered' : 'Required'}</span> : <span className="pack-badge">Optional</span>}</div>
      <div className="pack-grid">{category.packs.map(pack => <div key={pack.id} className={`pack-card ${pack.purchased ? 'pack-owned' : ''}`}>
        <div className="pack-card-top"><strong>{pack.name}</strong><span className="pack-price">{money(pack.price)}</span></div>
        {pack.description && <p className="muted">{pack.description}</p>}
        <span className="build-h4">WHAT YOU GET</span>
        <ul className="pack-contents">{pack.contents.map(item => <li key={item}>{item}</li>)}</ul>
        {pack.purchased ? <div className="pack-access"><span className="build-h4">YOUR ACCESS</span>{pack.access?.instructions && <p className="pack-access-text">{pack.access.instructions}</p>}{pack.access?.url && <a className="btn-small btn-primary" href={pack.access.url} target="_blank" rel="noreferrer">Open starter <ArrowUpRight size={12}/></a>}{pack.docsUrl && <a className="text-button" href={pack.docsUrl} target="_blank" rel="noreferrer">Docs <ArrowUpRight size={12}/></a>}</div>
          : <div className="pack-card-foot">{pack.stockLeft !== null && <span className="muted">{pack.stockLeft ? `${pack.stockLeft} left` : 'Sold out'}</span>}{isLeader ? <button className="btn-small btn-primary" disabled={!store.open || busy || pack.stockLeft === 0} onClick={() => buy(pack, category.name)}>{busy === pack.id ? 'Buying…' : `Buy · ${money(pack.price)}`}</button> : null}</div>}
      </div>)}{!category.packs.length && <p className="muted">No packs in this category yet. Ask your instructor.</p>}</div>
    </div>)}
    {hidden > 0 && <button type="button" className="text-button" onClick={() => setShowAll(true)}>Show {hidden} more categories (extra packs you can add)</button>}
    {showAll && <button type="button" className="text-button" onClick={() => setShowAll(false)}>Show only required categories</button>}
  </div>;
}

// Admin: the store for the selected batch — what's in it, what sold, who still owes packs.
function AdminPackPanel({ data, onAction }) {
  if (!data) return null;
  return <div className="panel batch-admin-panel">
    <div className="panel-heading"><div><span className="section-kicker">PACK STORE · {data.totalPacks} PACKS</span><h3>Tech stack, database, storage and more</h3></div>
      <div className="import-controls"><button className="btn-outline" onClick={() => onAction('load-defaults', 'Add any missing default packs (MERN, Next.js, MongoDB, Supabase, S3, ImageKit, …) and upgrade untouched placeholder packs with real access links? Packs you edited are not changed.')}>Load default packs</button>{data.missing.length > 0 && <button className="btn-primary" onClick={() => onAction('buy-missing', 'Buy the cheapest available pack in every missing required category, for every team? Each team is charged.')}>Buy missing packs for teams</button>}</div>
    </div>
    {!data.totalPacks && <p className="batch-share-note">The store is empty. Press <strong>Load default packs</strong> or import a Packs sheet. Problem statements need a pack in each of their required categories.</p>}
    {data.missing.length > 0 && <p className="batch-share-note"><strong>{data.missing.length}</strong> team(s) still missing required packs: {data.missing.map(t => `${t.name} (${t.missing.join(', ')})`).join('; ')}. The build sprint cannot start until this is resolved.</p>}
    {data.categories.map(category => <div key={category.name} className="pack-category"><div className="pack-category-head"><h4>{category.name}</h4></div>
      <div className="admin-lots">{category.packs.map(pack => <div className="admin-lot-row" key={pack.id}><div className="admin-lot-type">{pack.active ? money(pack.price) : 'HIDDEN'}</div><div className="admin-lot-copy"><strong>{pack.name}</strong><span>{pack.sold} sold{pack.stock !== null ? ` / ${pack.stock} stock` : ''}{pack.buyers.length ? ` · ${pack.buyers.join(', ')}` : ''}{pack.hasAccessInfo ? '' : ' · ⚠ add the access link/instructions'}{pack.organiserProvided ? ' · 🔑 you send buyers a key/bucket privately' : ''}</span></div></div>)}</div>
    </div>)}
  </div>;
}

// Admin: import problem statements + tech & resources from one Excel workbook or CSV files.
function CatalogImport({ file, setFile, preview, onPreview, onConfirm, onCancel, onTemplate, disabled }) {
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const run = async (fn) => { if (busy) return; setBusy(true); try { await fn(); } finally { setBusy(false); } };
  const bad = (preview?.rows || []).filter(row => !row.valid);
  const shown = showAll ? preview?.rows || [] : bad.length ? bad : (preview?.rows || []).slice(0, 8);
  const label = { problems: 'Problem statements', packs: 'Packs (store)', tech: 'Auction extras' };
  return <div className="catalog-import">
    <div className="panel-heading"><div><span className="section-kicker">IMPORT FROM EXCEL OR CSV</span><h3>Problem statements, tech & resources</h3></div>
      <div className="import-controls"><button type="button" className="btn-small btn-outline" disabled={disabled} onClick={() => onTemplate('xlsx')}>Excel template (all)</button><button type="button" className="btn-small btn-outline" disabled={disabled} onClick={() => onTemplate('csv', 'problems')}>CSV: problem statements</button><button type="button" className="btn-small btn-outline" disabled={disabled} onClick={() => onTemplate('csv', 'packs')}>CSV: packs</button><button type="button" className="btn-small btn-outline" disabled={disabled} onClick={() => onTemplate('csv', 'tech')}>CSV: auction extras</button></div>
    </div>
    <p className="batch-share-note">Templates come filled with the built-in catalog: <strong>Problem statements</strong> (with <code>requiredCategories</code> like <code>Tech stack|Database|Storage &amp; media</code>), <strong>Packs</strong> (the store: category, price, what's inside, and access links revealed only to buyers) and <strong>Auction extras</strong>. Re-importing a row with the same ID updates it.</p>
    <div className="import-controls"><input type="file" accept=".csv,.xlsx" disabled={disabled} onChange={e => setFile(e.target.files?.[0] || null)}/><button type="button" className="btn-outline" disabled={disabled || !file || busy} onClick={() => run(onPreview)}>{busy && !preview ? 'Reading…' : 'Preview import'}</button></div>
    {preview && <div className="import-preview">
      <div className="import-summary">{['packs', 'problems', 'tech'].filter(kind => preview.summary?.[kind]?.total).map(kind => { const x = preview.summary[kind]; return <div key={kind} className={x.invalid ? 'import-summary-bad' : ''}><strong>{label[kind]}</strong><span>{x.create} new · {x.update} update{x.invalid ? ` · ${x.invalid} with errors` : ''}</span></div>; })}</div>
      <div className="import-rows">{shown.map(row => <div key={`${row.kind}-${row.sheet}-${row.rowNumber}`} className={row.valid ? '' : 'import-row-bad'}><span className="admin-lot-type">{row.valid ? row.action.toUpperCase() : 'ERROR'}</span><div><strong>{row.title || '(no title)'} <small className="muted">{row.sheet} row {row.rowNumber} · {row.kind === 'problems' ? `${row.id} · opens ${row.openingBid} TC · needs ${(row.requiredCategories || []).join(', ')} · reserve ${row.minimumBuy ?? '—'} TC` : row.kind === 'packs' ? `${row.category} · ${row.price} TC${row.stock !== null && row.stock !== undefined ? ` · stock ${row.stock}` : ''}` : `${row.type || '?'} · opens ${row.openingBid} TC`}</small></strong>{row.errors.map(error => <p key={error} className="import-error">{error}</p>)}</div></div>)}</div>
      {preview.rows.length > shown.length && <button type="button" className="text-button" onClick={() => setShowAll(true)}>Show all {preview.rows.length} rows</button>}
      <div className="import-controls"><button type="button" className="btn-primary" disabled={busy || preview.invalidRows > 0} onClick={() => run(onConfirm)}>{preview.invalidRows > 0 ? `Fix ${preview.invalidRows} row(s) and upload again` : `Import ${preview.validRows} rows`}</button><button type="button" className="btn-outline" onClick={onCancel}>Cancel</button></div>
    </div>}
  </div>;
}

// Admin: start / extend / end the sprint and watch every team's progress live.
function AdminSprintPanel({ data, now, onAction, onBuyMissing }) {
  const [duration, setDuration] = useState(180);
  const [grace, setGrace] = useState(10);
  if (!data?.batch) return null;
  const b = data.batch;
  const pre = PRE_SPRINT.includes(b.phase);
  const running = b.phase === 'build_sprint';
  const sprintLeft = running && b.buildSprintDeadline ? Math.max(0, new Date(b.buildSprintDeadline).getTime() - now) : 0;
  const graceLeft = b.phase === 'submission_closed' && b.submissionDeadline ? Math.max(0, new Date(b.submissionDeadline).getTime() - now) : 0;
  const auctionBusy = ['active', 'paused'].includes(data.auctionStatus);
  const teams = data.teams || [];
  const submitted = teams.filter(t => t.submission?.finalSubmittedAt).length;
  const drafts = teams.filter(t => t.submission && !t.submission.finalSubmittedAt).length;
  const noProject = teams.filter(t => !t.project).length;
  const packsDue = teams.filter(t => t.packs?.missing?.length).length;
  return <div className="panel batch-admin-panel">
    <div className="panel-heading"><div><span className="section-kicker">BUILD SPRINT · {PHASE_LABEL[b.phase]?.toUpperCase()}</span><h3>{running ? `${fmtDuration(sprintLeft)} left` : graceLeft > 0 ? `Submission grace: ${fmtDuration(graceLeft)}` : pre ? 'Start building after the auction' : 'Sprint finished'}</h3></div>
      <div className="import-controls">
        {pre && <><label className="inline-label">Minutes<input type="number" min="5" value={duration} onChange={e => setDuration(e.target.value)}/></label><label className="inline-label">Grace<input type="number" min="0" value={grace} onChange={e => setGrace(e.target.value)}/></label><button className="btn-primary" disabled={auctionBusy} title={auctionBusy ? 'Finish or cancel the problem auction first' : ''} onClick={() => window.confirm(`Start a ${duration}-minute build sprint now? Every student will be moved to their workspace.`) && onAction('start', { durationMinutes: Number(duration), graceMinutes: Number(grace) })}>Start build sprint</button></>}
        {(running || b.phase === 'submission_closed') && <><button className="btn-outline" onClick={() => onAction('extend', { minutes: 15 })}>+15 min</button><button className="btn-outline" onClick={() => onAction('extend', { minutes: 30 })}>+30 min</button></>}
        {running && <button className="btn-danger" onClick={() => window.confirm('End the build sprint now? Teams get only the grace period to lock their submissions.') && onAction('end')}>End sprint now</button>}
      </div>
    </div>
    {pre && auctionBusy && <p className="batch-share-note">The problem auction is still {data.auctionStatus}. You can start the sprint once it has finished.</p>}
    {packsDue > 0 && <p className="batch-share-note"><strong>{packsDue}</strong> team(s) are still missing required packs. The sprint cannot start until they buy them. <button className="btn-small btn-outline" onClick={onBuyMissing}>Buy missing packs for them</button></p>}
    {pre && !auctionBusy && noProject > 0 && <p className="batch-share-note"><strong>{noProject}</strong> team(s) have no problem statement. You can still start; you'll be asked to confirm.</p>}
    <p className="batch-share-note">{teams.length} teams · <strong>{submitted}</strong> locked · {drafts} drafts · {teams.length - submitted - drafts} not started</p>
    <div className="admin-lots">{teams.map(t => <div className="admin-lot-row" key={t.id}><div className="admin-lot-type">{t.submission?.finalSubmittedAt ? (t.submission.status || 'submitted').toUpperCase() : t.submission ? 'DRAFT' : '—'}</div><div className="admin-lot-copy"><strong>{t.name}</strong><span>{t.project || 'No problem statement'} · lead {t.leader} · {t.members} members{t.packs ? (t.packs.missing.length ? ` · missing: ${t.packs.missing.join(', ')}` : ' · packs ✓') : ''}{t.packs?.names?.length ? ` · ${t.packs.names.join(', ')}` : ''}</span></div><div className="admin-lot-bid">{t.submission?.githubUrl ? <a href={t.submission.githubUrl} target="_blank" rel="noreferrer">Repo</a> : <span>No repo yet</span>}{t.submission?.deployedUrl && <a href={t.submission.deployedUrl} target="_blank" rel="noreferrer">Live</a>}<span>{t.submission?.finalSubmittedAt ? fmtTime(t.submission.finalSubmittedAt) : t.submission?.updatedAt ? `saved ${fmtTime(t.submission.updatedAt)}` : ''}</span></div></div>)}</div>
  </div>;
}

// Admin: two teams trade problem statements (each keeps what it paid).
function SwapProjects({ teams, onSwap }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [refund, setRefund] = useState(false);
  if (teams.length < 2) return null;
  const pick = (value, set, other) => <select value={value} onChange={e => set(e.target.value)}><option value="">Choose team…</option>{teams.filter(t => String(t.id) !== String(other)).map(t => <option key={t.id} value={t.id}>{t.name} · {t.project}</option>)}</select>;
  return <div className="panel batch-admin-panel"><div className="panel-heading"><div><span className="section-kicker">CHANGE PROBLEM STATEMENTS</span><h3>Swap between two teams</h3></div></div>
    <p className="batch-share-note">Both teams trade problem statements and keep what they paid. Bought packs stay with the team and count toward the new requirements, or tick <strong>refund packs</strong> so both teams shop again. Not possible after a team locks its final submission. To give one team a different <em>unsold</em> problem statement instead: <strong>Reopen</strong> its current one in Lot management (refunds its bid and packs), then use <strong>Assign to team</strong>.</p>
    <div className="import-controls assign-controls">{pick(a, setA, b)}<span className="muted">⇄</span>{pick(b, setB, a)}<label className="inline-label"><input type="checkbox" checked={refund} onChange={e => setRefund(e.target.checked)}/> refund packs</label><button type="button" className="btn-small btn-primary" disabled={!a || !b} onClick={() => onSwap(a, b, refund)}>Swap</button></div>
  </div>;
}

// Admin: hand an unsold problem statement to a team that has none (price defaults to the opening bid).
function AssignToTeam({ lot, teams, onAssign }) {
  const [teamId, setTeamId] = useState('');
  const [price, setPrice] = useState('');
  if (!teams.length) return null;
  return <div className="import-controls assign-controls"><select value={teamId} onChange={e => setTeamId(e.target.value)}><option value="">Assign to team…</option>{teams.map(t => <option key={t.id} value={t.id}>{t.name} · {t.creditsLeft} TC free</option>)}</select><input type="number" min="0" value={price} placeholder={`Price (${lot.openingBid})`} onChange={e => setPrice(e.target.value)}/><button type="button" className="btn-small btn-primary" disabled={!teamId} onClick={() => onAssign(lot, teamId, price)}>Assign</button></div>;
}

// "open" only means not sold yet; bidding runs only while the lot's auction is live.
const lotChip = (lot) => ({ live: ['status-open', 'LIVE AUCTION'], paused: ['status-closed', 'PAUSED'], closing: ['status-closed', 'CLOSING'], waiting: lot.type !== 'project' ? ['status-open', 'BUY NOW'] : ['status-closed', 'NOT STARTED'], locked: ['status-closed', 'AFTER PS AUCTION'], soldout: ['status-closed', 'SOLD OUT'], closed: ['status-closed', 'CLOSED'] }[lot.auctionState || (lot.status === 'open' ? 'waiting' : 'closed')]);
const lotLive = (lot) => lot.auctionState === 'live';
// Tech & resources are a fixed-price shop: buyable when unlocked, in stock and not yet owned.
const lotBuyable = (lot) => lot.type !== 'project' && lot.status === 'open' && lot.auctionState === 'waiting';
const lotOwned = (lot, team) => Boolean(team?.id) && (lot.buyers || []).includes(String(team.id));
function Metric({icon:Icon,label,value,foot,accent}) { return <div className={`metric-card ${accent?'metric-accent':''}`}><div className="metric-top"><span>{label}</span><div className="metric-icon"><Icon size={16}/></div></div><div className="metric-value">{value}</div><div className="metric-foot"><span className="metric-foot-dot"/>{foot}</div></div>; }
function ProjectCard({lot,index,onOpen,onBid,isLeader,isAdmin,team}) {
  const Icon = categoryIcon(lot.category); const isLeading = lot.currentLeaderTeam?.id === team?.id;
  return <article className={`project-card project-card-${index%4} ${lot.status==='closed'?'lot-closed':''}`}><div className="project-card-top"><span className="lot-number">LOT / {String(lot.order || index+1).padStart(2,'0')}</span><span className={`status-chip ${lotChip(lot)[0]}`}><span/>{lotChip(lot)[1]}</span></div><div className="project-icon-wrap"><div className="project-icon"><Icon size={23}/></div><span className="project-difficulty">{lot.difficulty || lot.category}</span></div><h3>{lot.title}</h3><p className="project-description">{lot.description}</p><div className="project-meta"><span><Blocks size={13}/>{lot.category}</span><span><Flame size={13}/>{lot.difficulty}</span></div><div className="project-card-bottom"><div className="current-bid"><span>{lot.currentBid?'CURRENT BID':'STARTING BID'}</span><strong>{money(lot.currentBid || lot.openingBid)}</strong>{lot.currentLeaderTeam&&<small><Crown size={11}/>{lot.currentLeaderTeam.name}</small>}</div><div className="card-buttons"><button className="card-detail-btn" onClick={onOpen}>Details <ArrowUpRight size={14}/></button>{lotLive(lot)&&!isAdmin&&<button className={`bid-button ${isLeading?'bid-leading':''}`} onClick={onBid} disabled={!isLeader}>{isLeading?'Your lead':isLeader?'Bid now':'Lead only'} <ArrowRight size={14}/></button>}{isAdmin&&lot.status==='open'&&<button className="bid-button" onClick={onOpen}>Manage <ArrowRight size={14}/></button>}</div></div><div className="minimum-buy"><span>MINIMUM STACK RESERVE</span><strong>{money(lot.minimumBuy)}</strong></div></article>;
}
function ResourceCard({lot,onOpen,onBuy,isLeader,isAdmin,team}) { const Icon = lot.type==='powerup'?Zap:lot.type==='technology'?Code2:Blocks; const owned = lotOwned(lot, team); return <article className={`resource-card ${lot.status==='closed'||lot.auctionState==='soldout'?'lot-closed':''}`}><div className="resource-top"><div className="resource-icon"><Icon size={20}/></div><span className={`status-chip ${owned?'status-open':lotChip(lot)[0]}`}><span/>{owned?'OWNED':lotChip(lot)[1]}</span></div><span className="resource-type">{typeLabel[lot.type] || 'Resource'} / {lot.category}</span><h3>{lot.title}</h3><p>{lot.description}</p><div className="resource-footer"><div><span>PRICE</span><strong>{money(lot.openingBid)}</strong><small>{lot.stockLeft === null || lot.stockLeft === undefined ? `${lot.sold || 0} bought` : `${lot.stockLeft} of ${lot.stock} left`}</small></div><div className="resource-actions"><button className="card-detail-btn" onClick={onOpen}>Details <ArrowUpRight size={14}/></button>{lotBuyable(lot)&&!owned&&!isAdmin&&<button className="bid-button" onClick={onBuy} disabled={!isLeader}>{isLeader?`Buy · ${money(lot.openingBid)}`:'Lead buys'} <ArrowRight size={14}/></button>}{owned&&!isAdmin&&<button className="bid-button bid-leading" onClick={onOpen}>Owned ✓</button>}{isAdmin&&<button className="bid-button" onClick={onOpen}>Manage <ArrowRight size={14}/></button>}</div></div></article>; }
function EmptyState({icon:Icon,title,text}) { return <div className="empty-state"><div><Icon size={21}/></div><strong>{title}</strong><p>{text}</p></div>; }

function AuthScreen({mode,setMode,onSubmit,busy,error}) {
  return <div className="auth-screen"><div className="auth-left"><div className="brand auth-brand"><div className="brand-mark"><Gavel size={19}/></div><div><span className="brand-name">TECHSTACK<span>WARS</span></span><small>THE AUCTION BUILDATHON</small></div></div><div className="auth-hero"><div className="eyebrow"><span className="eyebrow-line"/> THE ARENA IS OPEN</div><h1>Ideas are cheap.<br/><em>Execution wins.</em></h1><p>Bid on the problem. Build with what you win. Prove your team can turn constraints into something real.</p><div className="auth-stats"><div><strong>08</strong><span>PROBLEM STATEMENTS</span></div><div><strong>100<span> TC</span></strong><span>STARTING WALLET</span></div><div><strong>01</strong><span>TEAM LEAD BIDS</span></div></div></div><div className="auth-bottom"><span>TSW / SEASON 01</span><span>BUILD SOMETHING THAT MATTERS <ArrowUpRight size={13}/></span></div><div className="auth-decor auth-decor-one"/><div className="auth-decor auth-decor-two"/></div><div className="auth-right"><div className="auth-card"><div className="auth-mobile-brand"><div className="brand-mark"><Gavel size={17}/></div><span className="brand-name">TECHSTACK<span>WARS</span></span></div><div className="auth-card-kicker">YOUR NEXT MOVE STARTS HERE</div><h2>{mode==='login'?'Welcome back.':mode==='join'?'Join your squad.':'Build your squad.'}</h2><p className="auth-subtitle">{mode==='login'?'Sign in to enter the auction arena.':mode==='join'?'Have a team code? Join your teammates.':'Create a team and get your 100 TechCoin wallet.'}</p><div className="auth-tabs"><button className={mode==='create'?'tab-active':''} onClick={()=>setMode('create')}>Create team</button><button className={mode==='join'?'tab-active':''} onClick={()=>setMode('join')}>Join team</button><button className={mode==='login'?'tab-active':''} onClick={()=>setMode('login')}>Sign in</button></div><form onSubmit={onSubmit} className="auth-form">{mode!=='login'&&<label>YOUR FULL NAME<input name="name" placeholder="e.g. Aanya Sharma" autoComplete="name" required/></label>}<label>EMAIL ADDRESS<input name="email" type="email" placeholder="you@college.edu" autoComplete="email" required/></label><label>PASSWORD<input name="password" type="password" placeholder="At least 8 characters" autoComplete={mode==='login'?'current-password':'new-password'} minLength={8} required/></label>{mode==='create'&&<label>TEAM NAME<input name="teamName" placeholder="e.g. Null Pointers" required maxLength={32}/></label>}{mode==='create'&&<label>BATCH CODE <span className="label-hint">FROM YOUR INSTRUCTOR</span><input name="batchCode" placeholder="e.g. FS36" className="invite-input" maxLength={30}/></label>}{mode==='join'&&<label>TEAM INVITE CODE<input name="inviteCode" placeholder="e.g. K7M2QX" className="invite-input" required maxLength={10}/></label>}{error&&<div className="form-error"><X size={15}/>{error}</div>}<button className="btn-primary auth-submit" disabled={busy}>{busy?'Please wait...':mode==='login'?'Enter the arena':mode==='join'?'Join team':'Create team & wallet'} <ArrowRight size={16}/></button></form><div className="auth-security"><ShieldCheck size={15}/><span>Secure access · One team lead controls bidding</span></div><div className="auth-foot">By entering, you agree to play fair and build responsibly.</div></div></div></div>;
}

function LotModal({lot,onClose,token,user,team,isLeader,isAdmin,bidAmount,setBidAmount,onBid,onBuy,onAdminAction,flash}) {
  const [localAmount,setLocalAmount] = useState('');
  if (lot.guide) return <div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&onClose()}><div className="modal-card guide-modal"><button className="modal-close" onClick={onClose}><X size={18}/></button><div className="modal-kicker">THE FIELD GUIDE</div><h2>How the auction <em>works.</em></h2><div className="guide-steps"><div><span>01</span><div><strong>Start with 100 TechCoins</strong><p>Every team receives the same virtual budget. No real money is involved.</p></div></div><div><span>02</span><div><strong>Bid on one project idea</strong><p>Each project has a minimum stack reserve. Your bid must leave enough credits to cover it.</p></div></div><div><span>03</span><div><strong>Pick your tech advantage</strong><p>Bid on starter kits, APIs, data, deployment, and optional resources.</p></div></div><div><span>04</span><div><strong>Only the lead can bid</strong><p>Everyone can follow the auction, but the backend only accepts bids from the registered team leader.</p></div></div><div><span>05</span><div><strong>Build a working MVP</strong><p>Use the resources wisely, ship the core flow, and demo your decisions.</p></div></div></div><button className="btn-primary modal-primary" onClick={onClose}>Got it <ArrowRight size={15}/></button></div></div>;
  const isProject = lot.type==='project'; const isLeading=lot.currentLeaderTeam?.id===team?.id; const nextBid=lot.currentBid ? lot.currentBid+5 : lot.openingBid; const suggested=Number(bidAmount[lot._id] || nextBid); const Icon=categoryIcon(lot.category);
  return <div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&onClose()}><div className="modal-card lot-modal"><button className="modal-close" onClick={onClose}><X size={18}/></button><div className="modal-topline"><span className="modal-kicker">LOT / {String(lot.order||'—').padStart(2,'0')} · {typeLabel[lot.type]?.toUpperCase()}</span><span className={`status-chip ${lotChip(lot)[0]}`}><span/>{lotChip(lot)[1]}</span></div><div className="modal-title-row"><div className="modal-project-icon"><Icon size={26}/></div><div><h2>{lot.title}</h2><div className="modal-tags"><span>{lot.category}</span>{lot.difficulty&&<span>{lot.difficulty}</span>}</div></div></div><p className="modal-description">{lot.description}</p>{isProject&&<><div className="modal-section"><h4>THE MVP CHECKLIST</h4><ul className="mvp-list">{(lot.mvp||[]).map((x,i)=><li key={x}><span>{String(i+1).padStart(2,'0')}</span>{x}</li>)}</ul></div><div className="modal-section"><h4>TECHNICAL FLOW</h4><div className="flow-box">{lot.flow}</div></div><div className="modal-section"><h4>WHAT JUDGES MAY PROBE</h4><div className="hard-part"><Sparkles size={16}/><p>{lot.hardPart}</p></div></div><div className="modal-section"><h4>DEMO SCENARIO</h4><p className="demo-script">{lot.demoScript}</p></div><div className="minimum-reserve-row"><div><span>MINIMUM STACK RESERVE</span><strong>{money(lot.minimumBuy)}</strong></div><p>Your bid must leave at least this much for the required technology packages.</p></div></>}{!isProject&&<><div className="modal-section"><h4>WHAT'S INCLUDED</h4><div className="flow-box">{lot.included || lot.description}</div></div></>}{lot.techItems?.length>0&&<div className="modal-section"><h4>RECOMMENDED TECH LOTS</h4><div className="tech-items-list">{lot.techItems.map(item=><div key={item.name}><div><strong>{item.name}</strong><span>{item.need==='Must'?'Required for MVP':'Optional extension'}</span></div><strong>{money(item.price)}</strong></div>)}</div></div>}
    <div className="bid-console"><div className="bid-console-current"><span>{lot.currentBid?'CURRENT HIGHEST BID':'OPENING BID'}</span><strong>{money(lot.currentBid||lot.openingBid)}</strong><small>{lot.currentLeaderTeam?`Leading team: ${lot.currentLeaderTeam.name}`:'No team has bid yet'}</small></div>{isAdmin ? <div className="admin-modal-actions">{lot.status==='open'?<button className="btn-primary" onClick={()=>{onAdminAction(`/api/admin/lots/${lot._id}/close`,`Close ${lot.title} at ${money(lot.currentBid)}?`);onClose()}}>Close lot <Check size={15}/></button>:<button className="btn-outline" onClick={()=>{onAdminAction(`/api/admin/lots/${lot._id}/reopen`,`Reopen ${lot.title}?`);onClose()}}>Reopen lot <RefreshCw size={15}/></button>}</div> : lotOwned(lot, team) ? <div className="closed-notice"><Check size={15}/> Your team owns this. Its access details are in your workspace under "Your toolkit".</div> : lotBuyable(lot) ? <div className="bid-console-action">{isLeader ? <button className="btn-primary" onClick={() => onBuy(lot)}>Buy now for {money(lot.openingBid)} <ArrowRight size={15}/></button> : <div className="leader-only-note"><ShieldCheck size={16}/><span>Only your team lead can buy. Tell them if your team needs this.</span></div>}</div> : lotLive(lot) ? <div className="bid-console-action">{!isLeader?<div className="leader-only-note"><ShieldCheck size={16}/><span>Only your team lead can bid. You can still follow the auction here.</span></div>:<><label>YOUR BID <span>IN STEPS OF 5 TC</span><div className="bid-input-wrap"><input type="number" min={nextBid} step="5" value={bidAmount[lot._id] ?? nextBid} onChange={e=>setBidAmount(prev=>({...prev,[lot._id]:e.target.value}))}/><span>TC</span></div></label><button className="btn-primary modal-bid-btn" onClick={()=>onBid(lot)}>Place bid <ArrowUpRight size={15}/></button>{isProject&&<small className="bid-hint">Must keep {money(lot.minimumBuy)} reserved for your stack.</small>}</>}</div>:<div className="closed-notice">{lot.status==='open' ? <><Radio size={15}/> {lot.auctionState==='paused' ? 'Auction paused by the instructor.' : lot.auctionState==='locked' ? 'Resource and tech bidding opens after the problem-statement auction ends, once every team has its challenge.' : 'Bidding opens when your instructor starts the live auction for this item.'}</> : <><Check size={15}/> Auction closed {lot.winningTeam?.name?`· Won by ${lot.winningTeam.name}`:''}</>}</div>}</div><div className="modal-footer-note"><ShieldCheck size={13}/> Bids are validated server-side. The team budget cannot be overcommitted.</div></div></div>;
}

createRoot(document.getElementById('root')).render(<App/>);
