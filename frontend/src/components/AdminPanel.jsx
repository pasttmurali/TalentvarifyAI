import React, { useEffect, useState } from 'react';
import { Activity, Ban, KeyRound, Lock, RefreshCw, Search, ShieldAlert, ShieldCheck, Unlock, UserCog, Users } from 'lucide-react';
import { apiRequest, friendlyError } from '../services/api';

const TABS = [
  ['overview', 'Overview', ShieldCheck],
  ['users', 'Users & roles', Users],
  ['access', 'Access log', Activity],
  ['events', 'Security events', ShieldAlert],
  ['blocked', 'Blocked IPs', Ban],
];

const when = (value) => (value ? new Date(value).toLocaleString() : '—');

/** Administrator console: security overview, who accessed what, user roles and IP blocking. */
export default function AdminPanel() {
  const [tab, setTab] = useState('overview');
  const [data, setData] = useState({});
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [blockForm, setBlockForm] = useState({ ip: '', minutes: 60, reason: '' });

  const sources = {
    overview: '/api/admin/overview',
    users: `/api/admin/users?q=${encodeURIComponent(query)}`,
    access: `/api/admin/access-logs?limit=200&user=${encodeURIComponent(query)}`,
    events: '/api/admin/security-events?limit=200',
    blocked: '/api/admin/blocked-ips',
  };
  const load = async (name = tab) => {
    setBusy(true); setError('');
    try { const result = await apiRequest(sources[name]); setData((current) => ({ ...current, [name]: result })); }
    catch (err) { setError(friendlyError(err)); }
    finally { setBusy(false); }
  };
  useEffect(() => { load(tab); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (path, message, options = { method: 'POST' }) => {
    setError(''); setNotice('');
    try { await apiRequest(path, options); setNotice(message); load(tab); }
    catch (err) { setError(friendlyError(err)); }
  };

  const overview = data.overview || {};
  const cards = [
    ['Users', Object.values(overview.users || {}).reduce((a, b) => a + b, 0), Users, 'text-blue-700 bg-blue-50'],
    ['Active sessions', overview.active_sessions ?? '—', KeyRound, 'text-indigo-700 bg-indigo-50'],
    ['Requests (24 h)', overview.requests_24h ?? '—', Activity, 'text-emerald-700 bg-emerald-50'],
    ['Blocked attacks (24 h)', (overview.security_events_24h?.firewall_block || 0) + (overview.security_events_24h?.rate_limited || 0), ShieldAlert, 'text-red-700 bg-red-50'],
    ['Locked accounts', overview.locked_users ?? '—', Lock, 'text-amber-700 bg-amber-50'],
    ['Blocked IPs', overview.blocked_ips ?? '—', Ban, 'text-slate-700 bg-slate-100'],
  ];

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-blue-600">Administrator</p>
          <h1 className="text-2xl font-extrabold text-slate-900">Security console</h1>
          <p className="mt-1 text-sm text-slate-500">Who accessed what, blocked attacks, user roles and access control.</p>
        </div>
        <button type="button" onClick={() => load(tab)} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
          <RefreshCw size={15} className={busy ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      <nav className="no-scrollbar flex gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1" aria-label="Admin sections">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} type="button" onClick={() => setTab(id)} aria-current={tab === id ? 'page' : undefined}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${tab === id ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'}`}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </nav>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p>}
      {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">{notice}</p>}

      {(tab === 'users' || tab === 'access') && (
        <form onSubmit={(e) => { e.preventDefault(); load(tab); }} className="flex gap-2">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tab === 'users' ? 'Search by name or email' : 'Filter by user email or id'}
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100" />
          </div>
          <button type="submit" className="rounded-xl bg-slate-900 px-4 text-sm font-bold text-white">Search</button>
        </form>
      )}

      {tab === 'overview' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map(([label, value, Icon, tone]) => (
            <div key={label} className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <span className={`flex h-12 w-12 items-center justify-center rounded-xl ${tone}`}><Icon size={22} /></span>
              <div><p className="text-2xl font-extrabold text-slate-900">{value}</p><p className="text-sm text-slate-500">{label}</p></div>
            </div>
          ))}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:col-span-2 lg:col-span-3">
            <p className="font-bold text-slate-900">Users by role</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {Object.entries(overview.users || {}).map(([role, count]) => <span key={role} className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold capitalize text-slate-700">{role}: {count}</span>)}
              <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-700">Admins: {overview.admins ?? 0}</span>
              <span className="rounded-full bg-red-50 px-3 py-1 text-sm font-semibold text-red-700">Disabled: {overview.disabled_users ?? 0}</span>
            </div>
          </div>
        </div>
      )}

      {tab === 'users' && (
        <Table head={['User', 'Role', 'Status', 'Last sign-in', 'Actions']} rows={(data.users || []).map((u) => [
          <div key="u"><p className="font-semibold text-slate-900">{u.name || '—'}</p><p className="text-xs text-slate-500">{u.email}</p></div>,
          <span key="r" className="capitalize">{u.role}{u.isAdmin && <span className="ml-1.5 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700">admin</span>}</span>,
          u.disabled ? <Badge key="s" tone="red">Disabled</Badge> : u.lockedUntil && new Date(u.lockedUntil) > new Date() ? <Badge key="s" tone="amber">Locked</Badge> : <Badge key="s" tone="green">Active</Badge>,
          when(u.lastLoginAt),
          <div key="a" className="flex flex-wrap gap-1.5">
            {u.disabled
              ? <Small onClick={() => act(`/api/admin/users/${u.id}/enable`, `${u.email} enabled.`)}>Enable</Small>
              : <Small danger onClick={() => window.confirm(`Disable ${u.email}? They will be signed out.`) && act(`/api/admin/users/${u.id}/disable`, `${u.email} disabled.`)}>Disable</Small>}
            {u.lockedUntil && <Small onClick={() => act(`/api/admin/users/${u.id}/unlock`, `${u.email} unlocked.`)}><Unlock size={12} /> Unlock</Small>}
            <Small onClick={() => act(`/api/admin/users/${u.id}/revoke-sessions`, `${u.email} signed out everywhere.`)}>Sign out all</Small>
            <Small onClick={() => window.confirm(`${u.isAdmin ? 'Remove' : 'Grant'} admin access for ${u.email}?`) && act(`/api/admin/users/${u.id}/admin`, 'Role updated.', { method: 'POST', body: JSON.stringify({ isAdmin: !u.isAdmin }) })}><UserCog size={12} /> {u.isAdmin ? 'Remove admin' : 'Make admin'}</Small>
          </div>,
        ])} />
      )}

      {tab === 'access' && (
        <Table head={['Time', 'User', 'Request', 'Result', 'IP']} rows={(data.access || []).map((l) => [
          when(l.created_at),
          <div key="u"><p className="font-semibold text-slate-900">{l.email}</p><p className="text-xs capitalize text-slate-500">{l.role}{l.is_admin ? ' · admin' : ''}</p></div>,
          <code key="p" className="text-xs">{l.method} {l.path}</code>,
          <Badge key="s" tone={l.status < 400 ? 'green' : l.status < 500 ? 'amber' : 'red'}>{l.status}</Badge>,
          <span key="i" className="text-xs">{l.ip}</span>,
        ])} />
      )}

      {tab === 'events' && (
        <Table head={['Time', 'Type', 'Reason', 'Request', 'IP / user']} rows={(data.events || []).map((e) => [
          when(e.created_at),
          <Badge key="t" tone={e.type === 'admin_action' ? 'blue' : e.type === 'account_locked' ? 'amber' : 'red'}>{e.type.replace('_', ' ')}</Badge>,
          <span key="r">{e.reason}{e.target ? `: ${e.target}` : ''}</span>,
          e.path ? <code key="p" className="text-xs">{e.method} {e.path}</code> : '—',
          <span key="i" className="text-xs">{e.ip || e.email || e.user_id || '—'}</span>,
        ])} />
      )}

      {tab === 'blocked' && (
        <div className="space-y-4">
          <form onSubmit={(e) => { e.preventDefault(); act('/api/admin/blocked-ips', `${blockForm.ip} blocked.`, { method: 'POST', body: JSON.stringify({ ...blockForm, minutes: Number(blockForm.minutes) }) }); }}
            className="grid gap-2 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-[1fr_120px_1fr_auto]">
            <input required value={blockForm.ip} onChange={(e) => setBlockForm({ ...blockForm, ip: e.target.value })} placeholder="IP address" className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            <input type="number" min="1" value={blockForm.minutes} onChange={(e) => setBlockForm({ ...blockForm, minutes: e.target.value })} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" aria-label="Minutes" />
            <input value={blockForm.reason} onChange={(e) => setBlockForm({ ...blockForm, reason: e.target.value })} placeholder="Reason (optional)" className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            <button type="submit" className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700">Block IP</button>
          </form>
          <Table head={['IP', 'Reason', 'Blocked until', '']} rows={(data.blocked || []).map((b) => [
            <code key="i">{b.ip}</code>, b.reason || '—', when(b.until),
            <Small key="a" onClick={() => act(`/api/admin/blocked-ips/${encodeURIComponent(b.ip)}`, `${b.ip} unblocked.`, { method: 'DELETE' })}>Unblock</Small>,
          ])} />
        </div>
      )}
    </section>
  );
}

function Table({ head, rows }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500"><tr>{head.map((h) => <th key={h} className="px-4 py-3 font-bold">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((cells, i) => <tr key={i} className="border-t border-slate-100 align-top hover:bg-slate-50/60">{cells.map((c, j) => <td key={j} className="px-4 py-3 text-slate-600">{c}</td>)}</tr>)}
          {!rows.length && <tr><td colSpan={head.length} className="px-4 py-10 text-center text-slate-400">Nothing to show.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function Badge({ tone, children }) {
  const tones = { green: 'bg-emerald-50 text-emerald-700', amber: 'bg-amber-50 text-amber-700', red: 'bg-red-50 text-red-700', blue: 'bg-blue-50 text-blue-700' };
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${tones[tone] || tones.blue}`}>{children}</span>;
}

function Small({ children, onClick, danger }) {
  return <button type="button" onClick={onClick} className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold ${danger ? 'border-red-200 text-red-600 hover:bg-red-50' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>{children}</button>;
}
