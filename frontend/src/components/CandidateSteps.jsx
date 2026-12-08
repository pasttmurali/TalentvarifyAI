import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft, ArrowRight, CalendarClock, CheckCircle2, Circle, ClipboardCheck, Clock, FileSignature, Loader2,
  MessageCircle, Trophy, UserCheck, Video, X, XCircle,
} from 'lucide-react';
import { apiRequest, friendlyError } from '../services/api';
import { fmt, skillLabel } from '../services/format';
import { AssessmentBuilder, InterviewQuestions, Modal, OfferForm, ScheduleForm } from './HiringPipeline';

const REJECTED = 'Rejected';
const kindOf = (stage) => {
  const name = String(stage || '').toLowerCase();
  if (name.includes('assessment') || name.includes('test')) return 'assessment';
  if (name.includes('interview')) return 'interview';
  if (name.includes('offer')) return 'offer';
  if (name.includes('hired')) return 'hired';
  if (name.includes('screen')) return 'screening';
  return 'applied';
};
const KIND_ICON = { applied: UserCheck, screening: ClipboardCheck, assessment: ClipboardCheck, interview: Video, offer: FileSignature, hired: Trophy };
const when = (iso) => { try { return new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); } catch { return iso; } };

// Test-integrity summary shown to the recruiter next to the score
function IntegrityNote({ integrity, applicationId }) {
  const [photos, setPhotos] = useState(null);
  const [error, setError] = useState('');
  if (!integrity) return null;
  const { left_test: left = 0, away_seconds: away = 0, copy_paste_attempts: copies = 0, flagged,
    no_face: noFace = 0, looking_away: lookingAway = 0, multiple_faces: others = 0, camera_off: cameraOff = 0, devtools_or_second_screen: tools = 0, phone_detected: phone = 0, questions_replaced: replaced = 0,
    fullscreen_exits: fullscreen = 0, camera_proctored: proctored, snapshots = 0 } = integrity;
  const issues = [
    left && `left the test ${left}× (${away}s away)`,
    copies && `${copies} copy/paste attempt${copies > 1 ? 's' : ''}`,
    noFace && `face not visible ${noFace}×`,
    lookingAway && `looked away from the screen ${lookingAway}×`,
    others && `another person visible ${others}×`,
    phone && `mobile phone detected ${phone}×`,
    replaced && `${replaced} question${replaced > 1 ? 's' : ''} replaced after leaving the test`,
    cameraOff && `camera turned off ${cameraOff}×`,
    fullscreen && `left full screen ${fullscreen}×`,
    tools && `developer tools / second screen ${tools}×`,
  ].filter(Boolean);
  const loadPhotos = () => apiRequest(`/api/applications/${applicationId}/assessment/snapshots`).then(setPhotos).catch((e) => setError(friendlyError(e)));
  return (
    <div className="mt-2 space-y-2">
      {!issues.length
        ? <p className="text-xs font-semibold text-emerald-700">✓ No integrity warnings{proctored ? ': camera on and face visible the whole time.' : ': stayed on the test the whole time.'}</p>
        : <div className={`rounded-xl border px-3 py-2 text-xs ${flagged ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
            <strong>{flagged ? '⚠ Possible outside help' : 'Minor warnings'}:</strong> {issues.join(', ')}.
            {flagged && ' Check the photos and ask the candidate to explain their answers in the interview.'}
          </div>}
      {proctored && applicationId && (
        photos === null
          ? <button type="button" onClick={loadPhotos} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50">📷 View camera photos ({snapshots})</button>
          : <div>
              <p className="text-xs font-bold text-slate-600">Camera photos ({photos.length}) <span className="font-normal text-slate-400">· private to you, deleted after 90 days</span></p>
              <div className="mt-1.5 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {photos.map((p) => (
                  <a key={p.id} href={p.image} download={`test-photo-${p.reason}.jpg`} className="block overflow-hidden rounded-lg border border-slate-200">
                    <img src={p.image} alt={`Test photo: ${p.reason}`} loading="lazy" className="aspect-[4/3] w-full object-cover" />
                    <span className={`block px-1.5 py-0.5 text-[10px] font-bold ${p.reason === 'periodic' || p.reason === 'start' ? 'bg-slate-50 text-slate-500' : 'bg-red-50 text-red-700'}`}>
                      {p.reason.replace(/_/g, ' ')} · {new Date(p.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </a>
                ))}
              </div>
            </div>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

// Loads the job's existing test (if any) and shows the same builder as the Hiring pipeline
function TestSetup({ jobId, onDone }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { apiRequest(`/api/jobs/${jobId}/pipeline`).then(setData).catch((e) => setError(friendlyError(e))); }, [jobId]);
  return (
    <Modal wide title="Online test for this job" onClose={onDone}>
      {error ? <p className="text-sm text-red-600">{error}</p>
        : !data ? <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" /> Loading…</p>
        : <AssessmentBuilder data={data} jobId={jobId} onSaved={onDone} />}
    </Modal>
  );
}

/**
 * Interview scorecard. The recruiter sets up the categories for each job (name, weight, 1-5 or
 * 1-10 scale) once, then marks every candidate against them. The weighted result feeds the
 * Structured Interview part of the final score.
 */
function InterviewScorecard({ applicationId, jobId, onSaved }) {
  const [criteria, setCriteria] = useState(null);
  const [custom, setCustom] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState([]);
  const [scores, setScores] = useState({});
  const [notes, setNotes] = useState('');
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!jobId) return;
    apiRequest(`/api/jobs/${jobId}/interview-criteria`).then((d) => { setCriteria(d.criteria); setCustom(d.custom); }).catch((e) => setMsg(friendlyError(e)));
  }, [jobId]);

  const totalWeight = (criteria || []).reduce((sum, c) => sum + Number(c.weight || 1), 0) || 1;
  const rated = (criteria || []).filter((c) => scores[c.key]);
  const ratedWeight = rated.reduce((sum, c) => sum + Number(c.weight || 1), 0);
  const preview = ratedWeight ? Math.round(rated.reduce((sum, c) => sum + Number(c.weight || 1) * scores[c.key] / c.max_score, 0) / ratedWeight * 100) : null;

  const save = async () => {
    const scorecard = Object.fromEntries(rated.map((c) => [c.key, { score: Number(scores[c.key]), max_score: c.max_score }]));
    if (!Object.keys(scorecard).length) return setMsg('Rate at least one category.');
    try {
      await apiRequest(`/api/applications/${applicationId}/interviews`, { method: 'POST', body: JSON.stringify({ scorecard, notes }) });
      setMsg(`Interview result saved (${preview}%). It counts toward the Structured Interview score.`); setScores({}); setNotes(''); onSaved?.();
    } catch (e) { setMsg(friendlyError(e)); }
  };
  const startEdit = () => { setDraft((criteria || []).map((c) => ({ ...c }))); setEditing(true); setMsg(''); };
  const setRow = (i, patch) => setDraft(draft.map((c, k) => (k === i ? { ...c, ...patch } : c)));
  const saveCriteria = async () => {
    setSaving(true); setMsg('');
    try {
      const d = await apiRequest(`/api/jobs/${jobId}/interview-criteria`, { method: 'PUT', body: JSON.stringify({ criteria: draft }) });
      setCriteria(d.criteria); setCustom(true); setEditing(false); setScores({});
      setMsg('Interview categories saved for this job. They apply to every candidate of this job.');
    } catch (e) { setMsg(friendlyError(e)); } finally { setSaving(false); }
  };
  const presets = {
    'Technical': [['Technical knowledge', 3], ['Problem solving', 3], ['Coding / system design', 2], ['Communication', 1]],
    'HR / culture': [['Communication', 2], ['Attitude & motivation', 2], ['Teamwork', 1], ['Culture fit', 1]],
    'Leadership': [['Decision making', 2], ['People management', 2], ['Ownership', 1], ['Communication', 1]],
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold text-slate-900">Record interview result</p>
        {jobId && !editing && <button type="button" onClick={startEdit} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50">⚙ Set up categories{custom ? '' : ' (default)'}</button>}
      </div>

      {editing ? (
        <div className="mt-3 rounded-xl border border-blue-100 bg-blue-50/40 p-3">
          <p className="text-xs text-slate-600">Add the categories you want to mark for this job. A higher <strong>weight</strong> makes that category count more in the final interview score.</p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            <span className="py-1 font-semibold text-slate-500">Quick start:</span>
            {Object.entries(presets).map(([name, rows]) => (
              <button key={name} type="button" onClick={() => setDraft(rows.map(([label, weight]) => ({ label, weight, max_score: 5 })))} className="rounded-full border border-blue-200 bg-white px-2.5 py-1 font-bold text-blue-700 hover:bg-blue-50">{name}</button>
            ))}
          </div>
          <div className="mt-3 space-y-2">
            <div className="grid grid-cols-[1fr_70px_90px_32px] gap-2 px-1 text-[11px] font-bold uppercase text-slate-400"><span>Category</span><span>Weight</span><span>Scale</span><span /></div>
            {draft.map((c, i) => (
              <div key={i} className="grid grid-cols-[1fr_70px_90px_32px] items-center gap-2">
                <input value={c.label} onChange={(e) => setRow(i, { label: e.target.value })} placeholder="e.g. Database design" maxLength={60} className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm" />
                <input type="number" min="1" max="100" value={c.weight} onChange={(e) => setRow(i, { weight: e.target.value })} className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm" aria-label="Weight" />
                <select value={c.max_score} onChange={(e) => setRow(i, { max_score: Number(e.target.value) })} className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm" aria-label="Scale">
                  <option value={5}>1 – 5</option><option value={10}>1 – 10</option>
                </select>
                <button type="button" onClick={() => setDraft(draft.filter((_, k) => k !== i))} aria-label="Remove category" className="rounded-lg p-1.5 text-red-400 hover:bg-red-50">✕</button>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {draft.length < 12 && <button type="button" onClick={() => setDraft([...draft, { label: '', weight: 1, max_score: 5 }])} className="rounded-lg border border-dashed border-blue-300 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50">+ Add category</button>}
            <span className="flex-1" />
            <button type="button" onClick={() => setEditing(false)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600">Cancel</button>
            <button type="button" disabled={saving || !draft.some((c) => c.label.trim())} onClick={saveCriteria} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save categories'}</button>
          </div>
        </div>
      ) : !criteria ? (
        <p className="mt-3 text-sm text-slate-500">Loading categories…</p>
      ) : (
        <>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {criteria.map((c) => (
              <div key={c.key}>
                <p className="flex items-center justify-between text-xs font-semibold text-slate-600">
                  <span>{c.label}</span>
                  <span className="text-[10px] text-slate-400">weight {Math.round(Number(c.weight || 1) / totalWeight * 100)}%</span>
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {Array.from({ length: c.max_score }, (_, k) => k + 1).map((n) => (
                    <button key={n} type="button" onClick={() => setScores({ ...scores, [c.key]: n })}
                      className={`h-8 rounded-lg text-sm font-bold ${c.max_score > 5 ? 'w-7' : 'w-9'} ${Number(scores[c.key]) === n ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-blue-50'}`}>{n}</button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {preview !== null && <p className="mt-3 text-sm font-semibold text-slate-700">Interview score: <span className="text-blue-700">{preview}%</span>{rated.length < criteria.length ? ` (${rated.length}/${criteria.length} categories rated)` : ''}</p>}
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Interview notes (what went well, concerns)…" className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm" />
          <button type="button" onClick={save} className="mt-3 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white">Save interview result</button>
        </>
      )}
      {msg && <p className="mt-2 text-sm font-semibold text-blue-700">{msg}</p>}
    </div>
  );
}

/**
 * Full-screen, step-by-step selection for one candidate: every hiring round can be done here
 * (move forward, schedule a meeting with Zoom / Meet / Jitsi link + email, record interview
 * results, view the online test, send an offer, reject with feedback).
 */
export default function CandidateSteps({ application, onClose, onChanged }) {
  const [journey, setJourney] = useState(null);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState(null);

  const name = application.candidateSnapshot?.name || 'Candidate';
  const card = { id: application.id, name, stage: journey?.current_stage };

  const load = async () => {
    try {
      const data = await apiRequest(`/api/applications/${application.id}/journey`);
      setJourney(data);
      setSelected((current) => current || (data.current_stage === REJECTED ? data.stages[0] : data.current_stage));
    } catch (e) { setError(friendlyError(e)); }
  };
  useEffect(() => { load(); }, [application.id]);
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape' && !dialog) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, onClose]);

  const move = async (stage, note = '') => {
    setBusy(true); setError('');
    try {
      const updated = await apiRequest(`/api/applications/${application.id}/stage`, { method: 'POST', body: JSON.stringify({ stage, note }) });
      onChanged?.(updated);
      setNotice(stage === REJECTED ? `${name} was rejected. Feedback was sent by email.` : `${name} moved to ${stage}. The candidate was notified by email.`);
      setSelected(stage === REJECTED ? selected : stage);
      await load();
    } catch (e) { setError(friendlyError(e)); } finally { setBusy(false); }
  };
  const cancelMeeting = async (id) => {
    try { await apiRequest(`/api/schedules/${id}/cancel`, { method: 'POST' }); setNotice('Meeting cancelled. The candidate was notified.'); load(); } catch (e) { setError(friendlyError(e)); }
  };
  const done = (message) => { setDialog(null); setNotice(message); load(); };

  const stages = journey?.stages || [];
  const current = journey?.current_stage;
  const rejected = current === REJECTED;
  const currentIndex = stages.indexOf(current);
  const selectedIndex = stages.indexOf(selected);
  const kind = kindOf(selected);
  const next = stages[selectedIndex + 1];
  const meetings = (journey?.schedules || []).filter((s) => s.stage === selected || kind === 'interview' && !stages.includes(s.stage));

  // Rendered into <body> so no card styling (transforms, overflow, stacking) can trap the full-screen view
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-50" role="dialog" aria-modal="true" aria-label={`Selection steps for ${name}`}>
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <button type="button" onClick={onClose} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"><ArrowLeft size={16} /> Back</button>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-700">Selection steps</p>
          <h2 className="truncate text-lg font-extrabold text-slate-900">{name} · {application.jobTitle}</h2>
        </div>
        <span className="rounded-xl bg-blue-600 px-3 py-1.5 text-sm font-bold text-white">{fmt(application.score)}% match</span>
        <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${rejected ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'}`}>{current || '…'}</span>
      </header>

      {(notice || error) && (
        <div className={`mx-4 mt-3 flex items-center justify-between rounded-xl border px-4 py-2 text-sm sm:mx-6 ${error ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
          <span>{error || notice}</span>
          <button type="button" onClick={() => { setError(''); setNotice(''); }} aria-label="Dismiss"><X size={16} /></button>
        </div>
      )}

      {!journey ? (
        <p className="flex items-center gap-2 p-6 text-slate-500"><Loader2 className="animate-spin" size={18} /> Loading steps…</p>
      ) : (
        <main className="grid flex-1 gap-4 overflow-hidden p-4 sm:p-6 lg:grid-cols-[300px_1fr]">
          {/* Steps list */}
          <nav className="overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3" aria-label="Hiring rounds">
            <ol className="space-y-1">
              {stages.map((stage, i) => {
                const Icon = KIND_ICON[kindOf(stage)] || Circle;
                const isDone = !rejected && i < currentIndex;
                const isCurrent = !rejected && i === currentIndex;
                return (
                  <li key={stage}>
                    <button type="button" onClick={() => setSelected(stage)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${selected === stage ? 'bg-blue-50 ring-1 ring-blue-200' : 'hover:bg-slate-50'}`}>
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${isDone ? 'bg-blue-600 text-white' : isCurrent ? 'bg-white text-blue-700 ring-4 ring-blue-200' : 'bg-slate-100 text-slate-400'}`}>
                        {isDone ? <CheckCircle2 size={16} /> : <Icon size={15} />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate font-bold ${isCurrent ? 'text-blue-800' : 'text-slate-800'}`}>{i + 1}. {stage}</span>
                        <span className="text-xs text-slate-500">{isDone ? 'Completed' : isCurrent ? 'Current step' : 'Not started'}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            {rejected ? (
              <button type="button" disabled={busy} onClick={() => move(stages[Math.max(1, 0)] || stages[0], 'Reconsidered')} className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">Reconsider candidate</button>
            ) : (
              <button type="button" disabled={busy} onClick={() => setDialog({ type: 'reject' })} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 px-3 py-2.5 text-sm font-bold text-red-600 hover:bg-red-50"><XCircle size={16} /> Reject with feedback</button>
            )}
          </nav>

          {/* Selected step */}
          <section className="overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Step {selectedIndex + 1} of {stages.length}</p>
                <h3 className="mt-1 text-2xl font-extrabold text-slate-900">{selected}</h3>
              </div>
              {!rejected && selected !== current && (
                <button type="button" disabled={busy} onClick={() => move(selected, 'Moved from selection steps')} className="rounded-xl border border-blue-200 px-4 py-2 text-sm font-bold text-blue-700 hover:bg-blue-50">Move candidate to this step</button>
              )}
            </div>

            <div className="mt-5 space-y-4">
              {/* Applied / Screening */}
              {(kind === 'applied' || kind === 'screening') && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl border border-slate-200 p-4"><p className="text-xs text-slate-500">AI match</p><p className="mt-1 text-2xl font-extrabold text-blue-700">{fmt(application.score)}%</p></div>
                  <div className="rounded-2xl border border-slate-200 p-4"><p className="text-xs text-slate-500">Experience</p><p className="mt-1 text-2xl font-extrabold text-slate-900">{fmt(application.candidateExperience ?? 0)} yrs</p></div>
                  <div className="rounded-2xl border border-slate-200 p-4"><p className="text-xs text-slate-500">Applied</p><p className="mt-1 text-sm font-bold text-slate-900">{application.appliedAt ? when(application.appliedAt) : '—'}</p></div>
                  {(application.strengths?.length > 0 || application.missingRequirements?.length > 0) && (
                    <div className="rounded-2xl border border-slate-200 p-4 sm:col-span-3 text-sm">
                      {application.strengths?.length > 0 && <p><strong className="text-emerald-700">Strengths:</strong> {application.strengths.map((s) => skillLabel(s, application.requiredSkills)).join(', ')}</p>}
                      {application.missingRequirements?.length > 0 && <p className="mt-1"><strong className="text-amber-700">Gaps:</strong> {application.missingRequirements.map((s) => skillLabel(s, application.requiredSkills)).join(', ')}</p>}
                    </div>
                  )}
                </div>
              )}

              {/* Online assessment */}
              {kind === 'assessment' && (
                <div className="rounded-2xl border border-slate-200 p-4 text-sm">
                  {!journey.assessment ? (
                    <div>
                      <p className="text-slate-600">No online test is set for this job yet. Create it now; it is shared by every candidate of this job. When a candidate is in this step, they take it from their dashboard.</p>
                      <button type="button" onClick={() => setDialog({ type: 'test' })} className="mt-3 flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white"><ClipboardCheck size={16} /> Create online test</button>
                    </div>
                  ) : journey.assessment.attempt?.submitted ? (
                    <div>
                      <p className="text-lg font-bold text-slate-900">Test score: {journey.assessment.attempt.score}% {journey.assessment.attempt.passed ? <span className="text-emerald-600">· passed</span> : <span className="text-amber-600">· below pass mark ({journey.assessment.pass_mark}%)</span>}</p>
                      <IntegrityNote integrity={journey.assessment.attempt.integrity} applicationId={application.id} />
                    </div>
                  ) : (
                    <p className="text-slate-600"><Clock size={15} className="mr-1 inline" /> {journey.assessment.question_count} questions · {journey.assessment.duration_minutes} min · pass mark {journey.assessment.pass_mark}%. {current === selected ? (journey.assessment.attempt ? 'The candidate has started the test.' : 'Waiting for the candidate to take the test (they were emailed when moved to this step).') : 'Move the candidate to this step to open the test for them.'}</p>
                  )}
                </div>
              )}

              {/* Interviews: schedule meeting, questions, scorecard */}
              {kind === 'interview' && (
                <>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setDialog({ type: 'schedule' })} className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white"><CalendarClock size={16} /> Schedule meeting (Zoom / Meet link + email)</button>
                    <button type="button" onClick={() => setDialog({ type: 'questions' })} className="flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"><MessageCircle size={16} /> Suggested interview questions</button>
                  </div>
                  <div className="rounded-2xl border border-slate-200 p-4">
                    <p className="font-bold text-slate-900">Meetings</p>
                    {meetings.length ? (
                      <ul className="mt-2 space-y-2">
                        {meetings.map((m) => (
                          <li key={m.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3 text-sm">
                            <Video size={16} className="text-blue-600" />
                            <span className="flex-1"><strong>{when(m.scheduled_at)}</strong> · {m.duration_minutes} min{m.interviewer ? ` · ${m.interviewer}` : ''}{m.status === 'cancelled' ? ' · cancelled' : ''}</span>
                            {m.meeting_link && <a href={m.meeting_link} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">Join</a>}
                            {m.status === 'scheduled' && <button type="button" onClick={() => cancelMeeting(m.id)} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50">Cancel</button>}
                          </li>
                        ))}
                      </ul>
                    ) : <p className="mt-1 text-sm text-slate-500">No meeting scheduled for this step yet.</p>}
                  </div>
                  <InterviewScorecard applicationId={application.id} jobId={application.jobId} onSaved={load} />
                </>
              )}

              {/* Offer */}
              {kind === 'offer' && (
                journey.offer ? (
                  <div className="rounded-2xl border border-violet-200 p-4 text-sm">
                    <p className="font-bold text-slate-900">Offer · {journey.offer.position}</p>
                    <p className="mt-1">{journey.offer.currency} {journey.offer.salary} / month · starts {journey.offer.start_date} · status <strong className="capitalize">{journey.offer.status}</strong></p>
                  </div>
                ) : (
                  <button type="button" onClick={() => setDialog({ type: 'offer' })} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white"><FileSignature size={16} /> Send offer (email + accept/decline)</button>
                )
              )}

              {kind === 'hired' && (
                <p className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800"><Trophy size={18} /> {current === 'Hired' || current === selected ? `${name} is hired. 🎉` : 'Final step: the candidate moves here when they accept the offer.'}</p>
              )}
            </div>

            {/* Step navigation */}
            {!rejected && next && selected === current && (
              <div className="mt-6 flex justify-end border-t border-slate-100 pt-4">
                <button type="button" disabled={busy} onClick={() => move(next)} className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white disabled:opacity-60">
                  {busy ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />} Complete this step · move to {next} <ArrowRight size={16} />
                </button>
              </div>
            )}
          </section>
        </main>
      )}

      {dialog?.type === 'schedule' && <Modal title={`Schedule meeting · ${name}`} onClose={() => setDialog(null)}><ScheduleForm card={{ ...card, stage: selected }} stages={stages} onDone={done} /></Modal>}
      {dialog?.type === 'test' && <TestSetup jobId={application.jobId} onDone={() => done('Online test saved. Candidates in this step can now take it.')} />}
      {dialog?.type === 'questions' && <Modal wide title={`Suggested interview questions · ${name}`} onClose={() => setDialog(null)}><InterviewQuestions card={card} /></Modal>}
      {dialog?.type === 'offer' && <Modal title={`Send offer · ${name}`} onClose={() => setDialog(null)}><OfferForm card={card} job={{ title: application.jobTitle }} onDone={(msg) => { done(msg); setSelected(stages.find((s) => kindOf(s) === 'offer') || selected); }} /></Modal>}
      {dialog?.type === 'reject' && (
        <Modal title={`Reject · ${name}`} onClose={() => setDialog(null)}>
          <p className="text-sm leading-6 text-slate-600">The candidate will be notified by email and receive personalised improvement tips based on their skill gaps.</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setDialog(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700">Cancel</button>
            <button type="button" onClick={() => { setDialog(null); move(REJECTED, 'Rejected from selection steps'); }} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white">Reject with feedback</button>
          </div>
        </Modal>
      )}
    </div>,
    document.body,
  );
}
