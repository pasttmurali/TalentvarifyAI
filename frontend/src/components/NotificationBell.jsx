import React, { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { apiRequest } from '../services/api';

function timeAgo(iso) {
  const seconds = Math.max(1, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86400)} d ago`;
}

/** Header bell: hiring updates (stage changes, interviews, tests, offers). Polls every 60 s. */
export default function NotificationBell() {
  const [data, setData] = useState({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  const load = () => apiRequest('/api/notifications').then(setData).catch(() => {});
  useEffect(() => {
    load();
    const timer = window.setInterval(load, 60000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const close = (event) => { if (ref.current && !ref.current.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next && data.unread) {
      try { await apiRequest('/api/notifications/read', { method: 'POST' }); } catch { /* ignore */ }
      setData((current) => ({ ...current, unread: 0 }));
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={toggle} aria-label={`Notifications${data.unread ? ` (${data.unread} new)` : ''}`} aria-expanded={open}
        className="relative flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-blue-50 hover:text-blue-700">
        <Bell size={18} />
        {data.unread > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{data.unread > 9 ? '9+' : data.unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-50 w-[min(360px,calc(100vw-24px))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl animate-fade-up">
          <p className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-900">Notifications</p>
          <ul className="max-h-96 overflow-y-auto">
            {data.items.map((item) => (
              <li key={item.id} className={`border-b border-slate-50 px-4 py-3 text-sm ${item.read ? '' : 'bg-blue-50/60'}`}>
                <p className="font-semibold text-slate-900">{item.title}</p>
                <p className="mt-0.5 text-slate-600">{item.body}</p>
                <p className="mt-1 text-xs text-slate-400">{timeAgo(item.created_at)}</p>
              </li>
            ))}
            {!data.items.length && <li className="px-4 py-8 text-center text-sm text-slate-400">No notifications yet.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
