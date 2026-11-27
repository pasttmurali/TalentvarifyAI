import React, { useEffect, useRef, useState } from 'react';
import { CalendarClock, CheckCircle2, Circle, Clock, FileSignature, Lightbulb, Loader2, Printer, Timer, Video, X, XCircle } from 'lucide-react';
import { apiRequest } from '../services/api';
import { revealOnOpen } from '../services/format';

const PREP_TIPS = {
  assessment: ['Revise data structures & algorithms (arrays, hash maps, trees, sorting, Big-O).', 'Refresh OOP and SOLID principles.', 'Read each question carefully; the timer starts when you open the test.'],
  interview: ['Practise explaining your projects: problem, your role, design choices, results.', 'Prepare for system-design basics (APIs, databases, caching, scaling).', 'Have 2–3 short stories about teamwork, learning fast and handling disagreement.'],
  offer: ['Review salary, start date and benefits carefully before accepting.'],
  screening: ['Keep your profile, GitHub and CV up to date; recruiters are reviewing them now.'],
};

function formatWhen(iso) {
  try { return new Date(iso).toLocaleString([], { dateStyle: 'full', timeStyle: 'short' }); } catch { return iso; }
}

/* ------------------------------- Online test runner ------------------------------- */
function TestRunner({ applicationId, onClose, onSubmitted }) {
  const [test, setTest] = useState(null);
  const [answers, setAnswers] = useState({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const submittedRef = useRef(false);

  useEffect(() => {
    apiRequest(`/api/applications/${applicationId}/assessment/start`, { method: 'POST' })
      .then((data) => { setTest(data); setSecondsLeft(data.seconds_left); })
      .catch((e) => setError(e.message));
  }, [applicationId]);

  const submit = async () => {
    if (submittedRef.current) return;
    submittedRef.current = true; setSubmitting(true);
    try {
      const data = await apiRequest(`/api/applications/${applicationId}/assessment/submit`, { method: 'POST', body: JSON.stringify({ answers }) });
      setResult(data); onSubmitted();
    } catch (e) { setError(e.message); submittedRef.current = false; } finally { setSubmitting(false); }
  };

  useEffect(() => {
    if (!test || result) return undefined;
    const timer = window.setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [test, result]);
  useEffect(() => { if (test && !result && secondsLeft === 0) submit(); }, [secondsLeft]); // auto-submit when time is up

  const answered = Object.keys(answers).length;
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-50" role="dialog" aria-modal="true" aria-label="Online assessment">
      <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <p className="flex-1 font-extrabold text-slate-900">Online assessment</p>
        {test && !result && <span className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold ${secondsLeft < 60 ? 'bg-red-100 text-red-700' : 'bg-blue-50 text-blue-800'}`}><Timer size={16} /> {mm}:{ss}</span>}
        {(result || error) && <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close"><X size={20} /></button>}
      </header>
      <main className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto max-w-3xl">
          {error && <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{error}</p>}
          {!test && !error && <p className="flex items-center gap-2 text-slate-500"><Loader2 className="animate-spin" size={18} /> Opening your test...</p>}
          {result && (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
              {result.passed ? <CheckCircle2 size={48} className="mx-auto text-emerald-500" /> : <XCircle size={48} className="mx-auto text-amber-500" />}
              <h3 className="mt-4 text-2xl font-extrabold text-slate-900">{result.score}%</h3>
              <p className="mt-1 text-slate-600">{result.correct} of {result.total} correct{result.late ? ' (submitted after the time limit)' : ''}.</p>
              <p className="mt-3 text-sm text-slate-500">{result.passed ? 'Great work! The recruiter has been notified.' : 'Thank you. The recruiter will review your result together with your profile.'}</p>
              <button type="button" onClick={onClose} className="mt-6 rounded-xl bg-blue-600 px-6 py-3 font-bold text-white">Back to my applications</button>
            </div>
          )}
          {test && !result && (
            <>
              <p className="mb-4 text-sm text-slate-500">Answer all questions, then submit. The test submits automatically when the timer reaches zero. {answered}/{test.questions.length} answered.</p>
              <ol className="space-y-4">
                {test.questions.map((q, i) => (
                  <li key={q.id} className="rounded-2xl border border-slate-200 bg-white p-5">
                    <p className="font-semibold text-slate-900">{i + 1}. {q.question}</p>
                    <div className="mt-3 grid gap-2">
                      {q.options.map((option, oi) => (
                        <label key={oi} className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm ${answers[q.id] === oi ? 'border-blue-400 bg-blue-50 font-semibold text-blue-900' : 'border-slate-200 hover:bg-slate-50'}`}>
                          <input type="radio" name={q.id} checked={answers[q.id] === oi} onChange={() => setAnswers({ ...answers, [q.id]: oi })} />
                          {option}
                        </label>
                      ))}
                    </div>
                  </li>
                ))}
              </ol>
              <button type="button" onClick={submit} disabled={submitting} className="mt-6 w-full rounded-xl bg-blue-600 px-6 py-3.5 font-bold text-white disabled:opacity-60">{submitting ? 'Submitting...' : `Submit test (${answered}/${test.questions.length} answered)`}</button>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

/* ------------------------------- Printable offer letter --------------------------- */
function printOffer(offer, candidateName) {
  const win = window.open('', '_blank', 'width=800,height=900');
  if (!win) return;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Offer letter</title>
    <style>body{font-family:Georgia,serif;max-width:680px;margin:48px auto;color:#0A2E44;line-height:1.7;padding:0 24px}h1{font-size:26px;margin-bottom:4px}
    .muted{color:#4d6574}table{border-collapse:collapse;margin:20px 0}td{padding:6px 16px 6px 0}td:first-child{font-weight:bold}</style></head><body>
    <h1>Offer of Employment</h1><p class="muted">${esc(offer.company)} · ${esc(new Date(offer.sent_at).toLocaleDateString())}</p>
    <p>Dear ${esc(candidateName || 'Candidate')},</p>
    <p>We are pleased to offer you the position of <b>${esc(offer.position)}</b> at <b>${esc(offer.company)}</b>.</p>
    <table><tr><td>Monthly salary</td><td>${esc(offer.currency)} ${esc(offer.salary)}</td></tr><tr><td>Start date</td><td>${esc(offer.start_date)}</td></tr>
    ${offer.expires_on ? `<tr><td>Please respond by</td><td>${esc(offer.expires_on)}</td></tr>` : ''}<tr><td>Status</td><td>${esc(offer.status)}</td></tr></table>
    ${offer.notes ? `<p>${esc(offer.notes).replace(/\n/g, '<br>')}</p>` : ''}
    <p>We look forward to welcoming you to the team.</p><p class="muted">Issued via TalentVerifyAI</p>
    <script>window.onload=()=>window.print()</script></body></html>`);
  win.document.close();
}

/**
 * Candidate view of one application's hiring journey: timeline, test, interviews, offer, feedback.
 */
export default function ApplicationJourney({ applicationId, candidateName }) {
  const [journey, setJourney] = useState(null);
  const [error, setError] = useState('');
  const [testOpen, setTestOpen] = useState(false);
  const [responding, setResponding] = useState(false);

  const load = () => apiRequest(`/api/applications/${applicationId}/journey`).then(setJourney).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [applicationId]);

  const respond = async (accept) => {
    setResponding(true);
    try { await apiRequest(`/api/applications/${applicationId}/offer/respond`, { method: 'POST', body: JSON.stringify({ accept }) }); await load(); }
    catch (e) { setError(e.message); } finally { setResponding(false); }
  };

  if (error) return <p className="border-t border-slate-200 bg-slate-50 px-5 py-4 text-sm text-red-600">{error}</p>;
  if (!journey) return <p className="flex items-center gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" /> Loading progress...</p>;

  const rejected = journey.current_stage === 'Rejected';
  const currentIndex = journey.stages.indexOf(journey.current_stage);
  const upcoming = journey.schedules.filter((s) => s.status === 'scheduled' && new Date(s.scheduled_at) > new Date(Date.now() - 3600000));
  const tips = PREP_TIPS[journey.current_kind];

  return (
    <div ref={revealOnOpen} className="scroll-mt-24 border-t border-slate-200 bg-gradient-to-b from-blue-50/50 to-white px-5 py-5">
      <h4 className="text-xs font-bold uppercase tracking-widest text-blue-700">Hiring progress</h4>

      {/* Timeline */}
      <ol className="mt-4 flex gap-0 overflow-x-auto pb-2">
        {journey.stages.map((stage, index) => {
          const done = !rejected && index < currentIndex;
          const active = !rejected && index === currentIndex;
          return (
            <li key={stage} className="flex min-w-[96px] flex-1 flex-col items-center text-center">
              <div className="flex w-full items-center">
                <span className={`h-0.5 flex-1 ${index === 0 ? 'opacity-0' : done || active ? 'bg-blue-500' : 'bg-slate-200'}`} />
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${done ? 'bg-blue-600 text-white' : active ? 'bg-white text-blue-700 ring-4 ring-blue-200' : 'bg-slate-100 text-slate-400'}`}>
                  {done ? <CheckCircle2 size={17} /> : active ? <Clock size={16} /> : <Circle size={12} />}
                </span>
                <span className={`h-0.5 flex-1 ${index === journey.stages.length - 1 ? 'opacity-0' : done ? 'bg-blue-500' : 'bg-slate-200'}`} />
              </div>
              <span className={`mt-2 px-1 text-[11px] font-semibold leading-tight ${active ? 'text-blue-800' : done ? 'text-slate-700' : 'text-slate-400'}`}>{stage}</span>
            </li>
          );
        })}
      </ol>

      {rejected && journey.feedback && (
        <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-bold">Application not selected this time</p>
          <p className="mt-1">{journey.feedback.message}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">{journey.feedback.suggestions.map((tip) => <li key={tip}>{tip}</li>)}</ul>
        </div>
      )}

      {/* Online test */}
      {journey.assessment && (journey.assessment.available || journey.assessment.attempt?.submitted) && (
        <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-blue-200 bg-white p-4 sm:flex-row sm:items-center">
          <div className="flex-1 text-sm">
            <p className="font-bold text-slate-900">Online assessment</p>
            {journey.assessment.attempt?.submitted
              ? <p className="mt-1 text-slate-600">Submitted · score <strong>{journey.assessment.attempt.score}%</strong> {journey.assessment.attempt.passed ? '✅ passed' : `(pass mark ${journey.assessment.pass_mark}%)`}</p>
              : <p className="mt-1 text-slate-600">{journey.assessment.question_count} questions · {journey.assessment.duration_minutes} minutes · pass mark {journey.assessment.pass_mark}%. The timer starts when you open it{journey.assessment.attempt ? ' (already started; continue now)' : ''}.</p>}
          </div>
          {journey.assessment.available && <button type="button" onClick={() => setTestOpen(true)} className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white">{journey.assessment.attempt ? 'Continue test' : 'Start test'}</button>}
        </div>
      )}

      {/* Interviews */}
      {upcoming.map((item) => (
        <div key={item.id} className="mt-4 flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-white p-4 sm:flex-row sm:items-center">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><CalendarClock size={22} /></span>
          <div className="flex-1 text-sm">
            <p className="font-bold text-slate-900">{item.stage}</p>
            <p className="text-slate-600">{formatWhen(item.scheduled_at)} · {item.duration_minutes} min{item.interviewer ? ` · with ${item.interviewer}` : ''}</p>
            {item.notes && <p className="mt-1 text-slate-500">{item.notes}</p>}
            {item.location && <p className="mt-1 text-slate-500">Location: {item.location}</p>}
          </div>
          {item.meeting_link && <a href={item.meeting_link} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white"><Video size={16} /> Join</a>}
        </div>
      ))}

      {/* Offer */}
      {journey.offer && (
        <div className="mt-4 rounded-2xl border border-violet-200 bg-white p-5">
          <p className="flex items-center gap-2 font-bold text-slate-900"><FileSignature size={18} className="text-violet-600" /> Job offer · {journey.offer.position}</p>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
            <div><dt className="text-xs text-slate-400">Monthly salary</dt><dd className="font-semibold">{journey.offer.currency} {journey.offer.salary}</dd></div>
            <div><dt className="text-xs text-slate-400">Start date</dt><dd className="font-semibold">{journey.offer.start_date}</dd></div>
            <div><dt className="text-xs text-slate-400">Status</dt><dd className="font-semibold capitalize">{journey.offer.status}</dd></div>
          </dl>
          {journey.offer.notes && <p className="mt-3 whitespace-pre-line text-sm text-slate-600">{journey.offer.notes}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            {journey.offer.status === 'pending' && <>
              <button type="button" disabled={responding} onClick={() => respond(true)} className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60">Accept offer</button>
              <button type="button" disabled={responding} onClick={() => respond(false)} className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60">Decline</button>
            </>}
            <button type="button" onClick={() => printOffer(journey.offer, candidateName)} className="flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"><Printer size={16} /> Offer letter (PDF)</button>
          </div>
        </div>
      )}

      {/* Preparation tips */}
      {!rejected && tips && (
        <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
          <p className="flex items-center gap-2 font-bold text-slate-900"><Lightbulb size={17} className="text-amber-500" /> How to prepare for "{journey.current_stage}"</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-600">{tips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
          <p className="mt-2 text-xs text-slate-400">Tip: open TalentBot (bottom-right) and ask for a mock interview for this role.</p>
        </div>
      )}

      {testOpen && <TestRunner applicationId={applicationId} onClose={() => setTestOpen(false)} onSubmitted={load} />}
    </div>
  );
}
