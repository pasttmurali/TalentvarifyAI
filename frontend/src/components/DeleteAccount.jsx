import React, { useState } from 'react';
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
import { friendlyError } from '../services/api';

/**
 * "Danger zone": permanently delete the signed-in account and all of its data.
 * The user must type DELETE to confirm.
 */
export default function DeleteAccount({ role, onDelete }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const items = role === 'recruiter'
    ? ['Your account and company profile', 'All jobs you posted', 'All applications to your jobs, with tests, interviews, offers and scores', 'Job images and notifications']
    : ['Your account and profile', 'Your CV, skills, experience, education and projects', 'GitHub, LinkedIn and portfolio evidence', 'All your applications, test results, interviews and offers', 'Your profile photo and notifications'];

  const submit = async () => {
    setBusy(true); setError('');
    try { await onDelete(confirm); }
    catch (e) { setError(friendlyError(e) || 'Could not delete the account.'); setBusy(false); }
  };

  return (
    <section className="rounded-3xl border border-red-200 bg-red-50/40 p-5 sm:p-7">
      <h3 className="flex items-center gap-2 text-lg font-bold text-red-700"><AlertTriangle size={20} /> Delete account</h3>
      <p className="mt-1 text-sm text-slate-600">Permanently delete your account and all of your data. This cannot be undone.</p>
      <button type="button" onClick={() => { setOpen(true); setConfirm(''); setError(''); }} className="mt-4 flex items-center gap-2 rounded-xl border border-red-300 bg-white px-4 py-2.5 text-sm font-bold text-red-600 hover:bg-red-50">
        <Trash2 size={16} /> Delete my account
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-labelledby="delete-account-title" onClick={() => !busy && setOpen(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600"><Trash2 size={22} /></span>
            <h4 id="delete-account-title" className="mt-4 text-lg font-bold text-slate-900">Delete your account permanently?</h4>
            <p className="mt-2 text-sm text-slate-600">This will permanently delete:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{items.map((item) => <li key={item}>{item}</li>)}</ul>
            <p className="mt-3 text-sm font-semibold text-red-700">This cannot be undone.</p>
            <label className="mt-4 block text-sm font-semibold text-slate-700" htmlFor="delete-confirm">Type <strong>DELETE</strong> to confirm</label>
            <input id="delete-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm" placeholder="DELETE" />
            {error && <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
              <button type="button" disabled={busy || confirm.trim() !== 'DELETE'} onClick={submit} className="flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50">
                {busy && <Loader2 size={16} className="animate-spin" />} Delete permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
