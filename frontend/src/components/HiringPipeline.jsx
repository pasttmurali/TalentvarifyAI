import React, { useEffect, useState } from 'react';
import {
  ArrowLeft, ArrowRight, CalendarClock, CheckCircle2, ClipboardList, FileSignature, GripVertical, Loader2,
  MessageCircle, Plus, Scale, Settings2, Sparkles, Trash2, Video, X, XCircle,
} from 'lucide-react';
import { apiRequest, friendlyError } from '../services/api';
import FairnessReport from './FairnessReport';

const REJECTED = 'Rejected';

export function Modal({ title, onClose, children, wide = false }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className={`max-h-[92dvh] w-full overflow-y-auto rounded-2xl bg-white shadow-2xl ${wide ? 'max-w-3xl' : 'max-w-lg'}`} onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
          <h3 className="font-bold text-slate-900">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X size={19} /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

const inputClass = 'w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm';

/** Run one request per item, a few at a time, so 100 candidates do not flood the server. */
async function inBatches(items, worker, onProgress, size = 6) {
  let ok = 0; const failed = [];
  for (let i = 0; i < items.length; i += size) {
    const results = await Promise.allSettled(items.slice(i, i + size).map(worker));
    results.forEach((res, k) => { if (res.status === 'fulfilled') ok += 1; else failed.push(items[i + k]); });
    onProgress?.(Math.min(items.length, i + size));
  }
  return { ok, failed };
}

// Free Jitsi Meet room: works instantly in the browser, no account or API key needed.
// The random part makes the room name hard to guess.
function jitsiLink(card) {
  const random = (window.crypto?.randomUUID?.() || `${Date.now()}${Math.random()}`).replace(/[^a-z0-9]/gi, '').slice(0, 12);
  const name = String(card?.name || 'candidate').replace(/[^a-z0-9]/gi, '').slice(0, 16) || 'candidate';
  return `https://meet.jit.si/Talquev-${name}-${random}`;
}

export function ScheduleForm({ card, cards, stages, token, onDone }) {
  const targets = cards?.length ? cards : [card];
  const many = targets.length > 1;
  const [mode, setMode] = useState('group');   // group = everyone same time & link; slots = one after another
  const [progress, setProgress] = useState(0);
  card = card || targets[0];
  const [form, setForm] = useState({ stage: stages.includes(card.stage) ? card.stage : stages.find((s) => /interview/i.test(s)) || card.stage, date: '', time: '10:00', duration_minutes: 45, meeting_link: '', interviewer: '', notes: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (!form.date) return setError('Choose a date.');
    setSaving(true); setError('');
    try {
      const start = new Date(`${form.date}T${form.time || '10:00'}`);
      const minutes = Number(form.duration_minutes) || 45;
      const { ok, failed } = await inBatches(targets, (target) => {
        const index = targets.indexOf(target);
        const when = mode === 'slots' ? new Date(start.getTime() + index * minutes * 60000) : start;
        // Separate slots get their own meeting room unless the recruiter typed a link
        const link = mode === 'slots' && many && !form.meeting_link ? jitsiLink(target) : form.meeting_link;
        return apiRequest(`/api/applications/${target.id}/schedule`, { method: 'POST', body: JSON.stringify({ ...form, meeting_link: link, scheduled_at: when.toISOString() }) });
      }, setProgress);
      if (failed.length) setError(`${failed.length} could not be scheduled: ${failed.map((f) => f.name).join(', ')}`);
      if (ok) onDone(many ? `${ok} interview${ok > 1 ? 's' : ''} scheduled${mode === 'group' ? ' at the same time' : ' one after another'}. Candidates were notified.` : 'Interview scheduled and the candidate was notified.');
    } catch (err) { setError(friendlyError(err)); } finally { setSaving(false); }
  };
  return (
    <form onSubmit={submit} className="grid gap-3 text-sm">
      {many && (
        <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3">
          <p className="font-bold text-slate-800">{targets.length} candidates selected</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setMode('group')} className={`rounded-xl border px-3 py-2 text-left text-xs ${mode === 'group' ? 'border-blue-400 bg-white font-bold text-blue-800' : 'border-slate-200 text-slate-600'}`}>Same time<br /><span className="font-normal">Group interview, one meeting link</span></button>
            <button type="button" onClick={() => setMode('slots')} className={`rounded-xl border px-3 py-2 text-left text-xs ${mode === 'slots' ? 'border-blue-400 bg-white font-bold text-blue-800' : 'border-slate-200 text-slate-600'}`}>One after another<br /><span className="font-normal">Back-to-back slots of the duration below</span></button>
          </div>
        </div>
      )}
      <label className="font-semibold text-slate-700">Round<select value={form.stage} onChange={set('stage')} className={`${inputClass} mt-1`}>{stages.map((s) => <option key={s}>{s}</option>)}</select></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="font-semibold text-slate-700">Date<input type="date" value={form.date} onChange={set('date')} className={`${inputClass} mt-1`} /></label>
        <label className="font-semibold text-slate-700">Time (your local time)<input type="time" value={form.time} onChange={set('time')} className={`${inputClass} mt-1`} /></label>
      </div>
      <label className="font-semibold text-slate-700">Duration (minutes)<input type="number" min="15" max="240" value={form.duration_minutes} onChange={set('duration_minutes')} className={`${inputClass} mt-1`} /></label>
      <div>
        <label className="font-semibold text-slate-700" htmlFor="meeting-link">Meeting link</label>
        <div className="mt-1 flex gap-2">
          <input id="meeting-link" value={form.meeting_link} onChange={set('meeting_link')} placeholder="https://meet.google.com/... or click Create link" className={inputClass} />
          <button type="button" onClick={() => setForm({ ...form, meeting_link: jitsiLink(card) })} className="shrink-0 rounded-xl bg-blue-600 px-3 text-xs font-bold text-white" title="Create a free Jitsi Meet video link instantly (no account needed)">Create link</button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">Or open and paste:</span>
          <a href="https://meet.google.com/new" target="_blank" rel="noopener noreferrer" className="rounded-full border border-slate-200 px-3 py-1 font-bold text-slate-700 hover:bg-slate-50">Google Meet ↗</a>
          <a href="https://zoom.us/meeting/schedule" target="_blank" rel="noopener noreferrer" className="rounded-full border border-slate-200 px-3 py-1 font-bold text-slate-700 hover:bg-slate-50">Zoom ↗</a>
          <a href="https://teams.microsoft.com/l/meeting/new" target="_blank" rel="noopener noreferrer" className="rounded-full border border-slate-200 px-3 py-1 font-bold text-slate-700 hover:bg-slate-50">Teams ↗</a>
        </div>
        <p className="mt-1 text-[11px] text-slate-400">"Create link" makes a free Jitsi Meet room instantly. For Google Meet or Zoom, open the button, copy the meeting link and paste it above.</p>
      </div>
      <label className="font-semibold text-slate-700">Interviewer<input value={form.interviewer} onChange={set('interviewer')} placeholder="e.g. Tech Lead" className={`${inputClass} mt-1`} /></label>
      <label className="font-semibold text-slate-700">Notes for the candidate<textarea value={form.notes} onChange={set('notes')} rows={3} className={`${inputClass} mt-1`} placeholder="What to prepare, who will join..." /></label>
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">{error}</p>}
      <button disabled={saving} className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 font-bold text-white disabled:opacity-60">{saving ? <Loader2 size={17} className="animate-spin" /> : <CalendarClock size={17} />} {saving && many ? `Scheduling ${progress}/${targets.length}...` : many ? `Schedule ${targets.length} & notify` : 'Schedule & notify'}</button>
    </form>
  );
}

export function OfferForm({ card, job, onDone }) {
  const [form, setForm] = useState({ position: job?.title || '', salary: '', currency: 'LKR', start_date: '', expires_on: '', notes: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setSaving(true); setError('');
    try {
      await apiRequest(`/api/applications/${card.id}/offer`, { method: 'POST', body: JSON.stringify(form) });
      onDone('Offer sent. The candidate can accept or decline it from their dashboard.');
    } catch (err) { setError(friendlyError(err)); } finally { setSaving(false); }
  };
  return (
    <form onSubmit={submit} className="grid gap-3 text-sm">
      <label className="font-semibold text-slate-700">Position<input value={form.position} onChange={set('position')} className={`${inputClass} mt-1`} /></label>
      <div className="grid grid-cols-[1fr_100px] gap-3">
        <label className="font-semibold text-slate-700">Monthly salary<input value={form.salary} onChange={set('salary')} placeholder="250,000" className={`${inputClass} mt-1`} /></label>
        <label className="font-semibold text-slate-700">Currency<input value={form.currency} onChange={set('currency')} className={`${inputClass} mt-1`} /></label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="font-semibold text-slate-700">Start date<input type="date" value={form.start_date} onChange={set('start_date')} className={`${inputClass} mt-1`} /></label>
        <label className="font-semibold text-slate-700">Respond by<input type="date" value={form.expires_on} onChange={set('expires_on')} className={`${inputClass} mt-1`} /></label>
      </div>
      <label className="font-semibold text-slate-700">Benefits / notes<textarea value={form.notes} onChange={set('notes')} rows={4} className={`${inputClass} mt-1`} placeholder="Benefits, probation, working hours..." /></label>
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">{error}</p>}
      <button disabled={saving} className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 font-bold text-white disabled:opacity-60">{saving ? <Loader2 size={17} className="animate-spin" /> : <FileSignature size={17} />} Send offer</button>
    </form>
  );
}

export function InterviewQuestions({ card }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    apiRequest(`/api/applications/${card.id}/interview-questions`, { method: 'POST' }).then(setData).catch((e) => setError(friendlyError(e)));
  }, [card.id]);
  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!data) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" /> Preparing questions from this candidate's evidence...</p>;
  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">{data.source === 'ai' ? 'Generated by AI from' : 'Built from'} the candidate's unverified claims, skill gaps and projects.</p>
      {data.questions.map((q, i) => (
        <div key={i} className="rounded-xl border border-slate-200 p-3">
          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold uppercase text-blue-700">{q.category || 'Question'}</span>
          <p className="mt-2 font-semibold text-slate-900">{i + 1}. {q.question}</p>
          {q.purpose && <p className="mt-1 text-xs text-slate-500">Why: {q.purpose}</p>}
        </div>
      ))}
      <p className="text-xs text-slate-400">Record the interview result in the candidate's scorecard (Applications → Review) so it counts toward the Structured Interview score.</p>
    </div>
  );
}

function StageSettings({ data, jobId, onSaved }) {
  const [stages, setStages] = useState(data.stages);
  const [auto, setAuto] = useState(data.auto_advance_score ?? '');
  const [newStage, setNewStage] = useState('');
  const [msg, setMsg] = useState('');
  const move = (index, dir) => {
    const next = [...stages]; const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]]; setStages(next);
  };
  const save = async () => {
    try {
      await apiRequest(`/api/jobs/${jobId}/pipeline`, { method: 'PUT', body: JSON.stringify({ stages, auto_advance_score: auto === '' ? null : Number(auto) }) });
      setMsg('Saved.'); onSaved();
    } catch (err) { setMsg(friendlyError(err)); }
  };
  const presets = {
    'Full-time (WSO2 style)': ['Applied', 'Screening', 'Online Assessment', 'Technical Interview', 'Architecture Interview', 'HR Interview', 'Offer', 'Hired'],
    Internship: ['Applied', 'Screening', 'Online Assessment', 'Interview', 'Offer', 'Hired'],
    'Non-technical': ['Applied', 'Screening', 'Interview', 'HR Interview', 'Offer', 'Hired'],
  };
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div>
        <h4 className="font-bold text-slate-900">Hiring rounds</h4>
        <p className="mt-1 text-xs text-slate-500">Stages with "Assessment"/"Test" open the online test, "Interview" stages can be scheduled, "Offer" and "Hired" are used for offers.</p>
        <div className="mt-3 flex flex-wrap gap-2">{Object.entries(presets).map(([name, list]) => <button key={name} type="button" onClick={() => setStages(list)} className="rounded-full border border-blue-200 px-3 py-1 text-xs font-bold text-blue-700 hover:bg-blue-50">{name}</button>)}</div>
        <ol className="mt-4 space-y-2">
          {stages.map((stage, index) => (
            <li key={stage} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">{index + 1}</span>
              <span className="flex-1 font-semibold">{stage}</span>
              <button type="button" onClick={() => move(index, -1)} aria-label="Move up" className="rounded p-1 text-slate-400 hover:bg-slate-100"><ArrowLeft size={14} className="rotate-90" /></button>
              <button type="button" onClick={() => move(index, 1)} aria-label="Move down" className="rounded p-1 text-slate-400 hover:bg-slate-100"><ArrowRight size={14} className="rotate-90" /></button>
              <button type="button" onClick={() => setStages(stages.filter((s) => s !== stage))} aria-label={`Remove ${stage}`} className="rounded p-1 text-red-400 hover:bg-red-50"><Trash2 size={14} /></button>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex gap-2">
          <input value={newStage} onChange={(e) => setNewStage(e.target.value)} placeholder="Add a round, e.g. System Design Interview" className={inputClass} />
          <button type="button" onClick={() => { const n = newStage.trim(); if (n && !stages.includes(n)) setStages([...stages.slice(0, -2), n, ...stages.slice(-2)]); setNewStage(''); }} className="rounded-xl bg-slate-900 px-3 text-white" aria-label="Add round"><Plus size={18} /></button>
        </div>
      </div>
      <div>
        <h4 className="font-bold text-slate-900">Auto-shortlist rule</h4>
        <p className="mt-1 text-xs text-slate-500">Candidates whose official match score is at or above this value skip manual screening and go straight to the next round. Leave empty to screen everyone manually.</p>
        <label className="mt-3 block text-sm font-semibold text-slate-700">Minimum match score (0–100)
          <input type="number" min="0" max="100" value={auto} onChange={(e) => setAuto(e.target.value)} placeholder="e.g. 70" className={`${inputClass} mt-1`} />
        </label>
        <button type="button" onClick={save} className="mt-6 w-full rounded-xl bg-blue-600 px-4 py-3 font-bold text-white">Save pipeline</button>
        {msg && <p className="mt-2 text-sm font-semibold text-blue-700">{msg}</p>}
      </div>
    </div>
  );
}

export function AssessmentBuilder({ data, jobId, onSaved }) {
  const [questions, setQuestions] = useState(data.assessment?.questions || []);
  const [duration, setDuration] = useState(data.assessment?.duration_minutes || 30);
  const [passMark, setPassMark] = useState(data.assessment?.pass_mark || 60);
  const [perCandidate, setPerCandidate] = useState(data.assessment?.questions_per_candidate || '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [genCount, setGenCount] = useState(10);
  const [drafts, setDrafts] = useState([]);          // generated questions waiting for the recruiter to pick
  const [picked, setPicked] = useState({});           // draft index -> kept?
  const savedCount = data.assessment?.questions?.length || 0;
  const [dirty, setDirty] = useState(false);
  const pickedCount = drafts.filter((_, i) => picked[i]).length;
  const update = (i, patch) => { setDirty(true); setQuestions(questions.map((q, idx) => (idx === i ? { ...q, ...patch } : q))); };
  const generate = async () => {
    setBusy(true); setMsg('');
    try {
      const count = Math.max(1, Math.min(20, Number(genCount) || 10));
      const result = await apiRequest(`/api/jobs/${jobId}/assessment/generate`, { method: 'POST', body: JSON.stringify({ count }) });
      setDrafts(result.questions);
      setPicked(Object.fromEntries(result.questions.map((_, i) => [i, true])));
      setMsg(`${result.questions.length} ${result.source === 'ai' ? 'AI job-specific' : 'question-bank (AI unavailable)'} questions generated. Untick the ones you don't want, then add them to the test.`);
    } catch (err) { setMsg(friendlyError(err)); } finally { setBusy(false); }
  };
  const save = async () => {
    try {
      await apiRequest(`/api/jobs/${jobId}/assessment`, { method: 'PUT', body: JSON.stringify({ questions, duration_minutes: Number(duration), pass_mark: Number(passMark), questions_per_candidate: Number(perCandidate) || 0 }) });
      setDirty(false);
      setMsg('Online test saved. Candidates at this step can now take it.'); onSaved();
    } catch (err) { setMsg(friendlyError(err)); }
  };
  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-semibold text-slate-700">Time limit (min)<input type="number" min="5" max="180" value={duration} onChange={(e) => setDuration(e.target.value)} className={`${inputClass} mt-1 w-28`} /></label>
        <label className="text-sm font-semibold text-slate-700">Pass mark (%)<input type="number" min="0" max="100" value={passMark} onChange={(e) => setPassMark(e.target.value)} className={`${inputClass} mt-1 w-28`} /></label>
        <label className="text-sm font-semibold text-slate-700" title="Each candidate gets this many random questions from the list. Leave empty to give everyone all questions.">Questions per candidate<input type="number" min="1" max={questions.length || 1} value={perCandidate} onChange={(e) => setPerCandidate(e.target.value)} placeholder="All" className={`${inputClass} mt-1 w-28`} /></label>
        <label className="text-sm font-semibold text-slate-700">How many to generate?<input type="number" min="1" max="20" value={genCount} onChange={(e) => setGenCount(e.target.value)} className={`${inputClass} mt-1 w-28`} /></label>
        <button type="button" onClick={generate} disabled={busy} className="flex items-center gap-2 rounded-xl border border-blue-200 px-4 py-2.5 text-sm font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-60">{busy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />} {busy ? 'Generating...' : `Generate ${Math.max(1, Math.min(20, Number(genCount) || 10))} questions`}</button>
        <button type="button" onClick={() => { setDirty(true); setQuestions([...questions, { question: '', options: ['', '', '', ''], answer_index: 0, topic: 'General' }]); }} className="flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"><Plus size={16} /> Add question</button>
      </div>
      {msg && <p className="mt-3 text-sm font-semibold text-blue-700">{msg}</p>}
      <p className={`mt-3 rounded-xl px-3 py-2 text-xs font-bold ${savedCount && !dirty ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
        {savedCount && !dirty ? `Test is live: candidates can take it (${savedCount} questions saved).` : savedCount ? 'You have unsaved changes. Candidates still get the last saved test until you save.' : 'Not published yet: candidates can take the test only after you save it.'}
      </p>
      {drafts.length > 0 && (
        <div className="mt-4 rounded-2xl border-2 border-blue-200 bg-blue-50/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-slate-800">Generated questions: pick the ones to use ({pickedCount}/{drafts.length} selected)</p>
            <div className="flex gap-2 text-xs font-bold">
              <button type="button" onClick={() => setPicked(Object.fromEntries(drafts.map((_, i) => [i, true])))} className="rounded-lg px-2 py-1 text-blue-700 hover:bg-blue-100">Select all</button>
              <button type="button" onClick={() => setPicked({})} className="rounded-lg px-2 py-1 text-slate-600 hover:bg-slate-100">Clear</button>
            </div>
          </div>
          <div className="mt-3 max-h-[28rem] space-y-2 overflow-y-auto pr-1">
            {drafts.map((q, i) => (
              <label key={q.id || i} className={`flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-3 text-sm ${picked[i] ? 'border-blue-300' : 'border-slate-200 opacity-60'}`}>
                <input type="checkbox" checked={Boolean(picked[i])} onChange={(e) => setPicked({ ...picked, [i]: e.target.checked })} className="mt-1" />
                <span className="min-w-0">
                  <span className="font-semibold text-slate-800">{q.question}</span>
                  <span className="mt-1 block text-xs text-slate-500">{q.options.map((o, oi) => (oi === q.answer_index ? `✓ ${o}` : o)).join('  ·  ')}</span>
                  <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">{q.topic || 'General'}</span>
                </span>
              </label>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => { setDrafts([]); setPicked({}); setMsg(''); }} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50">Discard</button>
            <button type="button" disabled={!pickedCount} onClick={() => {
              setQuestions([...questions, ...drafts.filter((_, i) => picked[i])]);
              setDrafts([]); setPicked({}); setDirty(true);
              setMsg(`${pickedCount} question${pickedCount > 1 ? 's' : ''} added. Edit if needed, then save the test.`);
            }} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Add {pickedCount} selected to test</button>
          </div>
        </div>
      )}
      <p className="mt-3 rounded-xl border border-blue-100 bg-blue-50/60 px-3 py-2 text-xs text-slate-600">
        Anti-cheating: every candidate gets the questions and answer options in a random order{Number(perCandidate) > 0 ? ` and ${perCandidate} random questions out of ${questions.length}` : ''}. Leaving the test tab, switching windows and copy/paste attempts are recorded and shown with the score. Tip: add more questions than you ask (for example 30 in the list, 10 per candidate) so candidates get different tests.
      </p>
      <div className="mt-4 space-y-4">
        {questions.map((q, i) => (
          <div key={q.id || i} className="rounded-xl border border-slate-200 p-4">
            <div className="flex items-start gap-2">
              <span className="mt-2 text-sm font-bold text-slate-400">{i + 1}.</span>
              <textarea value={q.question} onChange={(e) => update(i, { question: e.target.value })} rows={2} placeholder="Question" className={inputClass} />
              <button type="button" onClick={() => { setDirty(true); setQuestions(questions.filter((_, idx) => idx !== i)); }} aria-label="Delete question" className="rounded p-2 text-red-400 hover:bg-red-50"><Trash2 size={16} /></button>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {q.options.map((option, oi) => (
                <label key={oi} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${q.answer_index === oi ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200'}`}>
                  <input type="radio" name={`answer-${i}`} checked={q.answer_index === oi} onChange={() => update(i, { answer_index: oi })} aria-label={`Mark option ${oi + 1} correct`} />
                  <input value={option} onChange={(e) => update(i, { options: q.options.map((o, idx) => (idx === oi ? e.target.value : o)) })} placeholder={`Option ${oi + 1}`} className="w-full bg-transparent outline-none" />
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-400">Select the radio button next to the correct answer. Topic: {q.topic || 'General'}</p>
          </div>
        ))}
        {!questions.length && <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">No questions yet. Generate or add questions for this job's online test.</p>}
      </div>
      {questions.length > 0 && <button type="button" onClick={save} className="mt-5 w-full rounded-xl bg-blue-600 px-4 py-3 font-bold text-white">{dirty || !savedCount ? 'Save & publish' : 'Saved'} online test ({questions.length} questions)</button>}
    </div>
  );
}

/**
 * Recruiter hiring pipeline for one job: Kanban board, round settings and online test builder.
 */
export default function HiringPipeline({ jobId, onClose }) {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('board');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState(null); // { type, card }
  const [dragId, setDragId] = useState(null);
  const [selected, setSelected] = useState({});        // card id -> true (bulk actions)
  const [bulkStage, setBulkStage] = useState('');
  const [bulkBusy, setBulkBusy] = useState('');
  const selectedCards = data ? data.cards.filter((c) => selected[c.id]) : [];
  const toggle = (id) => setSelected((cur) => { const next = { ...cur }; if (next[id]) delete next[id]; else next[id] = true; return next; });
  const toggleColumn = (cards, on) => setSelected((cur) => { const next = { ...cur }; cards.forEach((c) => { if (on) next[c.id] = true; else delete next[c.id]; }); return next; });
  const bulkMove = async (stage, note = '') => {
    const targets = selectedCards.filter((c) => c.stage !== stage);
    if (!stage || !targets.length) return;
    setError(''); setBulkBusy(`Moving 0/${targets.length}...`);
    const { ok, failed } = await inBatches(targets,
      (card) => apiRequest(`/api/applications/${card.id}/stage`, { method: 'POST', body: JSON.stringify({ stage, note }) }),
      (n) => setBulkBusy(`Moving ${n}/${targets.length}...`));
    setBulkBusy('');
    setSelected({});
    if (ok) setNotice(`${ok} candidate${ok > 1 ? 's' : ''} moved to ${stage}. They were notified.`);
    if (failed.length) setError(`${failed.length} could not be moved: ${failed.map((f) => f.name).join(', ')}`);
    load();
  };

  const load = () => apiRequest(`/api/jobs/${jobId}/pipeline`).then(setData).catch((e) => setError(friendlyError(e)));
  useEffect(() => { load(); }, [jobId]);

  const moveCard = async (card, stage, note = '') => {
    if (!stage || stage === card.stage) return;
    setData((current) => ({ ...current, cards: current.cards.map((c) => (c.id === card.id ? { ...c, stage } : c)) }));
    try {
      await apiRequest(`/api/applications/${card.id}/stage`, { method: 'POST', body: JSON.stringify({ stage, note }) });
      setNotice(`${card.name} moved to ${stage}. The candidate was notified.`);
    } catch (err) { setError(friendlyError(err)); }
    load();
  };

  const done = (message) => { setDialog(null); setSelected({}); setNotice(message); load(); };
  const columns = data ? [...data.stages, REJECTED] : [];

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-50" role="dialog" aria-modal="true" aria-label="Hiring pipeline">
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <button type="button" onClick={onClose} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"><ArrowLeft size={16} /> Back</button>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-700">Hiring pipeline</p>
          <h2 className="truncate text-lg font-extrabold text-slate-900">{data?.job?.title || 'Loading...'}</h2>
        </div>
        <nav className="flex gap-1 rounded-full bg-slate-100 p-1">
          {[['board', 'Board', ClipboardList], ['settings', 'Rounds & rules', Settings2], ['test', 'Online test', CheckCircle2], ['fairness', 'Fairness', Scale]].map(([key, label, Icon]) => (
            <button key={key} type="button" onClick={() => setTab(key)} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold ${tab === key ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}><Icon size={15} /><span className="hidden sm:inline">{label}</span></button>
          ))}
        </nav>
      </header>

      {(notice || error) && (
        <div className={`mx-4 mt-3 flex items-center justify-between rounded-xl border px-4 py-2 text-sm sm:mx-6 ${error ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
          <span>{error || notice}</span>
          <button type="button" onClick={() => { setError(''); setNotice(''); }} aria-label="Dismiss"><X size={16} /></button>
        </div>
      )}

      <main className="flex-1 overflow-auto p-4 sm:p-6">
        {!data && !error && <p className="flex items-center gap-2 text-slate-500"><Loader2 className="animate-spin" size={18} /> Loading pipeline...</p>}

        {data && tab === 'board' && (
          <div className="flex min-h-full gap-4 pb-4">
            {columns.map((stage) => {
              const cards = data.cards.filter((c) => c.stage === stage);
              const rejected = stage === REJECTED;
              return (
                <section
                  key={stage}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => { const card = data.cards.find((c) => c.id === dragId); if (card) moveCard(card, stage); setDragId(null); }}
                  className={`flex w-72 shrink-0 flex-col rounded-2xl border p-3 ${rejected ? 'border-red-100 bg-red-50/50' : 'border-slate-200 bg-slate-100/70'}`}
                >
                  <h3 className="mb-3 flex items-center justify-between gap-2 px-1 text-sm font-extrabold text-slate-800">
                    <label className="flex min-w-0 items-center gap-2">
                      {cards.length > 0 && <input type="checkbox" aria-label={`Select all in ${stage}`} title="Select all" checked={cards.every((c) => selected[c.id])} onChange={(e) => toggleColumn(cards, e.target.checked)} className="h-4 w-4 accent-blue-600" />}
                      <span className="truncate">{stage}</span>
                    </label><span className={`rounded-full px-2 py-0.5 text-xs ${rejected ? 'bg-red-100 text-red-700' : 'bg-white text-slate-600'}`}>{cards.length}</span>
                  </h3>
                  <div className="flex-1 space-y-3">
                    {cards.map((card) => {
                      const index = data.stages.indexOf(card.stage);
                      const next = data.stages[index + 1];
                      const prev = data.stages[index - 1];
                      return (
                        <article key={card.id} draggable onDragStart={() => setDragId(card.id)} className={`cursor-grab rounded-xl border bg-white p-3 shadow-sm active:cursor-grabbing ${selected[card.id] ? 'border-blue-400 ring-2 ring-blue-100' : 'border-slate-200'}`}>
                          <div className="flex items-start gap-2">
                            <input type="checkbox" checked={Boolean(selected[card.id])} onChange={() => toggle(card.id)} aria-label={`Select ${card.name}`} className="mt-1 h-4 w-4 shrink-0 accent-blue-600" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-bold text-slate-900">{card.name}</p>
                              {card.headline && <p className="truncate text-xs text-slate-500">{card.headline}</p>}
                            </div>
                            <span className="rounded-lg bg-blue-600 px-2 py-1 text-xs font-bold text-white">{Math.round(card.score || 0)}%</span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                            {card.assessment?.status === 'submitted' && <span className={`rounded-full px-2 py-0.5 ${card.assessment.passed ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>Test {card.assessment.score}%</span>}
                            {card.assessment?.integrity?.flagged && <span className="rounded-full bg-red-50 px-2 py-0.5 text-red-700" title={`Left the test ${card.assessment.integrity.left_test}× (${card.assessment.integrity.away_seconds}s), copy/paste attempts ${card.assessment.integrity.copy_paste_attempts}`}>⚠ Test integrity</span>}
                            {card.assessment?.status === 'in_progress' && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">Test in progress</span>}
                            {card.nextInterview && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-blue-700">📅 {new Date(card.nextInterview.scheduled_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>}
                            {card.offer && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-violet-700">Offer {card.offer.status}</span>}
                          </div>
                          {!rejected && (
                            <div className="mt-3 grid grid-cols-4 gap-1">
                              <button type="button" title="Schedule interview" onClick={() => setDialog({ type: 'schedule', card })} className="flex justify-center rounded-lg border border-slate-200 py-1.5 text-slate-600 hover:bg-blue-50 hover:text-blue-700"><Video size={15} /></button>
                              <button type="button" title="Interview questions" onClick={() => setDialog({ type: 'questions', card })} className="flex justify-center rounded-lg border border-slate-200 py-1.5 text-slate-600 hover:bg-blue-50 hover:text-blue-700"><MessageCircle size={15} /></button>
                              <button type="button" title="Send offer" onClick={() => setDialog({ type: 'offer', card })} className="flex justify-center rounded-lg border border-slate-200 py-1.5 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700"><FileSignature size={15} /></button>
                              <button type="button" title="Reject with feedback" onClick={() => setDialog({ type: 'reject', card })} className="flex justify-center rounded-lg border border-slate-200 py-1.5 text-slate-600 hover:bg-red-50 hover:text-red-600"><XCircle size={15} /></button>
                            </div>
                          )}
                          <div className="mt-2 flex gap-1">
                            {prev && !rejected && <button type="button" onClick={() => moveCard(card, prev)} className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-100 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-200"><ArrowLeft size={13} /> Back</button>}
                            {next && !rejected && <button type="button" onClick={() => moveCard(card, next)} className="flex flex-[2] items-center justify-center gap-1 rounded-lg bg-blue-600 py-1.5 text-xs font-bold text-white">{next} <ArrowRight size={13} /></button>}
                            {rejected && <button type="button" onClick={() => moveCard(card, data.stages[1] || data.stages[0], 'Reconsidered')} className="flex-1 rounded-lg bg-white py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100">Reconsider</button>}
                          </div>
                        </article>
                      );
                    })}
                    {!cards.length && <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-400">Drop candidates here</p>}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {data && tab === 'board' && selectedCards.length > 0 && (
          <div className="sticky bottom-0 z-20 mx-auto mt-2 flex max-w-5xl flex-wrap items-center gap-2 rounded-2xl border border-blue-200 bg-white p-3 shadow-2xl">
            <span className="rounded-full bg-blue-600 px-3 py-1 text-sm font-bold text-white">{selectedCards.length} selected</span>
            <select value={bulkStage} onChange={(e) => setBulkStage(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm" aria-label="Move selected to stage">
              <option value="">Move to stage…</option>
              {data.stages.map((s) => <option key={s}>{s}</option>)}
            </select>
            <button type="button" disabled={!bulkStage || Boolean(bulkBusy)} onClick={() => bulkMove(bulkStage)} className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"><ArrowRight size={15} /> Move</button>
            <button type="button" disabled={Boolean(bulkBusy)} onClick={() => setDialog({ type: 'bulk-schedule' })} className="flex items-center gap-1.5 rounded-xl border border-blue-200 px-4 py-2 text-sm font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-50"><Video size={15} /> Schedule interview</button>
            <button type="button" disabled={Boolean(bulkBusy)} onClick={() => setDialog({ type: 'bulk-reject' })} className="flex items-center gap-1.5 rounded-xl border border-red-200 px-4 py-2 text-sm font-bold text-red-600 hover:bg-red-50 disabled:opacity-50"><XCircle size={15} /> Reject</button>
            {bulkBusy && <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-600"><Loader2 size={15} className="animate-spin" /> {bulkBusy}</span>}
            <button type="button" onClick={() => setSelected({})} className="ml-auto rounded-xl px-3 py-2 text-sm font-bold text-slate-500 hover:bg-slate-100">Clear</button>
          </div>
        )}
        {data && tab === 'settings' && <div className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-6"><StageSettings data={data} jobId={jobId} onSaved={load} /></div>}
        {data && tab === 'fairness' && <div className="mx-auto max-w-6xl rounded-2xl border border-slate-200 bg-slate-50 p-6"><FairnessReport jobId={jobId} /></div>}
        {data && tab === 'test' && <div className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-6"><AssessmentBuilder data={data} jobId={jobId} onSaved={load} /></div>}
      </main>

      {dialog?.type === 'schedule' && <Modal title={`Schedule interview · ${dialog.card.name}`} onClose={() => setDialog(null)}><ScheduleForm card={dialog.card} stages={data.stages} onDone={done} /></Modal>}
      {dialog?.type === 'bulk-schedule' && <Modal title={`Schedule interview · ${selectedCards.length} candidates`} onClose={() => setDialog(null)}><ScheduleForm cards={selectedCards} stages={data.stages} onDone={done} /></Modal>}
      {dialog?.type === 'bulk-reject' && (
        <Modal title={`Reject ${selectedCards.length} candidates`} onClose={() => setDialog(null)}>
          <p className="text-sm leading-6 text-slate-600">Each candidate will be notified politely and receive personalised improvement tips.</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setDialog(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700">Cancel</button>
            <button type="button" onClick={() => { setDialog(null); bulkMove(REJECTED, 'Rejected by recruiter'); }} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white">Reject {selectedCards.length}</button>
          </div>
        </Modal>
      )}
      {dialog?.type === 'questions' && <Modal wide title={`Suggested interview questions · ${dialog.card.name}`} onClose={() => setDialog(null)}><InterviewQuestions card={dialog.card} /></Modal>}
      {dialog?.type === 'offer' && <Modal title={`Send offer · ${dialog.card.name}`} onClose={() => setDialog(null)}><OfferForm card={dialog.card} job={data.job} onDone={done} /></Modal>}
      {dialog?.type === 'reject' && (
        <Modal title={`Reject · ${dialog.card.name}`} onClose={() => setDialog(null)}>
          <p className="text-sm leading-6 text-slate-600">The candidate will be notified politely and receive personalised improvement tips based on their skill gaps.</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setDialog(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700">Cancel</button>
            <button type="button" onClick={() => { const card = dialog.card; setDialog(null); moveCard(card, REJECTED, 'Rejected by recruiter'); }} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white">Reject with feedback</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
