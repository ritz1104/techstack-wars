import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, BadgeCheck, Banknote, BarChart3,
  Bell, Blocks, BookOpen, Check, ChevronDown, ChevronRight, CircleHelp, Clock3, Code2,
  Copy, Crown, Flame, Gavel, Github, Globe2, LayoutDashboard, LogOut, Menu, Plus,
  Radio, RefreshCw, ShieldCheck, Sparkles, Trophy, Users, Wallet, X, Zap
} from 'lucide-react';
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
  if (!response.ok) throw new Error(data.message || 'Something went wrong');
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

  const flash = useCallback((message, kind = 'success') => {
    setNotice({ message, kind });
    window.setTimeout(() => setNotice(null), 3600);
  }, []);

  const loadData = useCallback(async (showLoader = false) => {
    if (showLoader) setRefreshing(true);
    try {
      const [lotData, bidData, teamData] = await Promise.all([
        api('/api/lots'), api('/api/bids/recent'), api('/api/teams/leaderboard')
      ]);
      setLots(lotData.lots || []); setBids(bidData.bids || []); setLeaderboard(teamData.teams || []);
      if (token) {
        try {
          const me = await api('/api/auth/me', { token });
          setUser(me.user); setTeam(me.team);
          if (me.user.role === 'admin') setAdminSummary(await api('/api/admin/summary', { token }));
        } catch (e) {
          if (/session|sign in/i.test(e.message)) { setToken(''); localStorage.removeItem('tsw_token'); setUser(null); setTeam(null); }
        }
      }
    } catch (e) {
      if (showLoader) flash(e.message, 'error');
    } finally { if (showLoader) setRefreshing(false); }
  }, [token, flash]);

  useEffect(() => { loadData(); }, [loadData]);
  useEffect(() => { const id = setInterval(() => loadData(), 3500); return () => clearInterval(id); }, [loadData]);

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

  async function placeBid(lot) {
    if (!token) { flash('Sign in to place a bid.', 'error'); return; }
    if (!isLeader) { flash('Only your team lead can place bids.', 'error'); return; }
    const amount = Number(bidAmount[lot._id] || (lot.currentBid ? lot.currentBid + 5 : lot.openingBid));
    try {
      const result = await api(`/api/lots/${lot._id}/bid`, { method: 'POST', token, body: JSON.stringify({ amount }) });
      flash(`Bid placed: ${money(amount)} on ${lot.title}`);
      setBidAmount(prev => ({ ...prev, [lot._id]: amount + 5 }));
      setSelectedLot(null);
      await loadData();
    } catch (e) { flash(e.message, 'error'); }
  }

  async function adminAction(path, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return;
    try { const result = await api(path, { method: 'POST', token, body: '{}' }); flash(result.message || 'Updated.'); await loadData(); }
    catch (e) { flash(e.message, 'error'); }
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
        {isAdmin && <><div className="nav-label nav-label-spaced">CONTROL ROOM</div><button className={activeView === 'admin' ? 'nav-active' : ''} onClick={() => {setActiveView('admin');setSidebarOpen(false)}}><ShieldCheck size={17}/> Admin controls</button></>}
      </nav>
      <div className="sidebar-bottom">
        <div className="help-card"><div className="help-icon"><CircleHelp size={17}/></div><div><strong>Need a quick guide?</strong><span>Learn how bidding works.</span></div><ChevronRight size={15}/><button aria-label="Show guide" onClick={() => setSelectedLot({ guide: true })}/></div>
        <div className="sidebar-user"><div className="avatar">{user.name?.slice(0,1).toUpperCase()}</div><div className="sidebar-user-info"><strong>{user.name}</strong><span>{isAdmin ? 'Auction administrator' : isLeader ? 'Team lead' : 'Team member'}</span></div><button className="logout-button" title="Sign out" aria-label="Log out" onClick={logout}><LogOut size={15}/><span>Log out</span></button></div>
      </div>
    </aside>

    <main className="main-area">
      <header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" onClick={() => setSidebarOpen(true)}><Menu size={20}/></button><div className="breadcrumb">ARENA <ChevronRight size={13}/> <span>{activeView === 'overview' ? 'OVERVIEW' : activeView.replace('-', ' ').toUpperCase()}</span></div></div><div className="topbar-right"><div className="sync-status"><span className="live-dot"/> LIVE SYNC</div><button className={`icon-button refresh-button ${refreshing ? 'spin' : ''}`} title="Refresh data" onClick={() => loadData(true)}><RefreshCw size={16}/></button><div className="topbar-divider"/><div className="profile-menu-wrap"><button className="top-user profile-menu-trigger" aria-expanded={profileMenuOpen} onClick={() => setProfileMenuOpen(open => !open)}><div className="avatar avatar-small">{user.name?.slice(0,1).toUpperCase()}</div><div><strong>{user.name}</strong><span>{team?.name || (isAdmin ? 'Control room' : 'No team')}</span></div><ChevronDown size={14}/></button>{profileMenuOpen && <div className="profile-menu"><button onClick={logout}><LogOut size={15}/> Log out</button></div>}</div></div></header>
      <div className="page-content">
        {activeView === 'overview' && <>
          <section className="hero-panel"><div className="hero-copy"><div className="eyebrow"><span className="eyebrow-line"/> THE GAME IS ON</div><h1>Bid smart.<br/><em>Build boldly.</em></h1><p>Ideas are up for grabs. Stack your advantage, protect your credits, and build something worth shipping.</p><div className="hero-actions"><button className="btn-primary" onClick={() => setActiveView('projects')}>Explore problem statements <ArrowRight size={16}/></button><button className="btn-ghost" onClick={() => setSelectedLot({guide:true})}>How it works <CircleHelp size={16}/></button></div><div className="hero-footnote"><span><Check size={13}/> 8 curated challenges</span><span><Check size={13}/> Virtual credits only</span></div></div><div className="hero-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="hero-glow"/><div className="hero-token token-one"><Code2 size={19}/></div><div className="hero-token token-two"><Zap size={18}/></div><div className="hero-token token-three"><Blocks size={19}/></div><div className="auction-gavel"><Gavel size={74} strokeWidth={1.15}/></div><div className="hero-sticker"><span>TC</span><strong>100</strong><small>STARTING WALLET</small></div><div className="hero-art-label">MAKE EVERY<br/>CREDIT COUNT<span>↗</span></div></div><div className="hero-index">TSW / 001</div></section>
          <section className="metric-grid"><Metric icon={Wallet} label="YOUR AVAILABLE CREDITS" value={team ? money(team.available) : '—'} foot={team ? `${money(team.spent)} spent so far` : 'Create or join a team'} accent/><Metric icon={Gavel} label="OPEN AUCTION LOTS" value={openLots} foot={`${lots.length - openLots} lots closed`}/><Metric icon={Activity} label="BIDS PLACED" value={totalBids} foot="Across all teams"/><Metric icon={Users} label="TEAMS IN ARENA" value={leaderboard.length} foot={`${liveLeaders} active bidding leads`}/></section>
          {team && <section className="team-banner"><div className="team-emblem"><Users size={20}/></div><div className="team-banner-main"><span className="section-kicker">YOUR SQUAD</span><h3>{team.name}</h3><p>{isLeader ? 'You are the team lead. Your bids decide your team’s strategy.' : 'You are a team member. Only the team lead can place bids.'}</p></div><div className="team-code"><span>TEAM INVITE CODE</span><strong>{team.inviteCode}</strong><button onClick={() => {navigator.clipboard?.writeText(team.inviteCode);flash('Invite code copied.')}}><Copy size={13}/> Copy</button></div><div className="team-members"><span>MEMBERS</span><div className="member-stack">{(team.members || []).slice(0,5).map((m,i)=><div key={m._id || m.email} className={`member-dot member-${i}`} title={m.name}>{m.name?.slice(0,1).toUpperCase()}</div>)}<span>{team.members?.length || 1}/5</span></div></div></section>}
          <section className="section-heading"><div><div className="section-kicker">THE OPPORTUNITY BOARD</div><h2>Problem statements <span className="heading-count">{projects.length}</span></h2><p>Every idea has a different challenge. Find the one worth your credits.</p></div><button className="btn-outline" onClick={() => setActiveView('projects')}>View all ideas <ArrowRight size={15}/></button></section>
          <div className="project-grid">{projects.slice(0,3).map((lot,i)=><ProjectCard key={lot._id} lot={lot} index={i} onOpen={() => setSelectedLot(lot)} onBid={() => {setSelectedLot(lot)}} isLeader={isLeader} isAdmin={isAdmin} team={team}/>)}</div>
          <section className="lower-grid"><div className="panel recent-panel"><div className="panel-heading"><div><span className="section-kicker">LIVE FROM THE FLOOR</span><h3>Recent bids</h3></div><button className="text-button" onClick={() => setActiveView('activity')}>All activity <ArrowRight size={14}/></button></div>{bids.length ? <div className="bid-list">{bids.slice(0,5).map((b,i)=><div className="bid-row" key={b.id}><div className={`bid-symbol bid-symbol-${i%4}`}><Gavel size={15}/></div><div className="bid-row-copy"><strong>{b.team}</strong><span>bid on {b.lot}</span></div><div className="bid-row-amount"><strong>{money(b.amount)}</strong><span>{fmtTime(b.createdAt)}</span></div></div>)}</div> : <EmptyState icon={Gavel} title="No bids just yet" text="The first move is yours. Explore the lots and make a strategy."/>}</div><div className="panel leaderboard-panel"><div className="panel-heading"><div><span className="section-kicker">CREDITS & COMPETITION</span><h3>Wallet leaderboard</h3></div><button className="icon-button" onClick={() => setActiveView('leaderboard')}><ArrowUpRight size={16}/></button></div>{leaderboard.length ? leaderboard.slice(0,5).map((t,i)=><div className={`rank-row ${t.id === team?.id ? 'rank-self' : ''}`} key={t.id}><span className="rank-number">{String(i+1).padStart(2,'0')}</span><div className={`rank-avatar rank-avatar-${i%4}`}>{t.name?.slice(0,1).toUpperCase()}</div><div className="rank-copy"><strong>{t.name}{t.id === team?.id && <span className="you-tag">YOU</span>}</strong><span>{t.project || (t.activeLeads ? 'Leading an auction lot' : `${t.memberCount} members`)}</span></div><strong className="rank-credits">{money(t.creditsLeft)}</strong></div>) : <EmptyState icon={Trophy} title="Leaderboard is waiting" text="Teams appear here once they join the arena."/>}<button className="leaderboard-link" onClick={() => setActiveView('leaderboard')}>Open leaderboard <ArrowRight size={14}/></button></div></section>
        </>}

        {(activeView === 'projects' || activeView === 'technology') && <>
          <section className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-line"/> AUCTION CATALOGUE</div><h1>{activeView === 'projects' ? <>Choose your <em>challenge.</em></> : <>Stack your <em>advantage.</em></>}</h1><p>{activeView === 'projects' ? 'Eight problem statements. Different difficulty levels. One project per team.' : 'Technology packages, resources, and power-ups to help you build your MVP.'}</p></div><div className="page-title-stamp"><span>YOUR WALLET</span><strong>{team ? money(team.available) : '—'}</strong><small>AVAILABLE TO SPEND</small></div></section>
          <div className="catalog-toolbar"><div className="search-box"><span>⌕</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search ideas, stacks, categories..."/></div><div className="filter-pills">{['all','open','closed'].map(x=><button key={x} className={filter===x?'filter-active':''} onClick={()=>setFilter(x)}>{x==='all'?'All lots':x==='open'?'Open now':'Closed'}</button>)}</div><span className="results-count">{filteredLots.length} LOTS</span></div>
          <div className={activeView === 'projects' ? 'project-grid catalog-projects' : 'resource-grid'}>{filteredLots.map((lot,i)=>lot.type==='project' ? <ProjectCard key={lot._id} lot={lot} index={i} onOpen={() => setSelectedLot(lot)} onBid={() => setSelectedLot(lot)} isLeader={isLeader} isAdmin={isAdmin} team={team}/> : <ResourceCard key={lot._id} lot={lot} onOpen={() => setSelectedLot(lot)} onBid={() => setSelectedLot(lot)} isLeader={isLeader} isAdmin={isAdmin} team={team}/>)}</div>
          {!filteredLots.length && <EmptyState icon={Blocks} title="No lots match that search" text="Try another keyword or change the status filter."/>}
        </>}

        {activeView === 'leaderboard' && <><section className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-line"/> THE STANDINGS</div><h1>Who’s playing <em>smart?</em></h1><p>Team wallets, current project wins, and the live bidding race.</p></div><div className="page-title-stamp"><span>TEAMS REGISTERED</span><strong>{leaderboard.length.toString().padStart(2,'0')}</strong><small>IN THE ARENA</small></div></section><div className="panel full-table-panel"><div className="table-head"><span>RANK / TEAM</span><span>PROJECT WON</span><span>MEMBERS</span><span>CREDITS LEFT</span></div>{leaderboard.map((t,i)=><div className={`table-row ${t.id===team?.id?'table-row-self':''}`} key={t.id}><div className="table-team"><span className="table-rank">{String(i+1).padStart(2,'0')}</span><div className={`rank-avatar rank-avatar-${i%4}`}>{t.name?.slice(0,1).toUpperCase()}</div><div><strong>{t.name} {t.id===team?.id&&<span className="you-tag">YOUR TEAM</span>}</strong><small>{t.leaderName}</small></div></div><div className="table-project">{t.project || <span className="muted">Not secured yet</span>}</div><div className="table-members"><Users size={14}/>{t.memberCount}/5</div><div className="table-balance"><strong>{money(t.creditsLeft)}</strong><span>{money(t.spent)} spent</span></div></div>)}{!leaderboard.length&&<EmptyState icon={Users} title="No teams registered" text="Create a team to enter the auction."/>}</div></>}

        {activeView === 'activity' && <><section className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-line"/> THE BID TAPE</div><h1>Every move <em>counts.</em></h1><p>A running record of bids placed across the arena.</p></div><button className="btn-outline" onClick={() => loadData(true)}><RefreshCw size={15}/> Refresh feed</button></section><div className="panel full-table-panel activity-table"><div className="table-head"><span>TEAM / BIDDER</span><span>AUCTION LOT</span><span>TIME</span><span>BID AMOUNT</span></div>{bids.map((b,i)=><div className="table-row" key={b.id}><div className="table-team"><div className={`bid-symbol bid-symbol-${i%4}`}><Gavel size={15}/></div><div><strong>{b.team}</strong><small>{b.user}</small></div></div><div className="table-project">{b.lot}</div><div className="table-time">{fmtTime(b.createdAt)}</div><div className="table-balance"><strong>{money(b.amount)}</strong></div></div>)}{!bids.length&&<EmptyState icon={Activity} title="The bid tape is quiet" text="Bids will show up here as teams compete."/>}</div></>}

        {activeView === 'admin' && isAdmin && <><section className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-line"/> CONTROL ROOM</div><h1>Run the <em>auction.</em></h1><p>Close lots when bidding ends, reopen a lot if required, or reset the pilot arena.</p></div><div className="page-title-stamp"><span>ADMIN ACCESS</span><strong>ON</strong><small>PRIVILEGED SESSION</small></div></section><div className="metric-grid admin-metrics"><Metric icon={Users} label="TEAMS" value={adminSummary?.teams ?? leaderboard.length} foot="Registered teams"/><Metric icon={Users} label="PARTICIPANTS" value={adminSummary?.users ?? '—'} foot="Non-admin accounts"/><Metric icon={Radio} label="OPEN LOTS" value={adminSummary?.openLots ?? openLots} foot="Still accepting bids"/><Metric icon={Gavel} label="RECORDED BIDS" value={adminSummary?.bids ?? totalBids} foot="All-time bid count"/></div><div className="panel admin-lots"><div className="panel-heading"><div><span className="section-kicker">LOT MANAGEMENT</span><h3>Control each auction</h3></div><button className="btn-danger" onClick={() => adminAction('/api/admin/auction/reset','Reset the entire auction? This clears bids and restores all team credits.')}>Reset auction</button></div>{lots.map(lot=><div className="admin-lot-row" key={lot._id}><div className="admin-lot-type">{lot.type==='project'?'IDEA':lot.type.toUpperCase()}</div><div className="admin-lot-copy"><strong>{lot.title}</strong><span>{lot.status==='open'?'Open for bidding':`Won by ${lot.winningTeam?.name || '—'}`}</span></div><div className="admin-lot-bid"><span>{lot.currentLeaderTeam?.name || 'No bids'}</span><strong>{money(lot.currentBid || lot.openingBid)}</strong></div>{lot.status==='open'?<button className="btn-small btn-primary" onClick={() => adminAction(`/api/admin/lots/${lot._id}/close`,`Close “${lot.title}” at ${money(lot.currentBid)}?`)}>Close lot</button>:<button className="btn-small btn-outline" onClick={() => adminAction(`/api/admin/lots/${lot._id}/reopen`,`Reopen “${lot.title}”?`)}>Reopen</button>}</div>)}</div></>}
        <footer className="page-footer"><div className="footer-brand"><span className="brand-mark mini-mark"><Gavel size={13}/></span> TECHSTACK WARS <span>© 2026</span></div><div className="footer-right"><span><span className="live-dot"/> LIVE DATA REFRESHES EVERY 3.5S</span><span>BUILT FOR THE BUILDATHON <Zap size={12}/></span></div></footer>
      </div>
    </main>
    {notice && <div className={`toast toast-${notice.kind}`}><span>{notice.kind==='error'?<X size={16}/>:<Check size={16}/>}</span>{notice.message}<button onClick={()=>setNotice(null)}><X size={14}/></button></div>}
    {selectedLot && <LotModal lot={selectedLot} onClose={() => setSelectedLot(null)} token={token} user={user} team={team} isLeader={isLeader} isAdmin={isAdmin} bidAmount={bidAmount} setBidAmount={setBidAmount} onBid={placeBid} onAdminAction={adminAction} flash={flash}/>}
  </div>;
}

function Metric({icon:Icon,label,value,foot,accent}) { return <div className={`metric-card ${accent?'metric-accent':''}`}><div className="metric-top"><span>{label}</span><div className="metric-icon"><Icon size={16}/></div></div><div className="metric-value">{value}</div><div className="metric-foot"><span className="metric-foot-dot"/>{foot}</div></div>; }
function ProjectCard({lot,index,onOpen,onBid,isLeader,isAdmin,team}) {
  const Icon = categoryIcon(lot.category); const isLeading = lot.currentLeaderTeam?.id === team?.id;
  return <article className={`project-card project-card-${index%4} ${lot.status==='closed'?'lot-closed':''}`}><div className="project-card-top"><span className="lot-number">LOT / {String(lot.order || index+1).padStart(2,'0')}</span><span className={`status-chip ${lot.status==='open'?'status-open':'status-closed'}`}><span/>{lot.status==='open'?'LIVE AUCTION':'CLOSED'}</span></div><div className="project-icon-wrap"><div className="project-icon"><Icon size={23}/></div><span className="project-difficulty">{lot.difficulty || lot.category}</span></div><h3>{lot.title}</h3><p className="project-description">{lot.description}</p><div className="project-meta"><span><Blocks size={13}/>{lot.category}</span><span><Flame size={13}/>{lot.difficulty}</span></div><div className="project-card-bottom"><div className="current-bid"><span>{lot.currentBid?'CURRENT BID':'STARTING BID'}</span><strong>{money(lot.currentBid || lot.openingBid)}</strong>{lot.currentLeaderTeam&&<small><Crown size={11}/>{lot.currentLeaderTeam.name}</small>}</div><div className="card-buttons"><button className="card-detail-btn" onClick={onOpen}>Details <ArrowUpRight size={14}/></button>{lot.status==='open'&&!isAdmin&&<button className={`bid-button ${isLeading?'bid-leading':''}`} onClick={onBid} disabled={!isLeader}>{isLeading?'Your lead':isLeader?'Bid now':'Lead only'} <ArrowRight size={14}/></button>}{isAdmin&&lot.status==='open'&&<button className="bid-button" onClick={onOpen}>Manage <ArrowRight size={14}/></button>}</div></div><div className="minimum-buy"><span>MINIMUM STACK RESERVE</span><strong>{money(lot.minimumBuy)}</strong></div></article>;
}
function ResourceCard({lot,onOpen,onBid,isLeader,isAdmin,team}) { const Icon = lot.type==='powerup'?Zap:lot.type==='technology'?Code2:Blocks; const isLeading=lot.currentLeaderTeam?.id===team?.id; return <article className={`resource-card ${lot.status==='closed'?'lot-closed':''}`}><div className="resource-top"><div className="resource-icon"><Icon size={20}/></div><span className={`status-chip ${lot.status==='open'?'status-open':'status-closed'}`}><span/>{lot.status==='open'?'OPEN':'CLOSED'}</span></div><span className="resource-type">{typeLabel[lot.type] || 'Resource'} / {lot.category}</span><h3>{lot.title}</h3><p>{lot.description}</p><div className="resource-footer"><div><span>{lot.currentBid?'CURRENT BID':'OPENING BID'}</span><strong>{money(lot.currentBid||lot.openingBid)}</strong>{lot.currentLeaderTeam&&<small>Leading: {lot.currentLeaderTeam.name}</small>}</div><div className="resource-actions"><button className="card-detail-btn" onClick={onOpen}>Details <ArrowUpRight size={14}/></button>{lot.status==='open'&&!isAdmin&&<button className={`bid-button ${isLeading?'bid-leading':''}`} onClick={onBid} disabled={!isLeader}>{isLeading?'Your lead':isLeader?'Bid now':'Lead only'} <ArrowRight size={14}/></button>}{isAdmin&&lot.status==='open'&&<button className="bid-button" onClick={onOpen}>Manage <ArrowRight size={14}/></button>}</div></div></article>; }
function EmptyState({icon:Icon,title,text}) { return <div className="empty-state"><div><Icon size={21}/></div><strong>{title}</strong><p>{text}</p></div>; }

function AuthScreen({mode,setMode,onSubmit,busy,error}) {
  return <div className="auth-screen"><div className="auth-left"><div className="brand auth-brand"><div className="brand-mark"><Gavel size={19}/></div><div><span className="brand-name">TECHSTACK<span>WARS</span></span><small>THE AUCTION BUILDATHON</small></div></div><div className="auth-hero"><div className="eyebrow"><span className="eyebrow-line"/> THE ARENA IS OPEN</div><h1>Ideas are cheap.<br/><em>Execution wins.</em></h1><p>Bid on the problem. Build with what you win. Prove your team can turn constraints into something real.</p><div className="auth-stats"><div><strong>08</strong><span>PROBLEM STATEMENTS</span></div><div><strong>100<span> TC</span></strong><span>STARTING WALLET</span></div><div><strong>01</strong><span>TEAM LEAD BIDS</span></div></div></div><div className="auth-bottom"><span>TSW / SEASON 01</span><span>BUILD SOMETHING THAT MATTERS <ArrowUpRight size={13}/></span></div><div className="auth-decor auth-decor-one"/><div className="auth-decor auth-decor-two"/></div><div className="auth-right"><div className="auth-card"><div className="auth-mobile-brand"><div className="brand-mark"><Gavel size={17}/></div><span className="brand-name">TECHSTACK<span>WARS</span></span></div><div className="auth-card-kicker">YOUR NEXT MOVE STARTS HERE</div><h2>{mode==='login'?'Welcome back.':mode==='join'?'Join your squad.':'Build your squad.'}</h2><p className="auth-subtitle">{mode==='login'?'Sign in to enter the auction arena.':mode==='join'?'Have a team code? Join your teammates.':'Create a team and get your 100 TechCoin wallet.'}</p><div className="auth-tabs"><button className={mode==='create'?'tab-active':''} onClick={()=>setMode('create')}>Create team</button><button className={mode==='join'?'tab-active':''} onClick={()=>setMode('join')}>Join team</button><button className={mode==='login'?'tab-active':''} onClick={()=>setMode('login')}>Sign in</button></div><form onSubmit={onSubmit} className="auth-form">{mode!=='login'&&<label>YOUR FULL NAME<input name="name" placeholder="e.g. Aanya Sharma" autoComplete="name" required/></label>}<label>EMAIL ADDRESS<input name="email" type="email" placeholder="you@college.edu" autoComplete="email" required/></label><label>PASSWORD<input name="password" type="password" placeholder="At least 8 characters" autoComplete={mode==='login'?'current-password':'new-password'} minLength={8} required/></label>{mode==='create'&&<label>TEAM NAME<input name="teamName" placeholder="e.g. Null Pointers" required maxLength={32}/></label>}{mode==='join'&&<label>TEAM INVITE CODE<input name="inviteCode" placeholder="e.g. K7M2QX" className="invite-input" required maxLength={10}/></label>}{error&&<div className="form-error"><X size={15}/>{error}</div>}<button className="btn-primary auth-submit" disabled={busy}>{busy?'Please wait...':mode==='login'?'Enter the arena':mode==='join'?'Join team':'Create team & wallet'} <ArrowRight size={16}/></button></form><div className="auth-security"><ShieldCheck size={15}/><span>Secure access · One team lead controls bidding</span></div><div className="auth-foot">By entering, you agree to play fair and build responsibly.</div></div></div></div>;
}

function LotModal({lot,onClose,token,user,team,isLeader,isAdmin,bidAmount,setBidAmount,onBid,onAdminAction,flash}) {
  const [localAmount,setLocalAmount] = useState('');
  if (lot.guide) return <div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&onClose()}><div className="modal-card guide-modal"><button className="modal-close" onClick={onClose}><X size={18}/></button><div className="modal-kicker">THE FIELD GUIDE</div><h2>How the auction <em>works.</em></h2><div className="guide-steps"><div><span>01</span><div><strong>Start with 100 TechCoins</strong><p>Every team receives the same virtual budget. No real money is involved.</p></div></div><div><span>02</span><div><strong>Bid on one project idea</strong><p>Each project has a minimum stack reserve. Your bid must leave enough credits to cover it.</p></div></div><div><span>03</span><div><strong>Pick your tech advantage</strong><p>Bid on starter kits, APIs, data, deployment, and optional resources.</p></div></div><div><span>04</span><div><strong>Only the lead can bid</strong><p>Everyone can follow the auction, but the backend only accepts bids from the registered team leader.</p></div></div><div><span>05</span><div><strong>Build a working MVP</strong><p>Use the resources wisely, ship the core flow, and demo your decisions.</p></div></div></div><button className="btn-primary modal-primary" onClick={onClose}>Got it <ArrowRight size={15}/></button></div></div>;
  const isProject = lot.type==='project'; const isLeading=lot.currentLeaderTeam?.id===team?.id; const nextBid=lot.currentBid ? lot.currentBid+5 : lot.openingBid; const suggested=Number(bidAmount[lot._id] || nextBid); const Icon=categoryIcon(lot.category);
  return <div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&onClose()}><div className="modal-card lot-modal"><button className="modal-close" onClick={onClose}><X size={18}/></button><div className="modal-topline"><span className="modal-kicker">LOT / {String(lot.order||'—').padStart(2,'0')} · {typeLabel[lot.type]?.toUpperCase()}</span><span className={`status-chip ${lot.status==='open'?'status-open':'status-closed'}`}><span/>{lot.status==='open'?'OPEN':'CLOSED'}</span></div><div className="modal-title-row"><div className="modal-project-icon"><Icon size={26}/></div><div><h2>{lot.title}</h2><div className="modal-tags"><span>{lot.category}</span>{lot.difficulty&&<span>{lot.difficulty}</span>}</div></div></div><p className="modal-description">{lot.description}</p>{isProject&&<><div className="modal-section"><h4>THE MVP CHECKLIST</h4><ul className="mvp-list">{(lot.mvp||[]).map((x,i)=><li key={x}><span>{String(i+1).padStart(2,'0')}</span>{x}</li>)}</ul></div><div className="modal-section"><h4>TECHNICAL FLOW</h4><div className="flow-box">{lot.flow}</div></div><div className="modal-section"><h4>WHAT JUDGES MAY PROBE</h4><div className="hard-part"><Sparkles size={16}/><p>{lot.hardPart}</p></div></div><div className="modal-section"><h4>DEMO SCENARIO</h4><p className="demo-script">{lot.demoScript}</p></div><div className="minimum-reserve-row"><div><span>MINIMUM STACK RESERVE</span><strong>{money(lot.minimumBuy)}</strong></div><p>Your bid must leave at least this much for the required technology packages.</p></div></>}{!isProject&&<><div className="modal-section"><h4>WHAT'S INCLUDED</h4><div className="flow-box">{lot.included || lot.description}</div></div></>}{lot.techItems?.length>0&&<div className="modal-section"><h4>RECOMMENDED TECH LOTS</h4><div className="tech-items-list">{lot.techItems.map(item=><div key={item.name}><div><strong>{item.name}</strong><span>{item.need==='Must'?'Required for MVP':'Optional extension'}</span></div><strong>{money(item.price)}</strong></div>)}</div></div>}
    <div className="bid-console"><div className="bid-console-current"><span>{lot.currentBid?'CURRENT HIGHEST BID':'OPENING BID'}</span><strong>{money(lot.currentBid||lot.openingBid)}</strong><small>{lot.currentLeaderTeam?`Leading team: ${lot.currentLeaderTeam.name}`:'No team has bid yet'}</small></div>{isAdmin ? <div className="admin-modal-actions">{lot.status==='open'?<button className="btn-primary" onClick={()=>{onAdminAction(`/api/admin/lots/${lot._id}/close`,`Close ${lot.title} at ${money(lot.currentBid)}?`);onClose()}}>Close lot <Check size={15}/></button>:<button className="btn-outline" onClick={()=>{onAdminAction(`/api/admin/lots/${lot._id}/reopen`,`Reopen ${lot.title}?`);onClose()}}>Reopen lot <RefreshCw size={15}/></button>}</div> : lot.status==='open' ? <div className="bid-console-action">{!isLeader?<div className="leader-only-note"><ShieldCheck size={16}/><span>Only your team lead can bid. You can still follow the auction here.</span></div>:<><label>YOUR BID <span>IN STEPS OF 5 TC</span><div className="bid-input-wrap"><input type="number" min={nextBid} step="5" value={bidAmount[lot._id] ?? nextBid} onChange={e=>setBidAmount(prev=>({...prev,[lot._id]:e.target.value}))}/><span>TC</span></div></label><button className="btn-primary modal-bid-btn" onClick={()=>onBid(lot)}>Place bid <ArrowUpRight size={15}/></button>{isProject&&<small className="bid-hint">Must keep {money(lot.minimumBuy)} reserved for your stack.</small>}</>}</div>:<div className="closed-notice"><Check size={15}/> Auction closed {lot.winningTeam?.name?`· Won by ${lot.winningTeam.name}`:''}</div>}</div><div className="modal-footer-note"><ShieldCheck size={13}/> Bids are validated server-side. The team budget cannot be overcommitted.</div></div></div>;
}

createRoot(document.getElementById('root')).render(<App/>);
