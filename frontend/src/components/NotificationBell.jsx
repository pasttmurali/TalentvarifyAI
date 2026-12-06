import React, { useEffect, useRef, useState } from 'react';
import { Bell, Video, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { apiRequest } from '../services/api';

function timeAgo(iso) {
  const seconds = Math.max(1, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86400)} d ago`;
}

/** Header bell: hiring updates (stage changes, interviews, tests, offers). Polls every 30 s and pops up new alerts. */
export default function NotificationBell({ onOpenApplication }) {
  const [data, setData] = useState({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState([]);       // pop-up alerts for notifications that just arrived
  const ref = useRef(null);
  const seen = useRef(null);

  const load = () => apiRequest('/api/notifications').then((result) => {
    setData(result);
    const ids = new Set(result.items.map((item) => item.id));
    if (seen.current) {
      // Pop up only new unread notifications (not the ones that existed when the page opened)
      const fresh = result.items.filter((item) => !item.read && !seen.current.has(item.id));
      if (fresh.length) setToasts((current) => [...fresh.slice(0, 3), ...current].slice(0, 3));
    }
    seen.current = ids;
  }).catch(() => {});
  useEffect(() => {
    load();
    const timer = window.setInterval(load, 30000);  // every 30 s so interview reminders show promptly
    return () => window.clearInterval(timer);
  }, []);
  // Clicking a notification about an application opens that application's tracking view
  const openItem = (item) => {
    if (!item.application_id || !onOpenApplication) return;
    onOpenApplication(item.application_id);
    setOpen(false);
    dismiss(item.id);
  };
  const dismiss = (id) => setToasts((current) => current.filter((toast) => toast.id !== id));
  const linkIn = (text) => (String(text || '').match(/https?:\/\/\S+/) || [])[0];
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
      {/* Pop-up alerts (e.g. "Interview starts in 15 minutes") */}
      {toasts.length > 0 && createPortal(
        <div className="fixed right-4 top-20 z-[60] flex w-[min(380px,calc(100vw-32px))] flex-col gap-2" role="status" aria-live="polite">
          {toasts.map((toast) => {
            const link = linkIn(toast.body);
            const urgent = /interview/i.test(toast.title);
            return (
              <div key={toast.id} className={`animate-fade-up rounded-2xl border bg-white p-4 shadow-2xl ${urgent ? 'border-blue-300 ring-4 ring-blue-100' : 'border-slate-200'}`}>
                <div className="flex items-start gap-3">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${urgent ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-700'}`}>{urgent ? <Video size={17} /> : <Bell size={17} />}</span>
                  <div className={`min-w-0 flex-1 text-sm ${toast.application_id && onOpenApplication ? 'cursor-pointer' : ''}`} onClick={() => openItem(toast)}>
                    <p className="font-bold text-slate-900">{toast.title}</p>
                    <p className="mt-0.5 text-slate-600">{toast.body}</p>
                    {link && <a href={link} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">Join meeting</a>}
                  </div>
                  <button type="button" onClick={() => dismiss(toast.id)} aria-label="Dismiss" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"><X size={16} /></button>
                </div>
              </div>
            );
          })}
        </div>,
        document.body,
      )}
      <button type="button" onClick={toggle} aria-label={`Notifications${data.unread ? ` (${data.unread} new)` : ''}`} aria-expanded={open}
        className="relative flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-blue-50 hover:text-blue-700">
        <Bell size={18} />
        {data.unread > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{data.unread > 9 ? '9+' : data.unread}</span>}
      </button>
      {open && (
        // Phones: fixed full-width panel under the header (the bell is not at the screen edge, so an
        // anchored panel would be cut off). Larger screens: dropdown anchored to the bell.
        <div className="fixed inset-x-3 top-[72px] z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl animate-fade-up sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[360px]">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-bold text-slate-900">Notifications</p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close notifications" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 sm:hidden"><X size={18} /></button>
          </div>
          <ul className="max-h-[min(24rem,calc(100dvh-140px))] overflow-y-auto overscroll-contain">
            {data.items.map((item) => (
              <li key={item.id} className={`border-b border-slate-50 text-sm ${item.read ? '' : 'bg-blue-50/60'}`}>
                {(() => {
                  const body = <>
                    <p className="font-semibold text-slate-900">{item.title}</p>
                    <p className="mt-0.5 break-words text-slate-600 [overflow-wrap:anywhere]">{item.body}</p>
                    <p className="mt-1 flex items-center justify-between text-xs text-slate-400">{timeAgo(item.created_at)}
                      {item.application_id && onOpenApplication && <span className="font-bold text-blue-700">View progress →</span>}</p>
                  </>;
                  return item.application_id && onOpenApplication
                    ? <button type="button" onClick={() => openItem(item)} className="block w-full px-4 py-3 text-left hover:bg-blue-50">{body}</button>
                    : <div className="px-4 py-3">{body}</div>;
                })()}
              </li>
            ))}
            {!data.items.length && <li className="px-4 py-8 text-center text-sm text-slate-400">No notifications yet.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
