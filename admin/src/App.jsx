import React, { useEffect, useMemo, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useNavigate, useLocation } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  LayoutDashboard, ReceiptText, Users, ShieldCheck, UtensilsCrossed,
  Package, MessageSquareText, Star, Crown, LogOut, Menu, RefreshCw,
  Search, Plus, Trash2, CheckCircle2, XCircle, Eye, EyeOff, Moon, Sun,
  ArrowLeft, X,
  Languages, UserRound, Grid2X2, List, Edit3, Info, Camera, Bell, Wallet, QrCode, Printer
} from 'lucide-react';

const API = (import.meta.env.VITE_API_URL || (window.location.hostname === 'localhost' ? 'http://localhost:5000' : 'https://restaurant-management-app-wqmp.onrender.com')).replace(/\/$/, '');

const translations = {
  English: { Tables:'Tables', Dashboard:'Dashboard', Orders:'Orders', Customers:'Customers', Staff:'Staff', Menu:'Menu', Inventory:'Inventory', Support:'Support', Reviews:'Reviews', 'Super Admin':'Super Admin', 'Live operations':'Live operations', 'Sign out':'Sign out', 'Save changes':'Save changes', 'Profile updated successfully':'Profile updated successfully', 'Operations overview':'Operations overview', 'A live summary of today’s restaurant activity.':'A live summary of today’s restaurant activity.', Orders:'Orders', Revenue:'Revenue', Customers:'Customers', Staff:'Staff', Menu:'Menu', Inventory:'Inventory', Support:'Support', Reviews:'Reviews', 'Create and manage restaurant staff accounts.':'Create and manage restaurant staff accounts.' },
  Amharic: { Tables:'ጠረጴዛዎች', Dashboard:'ዳሽቦርድ', Orders:'ትዕዛዞች', Customers:'ደንበኞች', Staff:'ሰራተኞች', Menu:'ምናሌ', Inventory:'ክምችት', Support:'ድጋፍ', Reviews:'ግምገማዎች', 'Super Admin':'ከፍተኛ አስተዳዳሪ', 'Live operations':'ቀጥታ እንቅስቃሴ', 'Sign out':'ውጣ', 'Save changes':'ለውጦችን አስቀምጥ', 'Profile updated successfully':'መገለጫው በተሳካ ሁኔታ ተዘምኗል', 'Operations overview':'የአሠራር አጠቃላይ እይታ', 'A live summary of today’s restaurant activity.':'የዛሬው የምግብ ቤት እንቅስቃሴ አጠቃላይ እይታ።', Orders:'ትዕዛዞች', Customers:'ደንበኞች', Staff:'ሰራተኞች', Menu:'ምናሌ', Inventory:'ክምችት', Support:'ድጋፍ', Reviews:'ግምገማዎች', Revenue:'ገቢ', 'Create and manage restaurant staff accounts.':'የምግብ ቤት ሰራተኞችን ይፍጠሩ እና ያስተዳድሩ።' },
  'Afaan Oromo': { Tables:'Minjaalota', Dashboard:'Daashboordii', Orders:'Ajajawwan', Customers:'Maamiltoota', Staff:'Hojjettoota', Menu:'Baafata', Inventory:'Qabeenya', Support:'Gargaarsa', Reviews:'Yaada', 'Super Admin':'Bulchiinsa Olaanaa', 'Live operations':'Hojii kallattiin', 'Sign out':"Ba'i", 'Save changes':"Jijjiirama olkaa'i", 'Profile updated successfully':'Profaayiiliin milkaa’inaan haaromfame', 'Operations overview':'Ilaalcha hojii waliigalaa', 'A live summary of today’s restaurant activity.':'Ilaalcha hojii mana nyaataa har’aa kallattiin.', Orders:'Ajajawwan', Customers:'Maamiltoota', Staff:'Hojjettoota', Menu:'Baafata', Inventory:'Qabeenya', Support:'Gargaarsa', Reviews:'Yaada', Revenue:'Galii', 'Create and manage restaurant staff accounts.':'Akkaawuntii hojjettoota mana nyaataa uumaa fi bulchaa.' }
};

function t(language, text) { return translations[language]?.[text] || text; }
// Uploaded dish photos arrive as links relative to the backend
const imageUrl = value => (value?.startsWith('/') ? `${API}${value}` : value);

function notify(message, type = 'success') { window.dispatchEvent(new CustomEvent('mead-toast', { detail: { message, type } })); }

function getSession() {
  try { return JSON.parse(localStorage.getItem('mead_admin_session') || 'null'); }
  catch { return null; }
}

async function api(path, options = {}) {
  const session = getSession();
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: session?.token ? `Bearer ${session.token}` : '', ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) {
    localStorage.removeItem('mead_admin_session');
    window.location.assign('/login');
  }
  if (!response.ok) {
    const message = data.message || data.error || 'Request failed';
    if (options.method) notify(message, 'error');
    throw new Error(message);
  }
  return data;
}

function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventEvent?.();
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const data = await fetch(`${API}/api/auth/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password })
      }).then(async response => ({ ok: response.ok, data: await response.json() }));
      if (!data.ok) throw new Error(data.data.message || 'Login failed');
      if (!['admin', 'manager', 'superadmin'].includes(data.data.user.role)) throw new Error('This account cannot access the administration website');
      localStorage.setItem('mead_admin_session', JSON.stringify({ token: data.data.token, user: data.data.user }));
      navigate(data.data.user.role === 'superadmin' ? '/super-admin' : '/dashboard', { replace: true });
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  return <main className="login-shell">
    <section className="login-brand">
      <img className="brand-logo login-logo" src="/logo.png" alt="Lehem" />
      <p>LEHEM CAFFE AND RESTAURANT</p>
      <h1>Administration</h1>
      <span>Operations, service, and management in one workspace.</span>
    </section>
    <section className="login-panel">
      <form onSubmit={submit} className="login-form">
        <p className="eyebrow">SECURE ACCESS</p>
        <h2>Sign in to Lehem</h2>
        <label>Email address<input value={email} onChange={e => setEmail(e.target.value)} type="email" required placeholder="name@example.com" /></label>
        <label>Password<div className="password-field"><input value={password} onChange={e => setPassword(e.target.value)} type={showPassword ? 'text' : 'password'} required placeholder="Enter password" /><button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>
        {error && <div className="form-error">{error}</div>}
        <button className="primary-button" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button>
      </form>
    </section>
  </main>;
}

function Modal({ open, title, subtitle, onClose, children, size = '' }) {
  if (!open) return null;
  return <div className="modal-backdrop" role="dialog" aria-modal="true" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className={`modal ${size}`}><div className="modal-heading"><div><p className="eyebrow">LEHEM ADMINISTRATION</p><h2>{title}</h2>{subtitle && <span>{subtitle}</span>}</div><button onClick={onClose} aria-label="Close"><X size={18} /></button></div>{children}</div>
  </div>;
}

// Shows an "Are you sure?" dialog. Resolves to true only when the answer is Yes.
const askFirst = (message, danger = false) => new Promise(answer => window.dispatchEvent(new CustomEvent('mead-ask', { detail: { message, danger, answer } })));

function AskDialog() {
  const [ask, setAsk] = useState(null);
  const reply = value => { ask?.answer(value); setAsk(null); };
  useEffect(() => {
    const open = event => setAsk(current => { current?.answer(false); return event.detail; });
    window.addEventListener('mead-ask', open);
    return () => window.removeEventListener('mead-ask', open);
  }, []);
  useEffect(() => {
    if (!ask) return undefined;
    const close = event => event.key === 'Escape' && reply(false);
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [ask]);
  if (!ask) return null;
  return <div className="modal-backdrop" role="alertdialog" aria-modal="true" aria-label="Are you sure?" onMouseDown={e => e.target === e.currentTarget && reply(false)}>
    <div className={`modal ask-dialog ${ask.danger ? 'danger' : ''}`}><i>{ask.danger ? '!' : '?'}</i><h2>Are you sure?</h2><p>{ask.message}</p><div><button className="ask-no" onClick={() => reply(false)}>No</button><button className="ask-yes" autoFocus onClick={() => reply(true)}>Yes</button></div></div>
  </div>;
}

function ConfirmModal({ confirm, onCancel, onConfirm }) {
  if (!confirm) return null;
  return <div className="modal-backdrop" role="alertdialog" aria-modal="true" aria-label="Are you sure?" onMouseDown={e => e.target === e.currentTarget && onCancel()}>
    <div className="modal ask-dialog danger"><i>!</i><h2>Are you sure?</h2><p>Do you want to delete <strong>{confirm.name}</strong>? This cannot be undone.</p><div><button className="ask-no" onClick={onCancel}>No</button><button className="ask-yes" onClick={onConfirm}>Yes</button></div></div>
  </div>;
}

function Toast({ toast }) {
  if (!toast) return null;
  return <div className={`toast ${toast.type || 'success'}`}><CheckCircle2 size={18} /><span>{toast.message}</span></div>;
}

function useAdminPreferences() {
  const [theme, setTheme] = useState(() => localStorage.getItem('mead_theme') || 'light');
  const [language, setLanguage] = useState(() => localStorage.getItem('mead_language') || 'English');
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('mead_theme', theme); }, [theme]);
  useEffect(() => {
    localStorage.setItem('mead_language', language);
    document.documentElement.lang = language === 'Amharic' ? 'am' : language === 'Afaan Oromo' ? 'om' : 'en';
    document.documentElement.dataset.language = language;
  }, [language]);
  return { theme, setTheme, language, setLanguage };
}

// Messages from the cashier about missing money. Checked every 30 seconds.
function useOpenReports() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const check = () => api('/api/admin/reports/open-count').then(data => {
      const seen = Number(sessionStorage.getItem('mead_open_reports') || 0);
      if (data.count > seen) notify('The cashier reported missing money. See Revenue.', 'error');
      sessionStorage.setItem('mead_open_reports', data.count);
      setCount(data.count);
    }).catch(() => {});
    check();
    const timer = setInterval(check, 30000);
    window.addEventListener('mead-reports', check);
    return () => { clearInterval(timer); window.removeEventListener('mead-reports', check); };
  }, []);
  return count;
}

function beep() {
  try {
    const audio = new AudioContext();
    [0, .3].forEach(start => {
      const tone = audio.createOscillator(); const volume = audio.createGain();
      tone.frequency.value = 880; volume.gain.value = .25;
      tone.connect(volume).connect(audio.destination);
      tone.start(audio.currentTime + start); tone.stop(audio.currentTime + start + .18);
    });
    setTimeout(() => audio.close(), 1000);
  } catch { /* The message on the screen is still there */ }
}

// Tables that called a waiter and got no answer for 3 minutes. Beeps until someone answers.
function LateCalls() {
  const [calls, setCalls] = useState([]);
  const load = () => api('/api/calls').then(data => { const late = data.calls.filter(call => call.late); if (late.length) beep(); setCalls(late); }).catch(() => {});
  useEffect(() => { load(); const timer = setInterval(load, 10000); return () => clearInterval(timer); }, []);
  const accept = async call => {
    if (!await askFirst(`Will you take care of Table ${call.tableNumber}? The customer will see that you are coming.`)) return;
    await api(`/api/calls/${call.id}/accept`, { method: 'PUT' }).then(() => notify(`Table ${call.tableNumber} was told that you are coming`)).catch(() => {});
    load();
  };
  if (!calls.length) return null;
  return <div className="late-calls" role="alert">{calls.map(call => <div key={call.id}><Bell size={20} /><p><strong>Table {call.tableNumber} is waiting for a waiter</strong><span>No waiter answered for {Math.floor(call.waitingSeconds / 60)} minutes.</span></p><button className="primary-button compact" onClick={() => accept(call)}>I will handle it</button></div>)}</div>;
}

function Shell({ children }) {
  const session = getSession();
  const navigate = useNavigate();
  const [mobileNav, setMobileNav] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [toast, setToast] = useState(null);
  useEffect(() => {
    const showToast = event => { setToast(event.detail); setTimeout(() => setToast(null), 3200); };
    window.addEventListener('mead-toast', showToast);
    return () => window.removeEventListener('mead-toast', showToast);
  }, []);
  const { theme, setTheme, language, setLanguage } = useAdminPreferences();
  const openReports = useOpenReports();
  const [profile, setProfile] = useState(() => JSON.parse(localStorage.getItem('mead_profile') || 'null') || session?.user || {});
  const nav = useMemo(() => {
    const base = [
      ['Dashboard', '/dashboard', LayoutDashboard], ['Orders', '/orders', ReceiptText],
      ['Revenue', '/revenue', Wallet],
      ['Customers', '/users', Users], ['Staff', '/staff', ShieldCheck],
      ['Tables', '/tables', QrCode], ['Menu', '/menu', UtensilsCrossed], ['Inventory', '/inventory', Package],
      ['Support', '/support', MessageSquareText], ['Reviews', '/reviews', Star]
    ];
    if (session?.user?.role === 'superadmin') base.push(['Super Admin', '/super-admin', Crown]);
    return base;
  }, [session]);

  const logout = async () => { if (!await askFirst('Do you want to log out?', true)) return; localStorage.removeItem('mead_admin_session'); navigate('/login', { replace: true }); };
  const saveProfile = event => {
    event.preventDefault();
    localStorage.setItem('mead_profile', JSON.stringify(profile));
    localStorage.setItem('mead_profile_image', profile.image || '');
    setProfileOpen(false);
    notify(t(language, 'Profile updated successfully'));
  };
  const handleProfileImage = event => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setProfile(current => ({ ...current, image: reader.result }));
    reader.readAsDataURL(file);
  };

  return <div className="app-shell">
    <aside className={mobileNav ? 'sidebar open' : 'sidebar'}>
      <div className="side-brand"><img className="brand-logo sidebar-logo" src="/logo.png" alt="Lehem" /><div><strong>Lehem</strong><span>Administration</span></div></div>
      <nav>{nav.map(([label, path, Icon]) => <NavLink key={path} to={path} onClick={() => setMobileNav(false)}><Icon size={18} /><span>{t(language, label)}</span>{path === '/revenue' && openReports > 0 && <em className="nav-count">{openReports}</em>}</NavLink>)}</nav>
      <div className="side-user"><button className="side-profile-button" onClick={() => setProfileOpen(true)}><div className="avatar">{profile?.image ? <img src={profile.image} alt="" /> : session?.user?.name?.[0] || 'A'}</div><div><strong>{profile?.name || session?.user?.name || 'Admin'}</strong><span>{session?.user?.role || 'admin'}</span></div></button><button onClick={logout} title="Sign out"><LogOut size={17} /></button></div>
    </aside>
    <main className="main-area">
      <header className="topbar">
        <button className="menu-button" onClick={() => setMobileNav(v => !v)}><Menu size={20} /></button>
        <div className="topbar-actions">
          <button className="top-icon-button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} title="Toggle theme">{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button>
          <label className="language-select"><Languages size={16} /><select aria-label="Language" value={language} onChange={e => setLanguage(e.target.value)}><option>English</option><option>Amharic</option><option>Afaan Oromo</option></select></label>
          <button className="top-icon-button" title="Notifications"><Bell size={17} /></button>
          <button className="top-profile-button" onClick={() => setProfileOpen(true)}><span className="avatar small-avatar">{profile?.image ? <img src={profile.image} alt="" /> : ''}{profile?.name?.[0] || 'A'}</span><span>{profile?.name || 'Admin'}</span></button>
        </div>
      </header>
      <LateCalls />
      <div className="content">{children}</div>
    </main>
    <Modal open={profileOpen} title="My profile" subtitle="Update your account information." onClose={() => setProfileOpen(false)}><form className="profile-form" onSubmit={saveProfile}><div className="profile-photo"><div className="profile-avatar">{profile?.image ? <img src={profile.image} alt="Profile" /> : profile?.name?.[0] || 'A'}<label className="profile-camera" title="Change image"><Camera size={14} /><input type="file" accept="image/*" onChange={handleProfileImage} /></label></div></div><div className="form-grid"><label>Full name<input value={profile?.name || ''} onChange={e => setProfile({...profile, name:e.target.value})} /></label><label>Email address<input type="email" value={profile?.email || ''} onChange={e => setProfile({...profile, email:e.target.value})} /></label><label>Phone number<input value={profile?.phone || ''} onChange={e => setProfile({...profile, phone:e.target.value})} /></label><label>Role<input value={profile?.role || ''} disabled /></label></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setProfileOpen(false)}>Cancel</button><button className="primary-button compact">{t(language, 'Save changes')}</button></div></form></Modal>
    <Toast toast={toast} />
    <AskDialog />
  </div>;
}

function Page({ title, subtitle, action, children }) {
  const navigate = useNavigate();
  const language = localStorage.getItem('mead_language') || 'English';
  const location = useLocation();
  return <><div className="page-heading"><div className="page-heading-left">{location.pathname !== '/dashboard' && <button className="back-button" onClick={() => { if (window.history.length > 1) navigate(-1); else navigate('/dashboard'); }} title="Go back"><ArrowLeft size={18} /><span>Back</span></button>}<div className="page-heading-copy"><img className="brand-logo page-logo" src="/logo.png" alt="Lehem" /><div><p className="eyebrow">LEHEM OPERATIONS</p><h1>{t(language, title)}</h1>{subtitle && <p>{t(language, subtitle)}</p>}</div></div></div>{action}</div>{children}</>;
}

function Dashboard() {
  const [metrics, setMetrics] = useState(null); const [loading, setLoading] = useState(true);
  const load = async () => { setLoading(true); try { setMetrics(await api('/api/admin/metrics')); } catch {} finally { setLoading(false); } };
  useEffect(() => { load(); }, []);
  const cards = metrics ? [
    ['Revenue', `ETB ${Number(metrics.revenue || 0).toLocaleString()}`, 'ETB'],
    ["Today's cashier revenue", `ETB ${Number(metrics.cashierRevenue || 0).toLocaleString()}`, 'ETB'],
    ['Cashier receipts', metrics.cashierReceiptCount || 0, 'Today'],
    ['Active orders', metrics.activeOrders || 0, 'Orders'],
    ['Staff', metrics.totalStaff || 0, 'People'],
    ['Inventory', metrics.inventoryItems || 0, 'Items'],
    ['Menu', metrics.menuCount || 0, 'Dishes']
  ] : [];
  return <Page title="Operations overview" subtitle="A live summary of today’s restaurant activity." action={<button className="icon-button" onClick={load}><RefreshCw size={18} /></button>}>
    {loading ? <Loading /> : <>
      <section className="stat-grid">{cards.map(([label, value, unit]) => <article className="stat-card" key={label}><p>{label}</p><strong>{value}</strong><span>{unit}</span></article>)}</section>
      <section className="panel-grid"><article className="panel"><h3>Recent orders</h3><RecentOrders /></article><article className="panel"><h3>Restaurant status</h3><div className="status-list"><div><span>Kitchen</span><strong className="good">Online</strong></div><div><span>Payments</span><strong>Manual approval</strong></div><div><span>Delivery</span><strong>Local area</strong></div></div></article></section>
    </>}
  </Page>;
}

function Loading() { return <div className="loading-panel"><RefreshCw className="spin" size={20} /><span>Loading data...</span></div>; }

function RecentOrders() {
  const [orders, setOrders] = useState([]);
  useEffect(() => { api('/api/admin/orders').then(data => setOrders(Array.isArray(data) ? data.slice(0, 6) : [])).catch(() => setOrders([])); }, []);
  if (!orders.length) return <div className="empty">No recent orders.</div>;
  return <div className="recent-order-list">{orders.map((order, index) => <div className="recent-order-row" key={order._id}><span className="row-number">{String(index + 1).padStart(2, '0')}</span><div className="recent-order-main"><strong>ORD-{String(order._id).slice(-6).toUpperCase()}</strong><span>{order.serviceType === 'delivery' ? 'Delivery' : 'Dine-in'}</span></div><b>ETB {Number(order.totalAmount || 0).toFixed(2)}</b><em className={`status-badge status-${String(order.status || 'pending').toLowerCase().replace(/[^a-z]/g, '-')}`}>{order.status || 'Pending'}</em></div>)}</div>;
}

function OrdersPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [orders, setOrders] = useState([]); const [loading, setLoading] = useState(true); const [search, setSearch] = useState(''); const [detail, setDetail] = useState(null); const [view, setView] = useState(() => localStorage.getItem('mead_orders_view') || 'table');
  const load = () => { setLoading(true); api('/api/admin/orders').then(data => setOrders(Array.isArray(data) ? data : [])).catch(() => setOrders([])).finally(() => setLoading(false)); };
  useEffect(load, []);
  useEffect(() => {
    const orderId = new URLSearchParams(location.search).get('order');
    if (orderId && orders.length) {
      setDetail(orders.find(order => String(order._id) === orderId) || null);
    } else if (!orderId) {
      setDetail(null);
    }
  }, [location.search, orders]);
  const filtered = orders.filter(order => `${order._id} ${order.status} ${order.serviceType} ${order.paymentMethod}`.toLowerCase().includes(search.toLowerCase()));
  const setViewMode = mode => { setView(mode); localStorage.setItem('mead_orders_view', mode); };
  const openDetail = order => {
    setDetail(order);
    navigate(`${location.pathname}?order=${order._id}`, { replace: false });
  };
  const closeDetail = () => {
    setDetail(null);
    if (new URLSearchParams(location.search).has('order')) {
      navigate(location.pathname, { replace: true });
    }
  };
  const updateStatus = async (order, status) => {
    if (!await askFirst(`Do you want to change this order to ${status}?`, status === 'Cancelled')) return;
    await api(`/api/orders/${order._id}/status`, { method: 'PUT', body: JSON.stringify({ status }) });
    load();
    if (detail?._id === order._id) setDetail({ ...detail, status });
    notify(`Order status changed to ${status}`);
  };
  return <Page title="Orders" subtitle="Review and monitor every dine-in and delivery order." action={<div className="page-actions"><div className="view-toggle"><button className={view === 'table' ? 'active' : ''} onClick={() => setViewMode('table')} title="Table view"><List size={17} /></button><button className={view === 'cards' ? 'active' : ''} onClick={() => setViewMode('cards')} title="Card view"><Grid2X2 size={17} /></button></div><button className="icon-button" onClick={load}><RefreshCw size={18} /></button></div>}>
    <SearchBar value={search} onChange={setSearch} placeholder="Search orders" />
    {loading ? <Loading /> : view === 'table' ? <div className="data-table order-table"><TableHead columns={['No.', 'Order', 'Type', 'Payment', 'Status', 'Total', '']} />{filtered.map((order, index) => <div className="data-row" key={order._id}><span className="row-number soft">{String(index + 1).padStart(2, '0')}</span><b>ORD-{String(order._id).slice(-6).toUpperCase()}</b><span>{order.serviceType === 'delivery' ? 'Delivery' : 'Dine-in'}</span><span>{order.paymentMethod || 'cash'} · {order.paymentStatus || 'Pending'}</span><select className="status-select" value={order.status || 'Pending'} onChange={e => updateStatus(order, e.target.value)}><option>Pending</option><option>Confirmed</option><option>Preparing</option><option>Ready</option><option>Out for Delivery</option><option>Served</option><option>Cancelled</option></select><strong>ETB {Number(order.totalAmount || 0).toFixed(2)}</strong><button className="detail-button" onClick={() => openDetail(order)} title="View order details"><Info size={16} /><span>Details</span></button></div>)}</div> : <div className="order-card-grid">{filtered.map((order, index) => <article className="order-card" key={order._id}><header><span className="row-number soft">{String(index + 1).padStart(2, '0')}</span><b>ORD-{String(order._id).slice(-6).toUpperCase()}</b><em className={`status-badge status-${String(order.status || 'pending').toLowerCase().replace(/[^a-z]/g, '-')}`}>{order.status || 'Pending'}</em></header><div className="order-card-meta"><span>{order.serviceType === 'delivery' ? 'Delivery' : 'Dine-in'}</span><span>{order.paymentMethod || 'cash'}</span></div><div className="order-card-total"><span>Total</span><strong>ETB {Number(order.totalAmount || 0).toFixed(2)}</strong></div><div className="order-card-actions"><select className="status-select" value={order.status || 'Pending'} onChange={e => updateStatus(order, e.target.value)}><option>Pending</option><option>Confirmed</option><option>Preparing</option><option>Ready</option><option>Out for Delivery</option><option>Served</option><option>Cancelled</option></select><button className="detail-button" onClick={() => openDetail(order)}><Info size={16} />Details</button></div></article>)}</div>}
    <Modal open={Boolean(detail)} title="Order details" subtitle={detail ? `ORD-${String(detail._id).slice(-6).toUpperCase()}` : ''} onClose={closeDetail}>{detail && <div className="order-detail"><div className="detail-summary"><div><span>Service</span><strong>{detail.serviceType === 'delivery' ? 'Delivery' : 'Dine-in'}</strong></div><div><span>Payment</span><strong>{detail.paymentMethod || 'cash'} · {detail.paymentStatus || 'Pending'}</strong></div><div><span>Status</span><strong>{detail.status || 'Pending'}</strong></div><div><span>Total</span><strong>ETB {Number(detail.totalAmount || 0).toFixed(2)}</strong></div></div><h3>Items</h3><div className="detail-items">{(detail.orderItems || []).map((item, index) => <div key={index}><span>{item.quantity || 1}×</span><strong>{item.name || item.menuItem?.name || 'Menu item'}</strong><b>ETB {Number(item.unitPrice || 0).toFixed(2)}</b></div>)}</div>{detail.specialInstructions && <><h3>Notes</h3><p className="detail-note">{detail.specialInstructions}</p></>}<div className="detail-timeline"><div className="complete"><CheckCircle2 size={15} /><span>Order placed</span></div><div className={detail.status !== 'Pending' ? 'complete' : ''}><CheckCircle2 size={15} /><span>Payment</span></div><div className={['Preparing','Ready','Out for Delivery','Served'].includes(detail.status) ? 'complete' : ''}><CheckCircle2 size={15} /><span>Preparation</span></div><div className={['Ready','Out for Delivery','Served'].includes(detail.status) ? 'complete' : ''}><CheckCircle2 size={15} /><span>Ready</span></div></div></div>}</Modal>
  </Page>;
}

function SearchBar({ value, onChange, placeholder }) { return <div className="search-bar"><Search size={17} /><input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} /></div>; }
function TableHead({ columns }) { return <div className="table-head">{columns.map(column => <span key={column}>{column}</span>)}</div>; }

function UsersPage() {
  const [users, setUsers] = useState([]); const [loading, setLoading] = useState(true); const [search, setSearch] = useState(''); const [confirm, setConfirm] = useState(null); const [editOpen, setEditOpen] = useState(false); const [editing, setEditing] = useState(null); const [customerForm, setCustomerForm] = useState({ name:'', email:'', phone:'' });
  const load = () => { setLoading(true); api('/api/users').then(setUsers).catch(() => setUsers([])).finally(() => setLoading(false)); };
  useEffect(load, []);
  const toggle = async user => { if (!await askFirst(`Do you want to ${user.active ? 'deactivate' : 'activate'} ${user.name}?`, user.active)) return; await api(`/api/users/${user._id}`, { method: 'PUT', body: JSON.stringify({ active: !user.active }) }); notify('Customer status updated'); load(); };
  const toggleDelivery = async user => {
    if (!await askFirst(user.deliveryApproved ? `Do you want to stop delivery orders for ${user.name}?` : `Do you want to allow ${user.name} to order delivery?`, user.deliveryApproved)) return;
    try {
      await api(`/api/users/${user._id}`, { method: 'PUT', body: JSON.stringify({ deliveryApproved: !user.deliveryApproved }) });
      notify(user.deliveryApproved ? `${user.name} can no longer order delivery` : `${user.name} can now order delivery`);
      setUsers(list => list.map(item => item._id === user._id ? { ...item, deliveryApproved: !user.deliveryApproved } : item));
    } catch (error) { notify(error.message || 'Could not update delivery access', 'error'); }
  };
  const openEdit = user => { setEditing(user); setCustomerForm({ name:user.name||'', email:user.email||'', phone:user.phone||'' }); setEditOpen(true); };
  const saveEdit = async event => { event.preventDefault(); await api(`/api/users/${editing._id}`, { method:'PUT', body:JSON.stringify(customerForm) }); setEditOpen(false); setEditing(null); notify('Customer updated successfully'); load(); };
  const remove = async () => { await api(`/api/users/${confirm._id}`, { method: 'DELETE' }); setConfirm(null); notify('Customer deleted successfully'); load(); };
  const filtered = users.filter(user => user.role === 'customer').filter(user => `${user.name} ${user.email}`.toLowerCase().includes(search.toLowerCase()));
  return <Page title="Customers" subtitle="Manage customer accounts and account status." action={<button className="icon-button" onClick={load}><RefreshCw size={18} /></button>}><Modal open={editOpen} title="Edit customer" subtitle="Update customer account information." onClose={()=>setEditOpen(false)}><form className="profile-form" onSubmit={saveEdit}><div className="form-grid"><label>Full name<input required value={customerForm.name} onChange={e=>setCustomerForm({...customerForm,name:e.target.value})}/></label><label>Email address<input required type="email" value={customerForm.email} onChange={e=>setCustomerForm({...customerForm,email:e.target.value})}/></label><label>Phone number<input value={customerForm.phone} onChange={e=>setCustomerForm({...customerForm,phone:e.target.value})}/></label></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={()=>setEditOpen(false)}>Cancel</button><button className="primary-button compact">Save changes</button></div></form></Modal><SearchBar value={search} onChange={setSearch} placeholder="Search customers" />{loading ? <Loading /> : <div className="data-table customer-table"><TableHead columns={['No.', 'Customer', 'Email', 'Status', 'Delivery', 'Actions']} />{filtered.map((user, index) => <div className="data-row" key={user._id}><span className="row-number soft">{String(index + 1).padStart(2, '0')}</span><b>{user.name}</b><span>{user.email}</span><button className={`status-toggle ${user.active ? 'on' : ''}`} onClick={() => toggle(user)}><span></span><b>{user.active ? 'Active' : 'Inactive'}</b></button><button className={`status-toggle ${user.deliveryApproved ? 'on' : ''}`} onClick={() => toggleDelivery(user)} title="Allow or stop delivery orders"><span></span><b>{user.deliveryApproved ? 'Approved' : 'Not approved'}</b></button><div className="row-actions"><button onClick={() => openEdit(user)} title="Edit customer"><Edit3 size={16}/></button><button onClick={() => setConfirm({ _id:user._id, name:user.name })} title="Delete"><Trash2 size={17}/></button></div></div>)}</div>}<ConfirmModal confirm={confirm} onCancel={() => setConfirm(null)} onConfirm={remove}/></Page>;
}

function StaffPage() {
  const [staff, setStaff] = useState([]); const [loading, setLoading] = useState(true); const [search, setSearch] = useState(''); const [staffOpen, setStaffOpen] = useState(false); const [confirm, setConfirm] = useState(null); const [editing, setEditing] = useState(null); const [form, setForm] = useState({ name: '', email: '', role: 'waiter', phone: '', password: 'Staff123!', startTime: '08:00', endTime: '16:00' });
  const load = () => { setLoading(true); api('/api/staff').then(data => setStaff(data.staff || [])).catch(() => setStaff([])).finally(() => setLoading(false)); };
  useEffect(load, []);
  const create = async event => { event.preventDefault(); if (editing) await api(`/api/staff/${editing._id}`, { method:'PUT', body:JSON.stringify({ ...form, shift:`${form.startTime} - ${form.endTime}` }) }); else await api('/api/staff', { method: 'POST', body: JSON.stringify({ ...form, shift: `${form.startTime} - ${form.endTime}` }) }); setForm({ name: '', email: '', role: 'waiter', phone: '', password: 'Staff123!', startTime: '08:00', endTime: '16:00' }); setEditing(null); setStaffOpen(false); notify(editing ? 'Staff updated successfully' : 'Staff added successfully'); load(); };
  const toggle = async user => { if (!await askFirst(`Do you want to ${user.active ? 'deactivate' : 'activate'} ${user.name}?`, user.active)) return; await api(`/api/staff/${user._id}`, { method: 'PUT', body: JSON.stringify({ active: !user.active }) }); notify('Staff status updated'); load(); };
  const remove = async () => { await api(`/api/staff/${confirm._id}`, { method: 'DELETE' }); setConfirm(null); notify('Staff deleted successfully'); load(); };
  const filtered = staff.filter(user => `${user.name} ${user.email} ${user.role}`.toLowerCase().includes(search.toLowerCase()));
  return <Page title="Staff" subtitle="Create and manage restaurant staff accounts." action={<div className="page-actions"><button className="primary-button compact" onClick={() => { setEditing(null); setForm({ name:'', email:'', role:'waiter', phone:'', password:'Staff123!', startTime:'08:00', endTime:'16:00' }); setStaffOpen(true); }}><Plus size={16} /> Add staff</button><button className="icon-button" onClick={load}><RefreshCw size={18} /></button></div>}>
    <Modal open={staffOpen} title={editing ? 'Edit staff member' : 'Add staff member'} subtitle="Create a new restaurant staff account." onClose={() => setStaffOpen(false)}><form className="profile-form" onSubmit={create}><div className="form-grid"><label>Full name<input required value={form.name} onChange={e => setForm({...form,name:e.target.value})} placeholder="Staff name" /></label><label>Email address<input required type="email" value={form.email} onChange={e => setForm({...form,email:e.target.value})} placeholder="staff@example.com" /></label><label>Phone number<input value={form.phone} onChange={e => setForm({...form,phone:e.target.value})} placeholder="Phone number" /></label><label>Role<select value={form.role} onChange={e => setForm({...form,role:e.target.value})}><option value="waiter">Waiter</option><option value="kitchen">Chef / Kitchen</option><option value="driver">Delivery driver</option><option value="cashier">Cashier</option></select></label><label>Shift start<input type="time" value={form.startTime} onChange={e => setForm({...form,startTime:e.target.value})} /></label><label>Shift end<input type="time" value={form.endTime} onChange={e => setForm({...form,endTime:e.target.value})} /></label></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setStaffOpen(false)}>Cancel</button><button className="primary-button compact"><Plus size={16} /> Add staff</button></div></form></Modal>
    <SearchBar value={search} onChange={setSearch} placeholder="Search staff" />{loading ? <Loading /> : <div className="data-table staff-table"><TableHead columns={['No.', 'Name', 'Email', 'Role', 'Shift', 'Status', 'Actions']} />{filtered.map((user, index) => <div className="data-row" key={user._id}><span className="row-number soft">{String(index + 1).padStart(2, '0')}</span><b>{user.name}</b><span>{user.email}</span><span>{user.role}</span><span>{user.shift || '09:00 - 17:00'}</span><button className={`status-toggle ${user.active ? 'on' : ''}`} onClick={() => toggle(user)}><span></span><b>{user.active ? 'Active' : 'Inactive'}</b></button><div className="row-actions"><button onClick={() => { setEditing(user); const [startTime,endTime]=(user.shift||'09:00 - 17:00').split(' - ').map(value=>value.trim()); setForm({ name:user.name||'', email:user.email||'', role:user.role||'waiter', phone:user.phone||'', password:'', startTime:startTime||'09:00', endTime:endTime||'17:00' }); setStaffOpen(true); }} title="Edit staff"><Edit3 size={16}/></button><button onClick={() => setConfirm({ _id:user._id, name:user.name })}><Trash2 size={17}/></button></div></div>)}</div>}<ConfirmModal confirm={confirm} onCancel={() => setConfirm(null)} onConfirm={remove}/>
  </Page>;
}

function MenuPage() {
  const [items, setItems] = useState([]); const [loading, setLoading] = useState(true); const [search, setSearch] = useState(''); const [menuOpen, setMenuOpen] = useState(false); const [confirm, setConfirm] = useState(null); const [editing, setEditing] = useState(null); const [view, setView] = useState(() => localStorage.getItem('mead_menu_view') || 'grid');
  const [form, setForm] = useState({ name:'', description:'', price:'', category:'Lunch', style:'Traditional', image:'' });
  const load = () => { setLoading(true); api('/api/menu').then(setItems).catch(() => setItems([])).finally(() => setLoading(false)); };
  useEffect(load, []);
  const openCreate = () => { setEditing(null); setForm({ name:'', description:'', price:'', category:'Lunch', style:'Traditional', image:'' }); setMenuOpen(true); };
  const openEdit = item => { setEditing(item); setForm({ name:item.name||'', description:item.description||item.desc||'', price:String(item.price||0), category:item.category||'Lunch', style:item.style||'Modern', image:item.image||'' }); setMenuOpen(true); };
  const save = async event => { event.preventEvent?.(); event.preventDefault(); if (editing) await api(`/api/menu/${editing._id}`, { method:'PUT', body:JSON.stringify({...form, price:Number(form.price)}) }); else await api('/api/menu', { method:'POST', body:JSON.stringify({...form, price:Number(form.price)}) }); setMenuOpen(false); setEditing(null); notify(editing ? 'Dish updated successfully' : 'Dish added successfully'); load(); };
  const remove = async () => { await api(`/api/menu/${confirm._id}`, {method:'DELETE'}); setConfirm(null); notify('Dish deleted successfully'); load(); };
  const filtered = items.filter(item => `${item.name} ${item.category}`.toLowerCase().includes(search.toLowerCase()));
  const setViewMode = mode => { setView(mode); localStorage.setItem('mead_menu_view', mode); };
  const handleUpload = event => { const file = event.target.files?.[0]; if (!file) return; const reader = new FileReader(); reader.onload = () => setForm({...form, image:reader.result}); reader.readAsDataURL(file); };
  return <Page title="Menu" subtitle="Manage dishes, prices, categories, and images." action={<div className="page-actions"><button className="primary-button compact" onClick={openCreate}><Plus size={16}/> Add dish</button><div className="view-toggle"><button className={view === 'list' ? 'active' : ''} onClick={() => setViewMode('list')}><List size={17}/></button><button className={view === 'grid' ? 'active' : ''} onClick={() => setViewMode('grid')}><Grid2X2 size={17}/></button></div><button className="icon-button" onClick={load}><RefreshCw size={18}/></button></div>}>
    <Modal open={menuOpen} title={editing ? 'Edit dish' : 'Add dish'} subtitle="Use an image URL or upload an image from your device." onClose={() => setMenuOpen(false)}><form className="profile-form" onSubmit={save}><div className="dish-preview">{form.image ? <img src={imageUrl(form.image)} alt="Dish preview" /> : <UtensilsCrossed size={28}/>}</div><div className="form-grid"><label>Dish name<input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Dish name" /></label><label>Price (ETB)<input required type="number" value={form.price} onChange={e=>setForm({...form,price:e.target.value})} placeholder="0.00" /></label><label>Category<select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}><option>Breakfast</option><option>Lunch</option><option>Dinner</option><option>Fast Food</option><option>Drinks</option><option>Desserts</option></select></label><label>Style<select value={form.style} onChange={e=>setForm({...form,style:e.target.value})}><option>Traditional</option><option>Modern</option></select></label><label>Image URL<input value={form.image?.startsWith('data:') ? '' : form.image} onChange={e=>setForm({...form,image:e.target.value})} placeholder="https://..." /></label><label className="full-span">Description<textarea value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="Describe the dish" /></label><label className="full-span upload-label">Upload image<input type="file" accept="image/*" onChange={handleUpload} /></label></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={()=>setMenuOpen(false)}>Cancel</button><button className="primary-button compact">{editing?'Save changes':'Add dish'}</button></div></form></Modal>
    <SearchBar value={search} onChange={setSearch} placeholder="Search menu" />{loading?<Loading/>:<div className={view === 'grid' ? 'card-grid' : 'menu-list'}>{filtered.map(item=><article className="menu-card" key={item._id}><div className="menu-thumb" style={item.image?{backgroundImage:`url("${imageUrl(item.image)}")`}:undefined}>{!item.image&&<UtensilsCrossed/>}</div><div><p>{item.category}</p><h3>{item.name}</h3><span>{item.description}</span><footer><strong>ETB {Number(item.price||0).toFixed(2)}</strong><div><button onClick={()=>openEdit(item)} title="Edit dish"><Edit3 size={16}/></button><button onClick={()=>setConfirm({_id:item._id,name:item.name})} title="Delete dish"><Trash2 size={16}/></button></div></footer></div></article>)}</div>}<ConfirmModal confirm={confirm} onCancel={()=>setConfirm(null)} onConfirm={remove}/></Page>;
}

function InventoryPage() {
  const [items,setItems]=useState([]); const [loading,setLoading]=useState(true); const [form,setForm]=useState({name:'',quantity:'',unit:'pcs',supplier:''}); const [inventoryOpen,setInventoryOpen]=useState(false); const [editing,setEditing]=useState(null); const [confirm,setConfirm]=useState(null);
  const load=()=>{setLoading(true);api('/api/inventory').then(setItems).catch(()=>setItems([])).finally(()=>setLoading(false));}; useEffect(load,[]);
  const openCreate=()=>{setEditing(null);setForm({name:'',quantity:'',unit:'pcs',supplier:''});setInventoryOpen(true);};
  const openEdit=item=>{setEditing(item);setForm({name:item.ingredientName||'',quantity:String(item.quantity||0),unit:item.unit||'pcs',supplier:item.supplier||''});setInventoryOpen(true);};
  const save=async event=>{event.preventDefault();if(editing)await api(`/api/inventory/${editing._id}`,{method:'PUT',body:JSON.stringify({...form,quantity:Number(form.quantity)})});else await api('/api/inventory',{method:'POST',body:JSON.stringify({...form,quantity:Number(form.quantity)})});setInventoryOpen(false);setEditing(null);setForm({name:'',quantity:'',unit:'pcs',supplier:''});notify(editing?'Inventory updated successfully':'Inventory added successfully');load();};
  const remove=async()=>{await api(`/api/inventory/${confirm._id}`,{method:'DELETE'});setConfirm(null);notify('Inventory deleted successfully');load();};
  return <Page title="Inventory" subtitle="Track ingredients, quantities, units, and suppliers." action={<div className="page-actions"><button className="primary-button compact" onClick={openCreate}><Plus size={16}/> Add inventory</button><button className="icon-button" onClick={load}><RefreshCw size={18}/></button></div>}>
    <Modal open={inventoryOpen} title={editing?'Edit inventory item':'Add inventory item'} subtitle="Update stock information and supplier details." onClose={()=>setInventoryOpen(false)}><form className="profile-form" onSubmit={save}><div className="form-grid"><label>Ingredient name<input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Ingredient" /></label><label>Quantity<input required type="number" value={form.quantity} onChange={e=>setForm({...form,quantity:e.target.value})} /></label><label>Unit<select value={form.unit} onChange={e=>setForm({...form,unit:e.target.value})}><option value="pcs">Pieces</option><option value="kg">Kilograms</option><option value="g">Grams</option><option value="l">Litres</option><option value="pack">Packs</option></select></label><label>Supplier<input value={form.supplier} onChange={e=>setForm({...form,supplier:e.target.value})} placeholder="Supplier name" /></label></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={()=>setInventoryOpen(false)}>Cancel</button><button className="primary-button compact">{editing?'Save changes':'Add item'}</button></div></form></Modal>
    {loading?<Loading/>:<div className="data-table inventory-table"><TableHead columns={['No.','Ingredient','Quantity','Unit','Supplier','Actions']}/>{items.map((item,index)=><div className="data-row" key={item._id}><span className="row-number soft">{String(index+1).padStart(2,'0')}</span><b>{item.ingredientName}</b><strong>{item.quantity}</strong><span>{item.unit}</span><span>{item.supplier||'—'}</span><div className="row-actions"><button onClick={()=>openEdit(item)} title="Edit"><Edit3 size={16}/></button><button onClick={()=>setConfirm({_id:item._id,name:item.ingredientName})} title="Delete"><Trash2 size={16}/></button></div></div>)}</div>}<ConfirmModal confirm={confirm} onCancel={()=>setConfirm(null)} onConfirm={remove}/></Page>;
}

const money = value => `ETB ${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

function RevenuePage() {
  const [data, setData] = useState(null); const [loading, setLoading] = useState(true);
  const load = () => { setLoading(true); api('/api/admin/revenue').then(setData).catch(() => setData(null)).finally(() => setLoading(false)); };
  useEffect(load, []);
  const resolve = async report => {
    if (!await askFirst(`Is the ${money(report.expected - report.received)} missing from ${report.waiterName} settled?`)) return;
    await api(`/api/admin/reports/${report._id}`, { method: 'PUT', body: JSON.stringify({ status: 'Resolved' }) });
    notify('Report marked as resolved'); window.dispatchEvent(new Event('mead-reports')); load();
  };
  const cards = data ? [
    ['Total revenue', data.total, 'Confirmed by cashier'],
    ["Today's revenue", data.today, `${data.todayCount} receipts today`],
    ['With waiters', data.waiting, 'Not given to cashier yet'],
    ['Missing money', data.missing, 'Reported by cashier'],
    ['Served, not paid', data.unpaid, 'No money recorded']
  ] : [];
  return <Page title="Revenue" subtitle="Money confirmed by the cashier." action={<button className="icon-button" onClick={load}><RefreshCw size={18} /></button>}>
    {loading ? <Loading /> : !data ? <div className="empty">Could not load revenue.</div> : <>
      <section className="stat-grid">{cards.map(([label, value, unit]) => <article className="stat-card" key={label}><p>{label}</p><strong>{money(value)}</strong><span>{unit}</span></article>)}</section>
      {data.reports.length > 0 && <section className="revenue-section"><h3>Messages from cashier</h3><div className="ticket-list">{data.reports.map(report => <article className="ticket" key={report._id}><header><div><strong>{report.cashierName}</strong><span>{new Date(report.createdAt).toLocaleString()}</span></div><em>{report.status}</em></header><h3>{report.waiterName} is short {money(report.expected - report.received)}</h3><p>ORD-{String(report.order).slice(-6).toUpperCase()}: expected {money(report.expected)}, received {money(report.received)}.{report.note && ` "${report.note}"`}</p>{report.status === 'Open' && <button className="primary-button compact" onClick={() => resolve(report)}>Mark as resolved</button>}</article>)}</div></section>}
      <section className="revenue-section"><h3>Today by waiter</h3>{data.waiters.length ? <div className="data-table revenue-waiters"><TableHead columns={['Waiter', 'Collected', 'Confirmed', 'Waiting', 'Missing', 'Not paid']} />{data.waiters.map(waiter => <div className="data-row" key={waiter.id}><b>{waiter.name}</b><span>{money(waiter.collected)}</span><span>{money(waiter.confirmed)}</span><span>{money(waiter.waiting)}</span><span className={waiter.missing > 0 ? 'bad' : ''}>{money(waiter.missing)}</span><span>{money(waiter.unpaid)}</span></div>)}</div> : <div className="empty">No money collected today.</div>}</section>
      <section className="revenue-section"><h3>Cashier receipts</h3>{data.receipts.length ? <div className="data-table revenue-receipts"><TableHead columns={['Order', 'Food', 'Waiter', 'Cashier', 'Date', 'Received']} />{data.receipts.map(receipt => <div className="data-row" key={receipt.orderId}><b>ORD-{String(receipt.orderId).slice(-6).toUpperCase()}</b><span>{receipt.items}</span><span>{receipt.waiterName}</span><span>{receipt.cashierName}</span><span>{receipt.acceptedAt ? new Date(receipt.acceptedAt).toLocaleString() : ''}</span><b className={receipt.amount < receipt.expected ? 'bad' : ''}>{money(receipt.amount)}</b></div>)}</div> : <div className="empty">The cashier has not confirmed any money yet.</div>}</section>
    </>}
  </Page>;
}

// --- TABLES: every table has its own QR code, which opens the website and calls a waiter ---
const CUSTOMER_SITE = import.meta.env.VITE_CUSTOMER_URL || '';

// "lehem.com/menu" becomes "https://lehem.com". Returns '' when it is not a web address.
const siteAddress = value => {
  const typed = value.trim();
  if (!typed) return '';
  try {
    const url = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`);
    return url.hostname.includes('.') || url.hostname === 'localhost' ? url.origin : '';
  } catch { return ''; }
};

function TableCode({ site, table, size }) {
  return <QRCodeSVG value={`${site}/?table=${table.tableNumber}&code=${table.code}`} size={size} level="Q" marginSize={4} title={`QR code for table ${table.tableNumber}`} />;
}

function TablesPage() {
  const [tables, setTables] = useState([]); const [loading, setLoading] = useState(true);
  const [site, setSite] = useState(() => localStorage.getItem('mead_customer_site') || siteAddress(CUSTOMER_SITE)); const [typed, setTyped] = useState(site);
  const [addOpen, setAddOpen] = useState(false); const [busy, setBusy] = useState(false); const [form, setForm] = useState({ from: '', to: '', capacity: '4' });
  const [confirm, setConfirm] = useState(null); const [printing, setPrinting] = useState(null);
  const load = () => { setLoading(true); api('/api/tables/codes').then(data => setTables(data.tables || [])).catch(() => notify('Could not load the tables. Please refresh.', 'error')).finally(() => setLoading(false)); };
  useEffect(load, []);
  useEffect(() => {
    if (!printing) return undefined;
    const done = () => setPrinting(null);
    window.addEventListener('afterprint', done);
    const timer = setTimeout(() => window.print(), 100);
    return () => { clearTimeout(timer); window.removeEventListener('afterprint', done); };
  }, [printing]);

  const saveSite = event => {
    event.preventDefault();
    const address = siteAddress(typed);
    if (!address) return notify('Please enter a correct website address', 'error');
    localStorage.setItem('mead_customer_site', address);
    setSite(address); setTyped(address);
    return notify('Website address saved');
  };
  const openAdd = () => { const next = String(Math.max(0, ...tables.map(table => table.tableNumber)) + 1); setForm({ from: next, to: next, capacity: '4' }); setAddOpen(true); };
  const add = async event => {
    event.preventDefault();
    const from = Number(form.from); const to = Number(form.to);
    if (to < from) return notify('The last table must not be smaller than the first', 'error');
    if (to - from >= 100) return notify('Please add at most 100 tables at once', 'error');
    const existing = new Set(tables.map(table => table.tableNumber));
    const numbers = Array.from({ length: to - from + 1 }, (_, index) => from + index).filter(number => !existing.has(number));
    if (!numbers.length) return notify('These tables already exist', 'error');
    setBusy(true);
    try {
      for (const tableNumber of numbers) await api('/api/tables', { method: 'POST', body: JSON.stringify({ tableNumber, capacity: Number(form.capacity) }) });
      setAddOpen(false);
      notify(numbers.length === 1 ? `Table ${numbers[0]} added` : `${numbers.length} tables added`);
    } catch { /* api() has already shown the reason */ }
    setBusy(false);
    return load();
  };
  const remove = async () => { await api(`/api/tables/${confirm._id}`, { method: 'DELETE' }); setConfirm(null); notify('Table deleted successfully'); load(); };

  return <Page title="Tables" subtitle="Print a QR code for each table. Customers scan it to call a waiter." action={<div className="page-actions">{site && tables.length > 0 && <button className="primary-button compact" onClick={() => setPrinting(tables)}><Printer size={16} /> Print all</button>}<button className="primary-button compact" onClick={openAdd}><Plus size={16} /> Add tables</button><button className="icon-button" onClick={load} aria-label="Refresh"><RefreshCw size={18} /></button></div>}>
    <div className="tables-screen">
      <form className="site-form" onSubmit={saveSite}><label>Customer website address<input value={typed} onChange={e => setTyped(e.target.value)} placeholder="https://your-website.com" /></label><button className="primary-button compact">Save</button><p>{site ? <>The codes open <b>{site}</b>. If this address changes, print the codes again.</> : 'Enter the address customers use to open the website. The QR codes appear after you save it.'}</p></form>
      {loading ? <Loading /> : tables.length ? <div className="qr-grid">{tables.map(table => <article className="qr-card" key={table._id}>
        {site ? <TableCode site={site} table={table} size={150} /> : <div className="qr-missing"><QrCode size={40} /></div>}
        <h3>Table {table.tableNumber}</h3><span>{table.capacity} seats</span>
        <footer><button onClick={() => setPrinting([table])} disabled={!site}><Printer size={15} /> Print</button><button onClick={() => setConfirm({ _id: table._id, name: `Table ${table.tableNumber}` })} aria-label={`Delete table ${table.tableNumber}`}><Trash2 size={15} /></button></footer>
      </article>)}</div> : <div className="empty">No tables yet. Press "Add tables" to start.</div>}
    </div>
    {printing && <div className="qr-print">{printing.map(table => <section key={table._id}>
      <img src="/logo.png" alt="" /><strong>Lehem Caffe and Restaurant</strong><strong>ልሄም ካፈና ሬስቶራንት</strong>
      <TableCode site={site} table={table} size={230} />
      <h2>Table {table.tableNumber}</h2>
      <p>Scan to call the waiter</p><p>አስተናጋጁን ለመጥራት ስካን ያድርጉ</p><p>Keessummeessaa waamuuf iskaan godhaa</p>
    </section>)}</div>}
    <Modal open={addOpen} title="Add tables" subtitle="Add one table, or many at once." onClose={() => setAddOpen(false)}><form className="profile-form form-grid" onSubmit={add}>
      <label>First table number<input required type="number" min="1" max="9999" value={form.from} onChange={e => setForm({ ...form, from: e.target.value })} /></label>
      <label>Last table number<input required type="number" min="1" max="9999" value={form.to} onChange={e => setForm({ ...form, to: e.target.value })} /></label>
      <label>Seats at each table<input required type="number" min="1" max="100" value={form.capacity} onChange={e => setForm({ ...form, capacity: e.target.value })} /></label>
      <button className="primary-button" disabled={busy}>{busy ? 'Adding...' : 'Add'}</button>
    </form></Modal>
    <ConfirmModal confirm={confirm} onCancel={() => setConfirm(null)} onConfirm={remove} />
  </Page>;
}

function SupportPage() {
  const [tickets,setTickets]=useState([]); const [loading,setLoading]=useState(true); const [reply,setReply]=useState({});
  const load=()=>{setLoading(true);api('/api/support').then(data=>setTickets(data.tickets||data.messages||[])).catch(()=>setTickets([])).finally(()=>setLoading(false));};useEffect(load,[]);
  const respond=async ticket=>{await api(`/api/support/${ticket._id}/respond`,{method:'PUT',body:JSON.stringify({managerResponse:reply[ticket._id],status:'Resolved'})});notify('Support response sent successfully');load();};
  return <Page title="Support" subtitle="Respond to customer questions and service requests." action={<button className="icon-button" onClick={load}><RefreshCw size={18}/></button>}>{loading?<Loading/>:<div className="ticket-list">{tickets.map(ticket=><article className="ticket" key={ticket._id}><header><div><strong>{ticket.name||ticket.email}</strong><span>{ticket.email}</span></div><em>{ticket.status}</em></header><h3>{ticket.subject}</h3><p>{ticket.message}</p><textarea value={reply[ticket._id]||ticket.managerResponse||''} onChange={e=>setReply({...reply,[ticket._id]:e.target.value})} placeholder="Write a response"/><button className="primary-button compact" onClick={()=>respond(ticket)}>Send response</button></article>)}</div>}</Page>;
}

function ReviewsPage() {
  const [reviews,setReviews]=useState([]); const [loading,setLoading]=useState(true); const [confirm,setConfirm]=useState(null); const [view,setView]=useState(()=>localStorage.getItem('mead_reviews_view')||'grid'); const load=()=>{setLoading(true);api('/api/reviews').then(setReviews).catch(()=>setReviews([])).finally(()=>setLoading(false));};useEffect(load,[]);
  const remove=async()=>{await api(`/api/reviews/${confirm._id}`,{method:'DELETE'});setConfirm(null);notify('Review deleted successfully');load();};
  const setViewMode=mode=>{setView(mode);localStorage.setItem('mead_reviews_view',mode);};
  return <Page title="Reviews" subtitle="Moderate customer feedback and ratings." action={<div className="page-actions"><div className="view-toggle"><button className={view==='list'?'active':''} onClick={()=>setViewMode('list')}><List size={17}/></button><button className={view==='grid'?'active':''} onClick={()=>setViewMode('grid')}><Grid2X2 size={17}/></button></div><button className="icon-button" onClick={load}><RefreshCw size={18}/></button></div>}>{loading?<Loading/>:<div className={view==='grid'?'review-grid':'review-list'}>{reviews.map(review=><article className="review-card" key={review._id}><header><strong>{review.user?.name||review.user?.email||'Guest'}</strong><b>{'★'.repeat(review.rating||0)}</b></header><p>{review.comment||'No comment'}</p><footer><span>{review.menuItem?.name||'Menu item'}</span><button onClick={()=>setConfirm({_id:review._id,name:'this review'})}><Trash2 size={16}/></button></footer></article>)}</div>}<ConfirmModal confirm={confirm} onCancel={()=>setConfirm(null)} onConfirm={remove}/></Page>;
}

function SuperAdminPage() {
  const [admins,setAdmins]=useState([]); const [loading,setLoading]=useState(true); const [confirm,setConfirm]=useState(null); const [form,setForm]=useState({name:'',email:'',password:'Admin123!',role:'admin'});
  const load=()=>{setLoading(true);api('/api/staff').then(data=>setAdmins((data.staff||[]).filter(user=>['admin','superadmin','manager'].includes(user.role)))).catch(()=>setAdmins([])).finally(()=>setLoading(false));};useEffect(load,[]);
  const create=async event=>{event.preventDefault();await api('/api/staff',{method:'POST',body:JSON.stringify(form)});setForm({name:'',email:'',password:'Admin123!',role:'admin'});notify('Admin account added successfully');load();};
  const toggle=async admin=>{if(!await askFirst(`Do you want to ${admin.active?'deactivate':'activate'} ${admin.name}?`,admin.active))return;await api(`/api/staff/${admin._id}`,{method:'PUT',body:JSON.stringify({active:!admin.active})});notify('Admin status updated');load();};
  const remove=async()=>{await api(`/api/staff/${confirm._id}`,{method:'DELETE'});setConfirm(null);notify('Admin deleted successfully');load();};
  return <Page title="Super Admin" subtitle="Control admin accounts and system access." action={<button className="icon-button" onClick={load}><RefreshCw size={18}/></button>}><form className="quick-form" onSubmit={create}><input required placeholder="Full name" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/><input required type="email" placeholder="Email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/><input placeholder="Initial password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/><select value={form.role} onChange={e=>setForm({...form,role:e.target.value})}><option value="admin">Admin</option><option value="manager">Manager</option></select><button className="primary-button compact"><Plus size={16}/> Create account</button></form>{loading?<Loading/>:<div className="data-table admin-table"><TableHead columns={['Name','Email','Role','Status','Actions']}/>{admins.map(admin=><div className="data-row" key={admin._id}><b>{admin.name}</b><span>{admin.email}</span><span>{admin.role}</span><em className={admin.active?'good':'bad'}>{admin.active?'Active':'Inactive'}</em><div className="row-actions"><button onClick={()=>toggle(admin)} disabled={admin.role==='superadmin'}>{admin.active?<XCircle size={17}/>:<CheckCircle2 size={17}/>}</button><button onClick={()=>setConfirm({_id:admin._id,name:admin.name})} disabled={admin.role==='superadmin'}><Trash2 size={17}/></button></div></div>)}</div>}<ConfirmModal confirm={confirm} onCancel={()=>setConfirm(null)} onConfirm={remove}/></Page>;
}

function Protected({ children }) {
  const session = getSession();
  if (!session?.user || !['admin','manager','superadmin'].includes(session.user.role)) return <Navigate to="/login" replace />;
  return <Shell>{children}</Shell>;
}

export default function App() {
  return <Routes>
    <Route path="/login" element={<Login />} />
    <Route path="/dashboard" element={<Protected><Dashboard /></Protected>} />
    <Route path="/orders" element={<Protected><OrdersPage /></Protected>} />
    <Route path="/revenue" element={<Protected><RevenuePage /></Protected>} />
    <Route path="/users" element={<Protected><UsersPage /></Protected>} />
    <Route path="/staff" element={<Protected><StaffPage /></Protected>} />
    <Route path="/tables" element={<Protected><TablesPage /></Protected>} />
    <Route path="/menu" element={<Protected><MenuPage /></Protected>} />
    <Route path="/inventory" element={<Protected><InventoryPage /></Protected>} />
    <Route path="/support" element={<Protected><SupportPage /></Protected>} />
    <Route path="/reviews" element={<Protected><ReviewsPage /></Protected>} />
    <Route path="/super-admin" element={<Protected><SuperAdminPage /></Protected>} />
    <Route path="*" element={<Navigate to={getSession()?.user ? '/dashboard' : '/login'} replace />} />
  </Routes>;
}
