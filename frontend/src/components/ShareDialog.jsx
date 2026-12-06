import React, { useState } from 'react';
import { Check, Code, Copy, ExternalLink, Linkedin, Mail, MessageCircle, Share2, X } from 'lucide-react';

/** Public address of a job (/jobs/<id>) or of a company's careers page (/careers/<recruiterId>). */
export function shareUrl(kind, id) {
  return `${window.location.origin}/${kind}/${encodeURIComponent(id)}`;
}

/**
 * Share a job or the whole careers page: copy the link, send it on WhatsApp / LinkedIn /
 * Facebook / X / email, or paste a ready-made "Apply" button into the company's own website.
 */
export default function ShareDialog({ title, subtitle, url, onClose }) {
  const [copied, setCopied] = useState('');
  const text = `${title} — apply on Talquev`;
  const button = `<a href="${url}" target="_blank" rel="noopener" style="display:inline-block;padding:12px 22px;border-radius:12px;background:#145C82;color:#fff;font:600 15px system-ui,sans-serif;text-decoration:none">Apply on Talquev</a>`;
  const copy = async (value, key) => {
    try { await navigator.clipboard.writeText(value); } catch {
      const area = document.createElement('textarea');           // older browsers
      area.value = value; document.body.appendChild(area); area.select();
      try { document.execCommand('copy'); } catch { /* ignore */ }
      area.remove();
    }
    setCopied(key); setTimeout(() => setCopied(''), 1800);
  };
  const enc = encodeURIComponent;
  const channels = [
    ['WhatsApp', MessageCircle, `https://wa.me/?text=${enc(`${text}\n${url}`)}`, 'text-emerald-700 hover:bg-emerald-50'],
    ['LinkedIn', Linkedin, `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`, 'text-sky-700 hover:bg-sky-50'],
    ['Facebook', Share2, `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`, 'text-blue-700 hover:bg-blue-50'],
    ['X', Share2, `https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(url)}`, 'text-slate-800 hover:bg-slate-100'],
    ['Email', Mail, `mailto:?subject=${enc(text)}&body=${enc(`${title}\n\nView the role and apply here: ${url}`)}`, 'text-indigo-700 hover:bg-indigo-50'],
  ];
  const nativeShare = typeof navigator !== 'undefined' && navigator.share;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Share" onClick={onClose}>
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-widest text-blue-700">Share link</p>
            <h3 className="mt-1 text-lg font-extrabold text-slate-900">{title}</h3>
            {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={18} /></button>
        </div>

        <div className="mt-5 flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-1.5 pl-3">
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-700" title={url}>{url}</span>
          <button type="button" onClick={() => copy(url, 'link')} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-sm font-bold text-white hover:bg-blue-700">
            {copied === 'link' ? <><Check size={15} /> Copied</> : <><Copy size={15} /> Copy link</>}
          </button>
        </div>
        <a href={url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:underline">
          <ExternalLink size={13} /> Preview what visitors see
        </a>

        <p className="mt-5 text-xs font-bold uppercase tracking-widest text-slate-500">Share on</p>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {channels.map(([name, Icon, href, tone]) => (
            <a key={name} href={href} target="_blank" rel="noopener noreferrer" className={`flex flex-col items-center gap-1 rounded-2xl border border-slate-200 px-2 py-3 text-xs font-bold ${tone}`}>
              <Icon size={18} /> {name}
            </a>
          ))}
          {nativeShare && (
            <button type="button" onClick={() => navigator.share({ title: text, url }).catch(() => {})} className="flex flex-col items-center gap-1 rounded-2xl border border-slate-200 px-2 py-3 text-xs font-bold text-slate-700 hover:bg-slate-50">
              <Share2 size={18} /> More
            </button>
          )}
        </div>

        <p className="mt-5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-slate-500"><Code size={14} /> Add to your company website</p>
        <p className="mt-1 text-xs leading-5 text-slate-500">Paste this into your careers page. It shows an "Apply on Talquev" button that opens this link.</p>
        <div className="mt-2 rounded-2xl border border-slate-200 bg-slate-950 p-3">
          <code className="block max-h-24 overflow-auto whitespace-pre-wrap break-all text-[11px] leading-5 text-slate-200">{button}</code>
        </div>
        <button type="button" onClick={() => copy(button, 'code')} className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50">
          {copied === 'code' ? <><Check size={15} /> Copied</> : <><Copy size={15} /> Copy button code</>}
        </button>
      </div>
    </div>
  );
}
