import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CalendarClock, CheckCircle2, Circle, Clock, FileSignature, Lightbulb, Loader2, Maximize, Printer, Timer, Video, X, XCircle } from 'lucide-react';
import { apiRequest, friendlyError } from '../services/api';
import { revealOnOpen } from '../services/format';
import { useProctoring } from '../services/proctoring';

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
// Every rule must be accepted (ticked) before the test can start
const TEST_RULES = [
  'The timer starts when I click Start test and keeps running even if I close or refresh the page. The test is submitted automatically when time runs out, and I can take it only once.',
  'I will stay on this tab in full screen. Switching tabs, windows or apps, or leaving full screen, is recorded and shown to the recruiter. If I leave and come back, the question I was on is replaced with a new one.',
  'My camera stays on until the end. I will keep my face visible and my eyes on the screen. Looking away (sideways, up or down), using a phone, leaving my seat or another person appearing is detected by AI and a photo is saved as evidence.',
  'I will not use my phone, another person, AI tools (ChatGPT etc.), search engines or a second screen. Copy, paste, right-click and developer tools are blocked and recorded.',
  'My questions and answer options are in a random order, different from other candidates. I may be asked to explain my answers in the interview.',
  'I agree to camera monitoring for this test. Photos are encrypted, shown only to the recruiter of this job, and deleted automatically after 90 days.',
];

function TestRunner({ applicationId, onClose, onSubmitted }) {
  const [started, setStarted] = useState(false);          // rules screen first, then the test
  const [test, setTest] = useState(null);
  const [answers, setAnswers] = useState({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [warnings, setWarnings] = useState(0);
  const [warning, setWarning] = useState('');
  const submittedRef = useRef(false);
  const awaySince = useRef(null);
  const leftOnQuestion = useRef(null);   // question on screen when the candidate left the test
  const [replacedIds, setReplacedIds] = useState({});

  // Which question is on screen now (the one nearest the middle of the viewport)
  const visibleQuestion = () => {
    const middle = window.innerHeight / 2;
    let best = null; let distance = Infinity;
    document.querySelectorAll('[data-qid]').forEach((el) => {
      const rect = el.getBoundingClientRect();
      const d = rect.top <= middle && rect.bottom >= middle ? 0 : Math.min(Math.abs(rect.top - middle), Math.abs(rect.bottom - middle));
      if (d < distance) { distance = d; best = el.getAttribute('data-qid'); }
    });
    return best;
  };
  // Came back after leaving: swap that question for a new one so it cannot be looked up
  const replaceLeftQuestion = useCallback(() => {
    const qid = leftOnQuestion.current;
    leftOnQuestion.current = null;
    if (!qid) return;
    apiRequest(`/api/applications/${applicationId}/assessment/replace`, { method: 'POST', body: JSON.stringify({ question_id: qid }) })
      .then((data) => {
        setTest((current) => current && { ...current, questions: current.questions.map((q) => (q.id === data.old_id ? data.question : q)) });
        setAnswers((current) => { const next = { ...current }; delete next[data.old_id]; delete next[data.question.id]; return next; });
        setReplacedIds((current) => ({ ...current, [data.question.id]: true }));
      }).catch(() => {});
  }, [applicationId]);

  // Report an integrity event to the server (best effort, never blocks the test)
  const report = useCallback((type, durationMs = 0) => {
    apiRequest(`/api/applications/${applicationId}/assessment/event`, { method: 'POST', body: JSON.stringify({ type, duration_ms: durationMs }) }).catch(() => {});
  }, [applicationId]);
  const warn = useCallback((message) => { setWarnings((n) => n + 1); setWarning(message); window.setTimeout(() => setWarning(''), 6000); }, []);
  const [accepted, setAccepted] = useState({});            // every rule must be ticked
  const allAccepted = TEST_RULES.every((_, index) => accepted[index]);
  const [notFullscreen, setNotFullscreen] = useState(false);
  // Live camera + AI face checks while the test runs (see services/proctoring.js)
  const proctor = useProctoring({ applicationId, running: Boolean(test && !result), report, warn });
  const goFullscreen = () => document.documentElement.requestFullscreen?.().then(() => setNotFullscreen(false)).catch(() => {});

  const begin = () => {
    if (!proctor.cameraReady || !allAccepted) return;
    setStarted(true);
    goFullscreen();                                             // not available on iPhone; never blocks the test
    if (window.screen?.isExtended) report('second_screen');    // a second monitor is connected
    apiRequest(`/api/applications/${applicationId}/assessment/start`, { method: 'POST', body: JSON.stringify({ camera_consent: true }) })
      .then((data) => { setTest(data); setSecondsLeft(data.seconds_left); })
      .catch((e) => setError(friendlyError(e)));
  };

  const submit = async () => {
    if (submittedRef.current) return;
    submittedRef.current = true; setSubmitting(true);
    try {
      const data = await apiRequest(`/api/applications/${applicationId}/assessment/submit`, { method: 'POST', body: JSON.stringify({ answers }) });
      setResult(data); onSubmitted(); proctor.stopCamera();
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    } catch (e) { setError(friendlyError(e)); submittedRef.current = false; } finally { setSubmitting(false); }
  };

  useEffect(() => {
    if (!test || result) return undefined;
    const timer = window.setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [test, result]);
  useEffect(() => { if (test && !result && secondsLeft === 0) submit(); }, [secondsLeft]); // auto-submit when time is up

  // Integrity monitoring while the test is running: leaving the tab/window, copy and paste
  useEffect(() => {
    if (!test || result) return undefined;
    const onVisibility = () => {
      if (document.hidden) { awaySince.current = Date.now(); leftOnQuestion.current = leftOnQuestion.current || visibleQuestion(); return; }
      const away = awaySince.current ? Date.now() - awaySince.current : 0;
      awaySince.current = null;
      report('tab_hidden', away);
      proctor.snapshot('tab_hidden');
      replaceLeftQuestion();
      warn(`You left the test tab (${Math.round(away / 1000)}s). That question was replaced with a new one. This is recorded and shown to the recruiter.`);
    };
    const onBlur = () => { if (!document.hidden) { awaySince.current = Date.now(); leftOnQuestion.current = visibleQuestion(); } };
    const onFocus = () => {
      if (document.hidden || !awaySince.current) return;
      const away = Date.now() - awaySince.current;
      awaySince.current = null;
      if (away > 1500) {
        report('window_blur', away); proctor.snapshot('window_blur'); replaceLeftQuestion();
        warn(`You switched to another window (${Math.round(away / 1000)}s). That question was replaced with a new one. This is recorded.`);
      } else { leftOnQuestion.current = null; }
    };
    const block = (type) => (event) => { event.preventDefault(); report(type); warn('Copying and pasting is disabled during the test.'); };
    const onCopy = block('copy_attempt');
    const onPaste = block('paste_attempt');
    const onContext = (event) => event.preventDefault();
    const onFullscreen = () => {
      if (!document.fullscreenElement && document.fullscreenEnabled) { setNotFullscreen(true); report('fullscreen_exit'); warn('You left full screen. Please return to full screen. This is recorded.'); }
    };
    const onKey = (event) => {
      const key = String(event.key || '').toLowerCase();
      const devtools = key === 'f12' || ((event.ctrlKey || event.metaKey) && event.shiftKey && ['i', 'j', 'c'].includes(key)) || ((event.ctrlKey || event.metaKey) && key === 'u');
      if (devtools) { event.preventDefault(); report('devtools_attempt'); warn('Developer tools are not allowed during the test. This is recorded.'); }
    };
    document.addEventListener('fullscreenchange', onFullscreen);
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCopy);
    document.addEventListener('paste', onPaste);
    document.addEventListener('contextmenu', onContext);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCopy);
      document.removeEventListener('paste', onPaste);
      document.removeEventListener('contextmenu', onContext);
      document.removeEventListener('fullscreenchange', onFullscreen);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [test, result]);

  const answered = Object.keys(answers).length;
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-50" role="dialog" aria-modal="true" aria-label="Online assessment">
      <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <p className="flex-1 font-extrabold text-slate-900">Online assessment</p>
        {test && !result && warnings > 0 && <span className="rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-800">⚠ {warnings} warning{warnings > 1 ? 's' : ''}</span>}
        {test && !result && <span className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold ${secondsLeft < 60 ? 'bg-red-100 text-red-700' : 'bg-blue-50 text-blue-800'}`}><Timer size={16} /> {mm}:{ss}</span>}
        {(!started || result || error) && <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close"><X size={20} /></button>}
      </header>
      {warning && <div className="bg-amber-500 px-4 py-2 text-center text-sm font-bold text-white" role="alert">{warning}</div>}
      {test && !result && proctor.cameraLost && (
        <div className="flex flex-wrap items-center justify-center gap-3 bg-red-600 px-4 py-2 text-sm font-bold text-white" role="alert">
          Camera is off. Turn it on to continue the test.
          <button type="button" onClick={proctor.startCamera} className="rounded-lg bg-white px-3 py-1 text-red-700">Turn camera on</button>
        </div>
      )}
      {test && !result && notFullscreen && (
        <div className="flex flex-wrap items-center justify-center gap-3 bg-slate-900 px-4 py-2 text-sm font-bold text-white">
          Please stay in full screen.
          <button type="button" onClick={goFullscreen} className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1 text-slate-900"><Maximize size={14} /> Full screen</button>
        </div>
      )}
      {started && !result && (
        <div className={`fixed bottom-4 left-4 z-[60] w-28 overflow-hidden rounded-xl border-2 border-white bg-slate-900 shadow-xl sm:w-36 ${test ? '' : 'hidden'}`} aria-label="Your camera">
          <video ref={proctor.videoRef} muted playsInline autoPlay className="aspect-[4/3] w-full -scale-x-100 object-cover" />
          <span className="absolute left-1.5 top-1.5 flex items-center gap-1 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />{proctor.aiReady ? 'AI proctored' : 'Live'}</span>
        </div>
      )}
      <main className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto max-w-3xl">
          {error && <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{error}</p>}

          {/* Rules shown before the timer starts */}
          {!started && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
              <h3 className="text-xl font-extrabold text-slate-900">Before you start</h3>
              <p className="mt-1 text-sm text-slate-500">Read and tick every rule. The test opens only after you accept all of them.</p>
              <ul className="mt-4 space-y-2">
                {TEST_RULES.map((rule, index) => (
                  <li key={index}>
                    <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm leading-6 transition ${accepted[index] ? 'border-emerald-200 bg-emerald-50/60' : 'border-slate-200 bg-white hover:border-blue-200'}`}>
                      <input type="checkbox" checked={Boolean(accepted[index])} onChange={(e) => setAccepted((cur) => ({ ...cur, [index]: e.target.checked }))} className="mt-1 h-4 w-4 shrink-0 accent-blue-600" />
                      <span className="text-slate-700">{rule}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex flex-col gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center">
                <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden rounded-xl bg-slate-900 sm:w-48">
                  <video ref={proctor.videoRef} muted playsInline autoPlay className={`h-full w-full -scale-x-100 object-cover ${proctor.cameraReady ? '' : 'hidden'}`} />
                  {!proctor.cameraReady && <div className="flex h-full items-center justify-center text-slate-400"><Camera size={32} /></div>}
                </div>
                <div className="min-w-0 flex-1 space-y-2 text-sm">
                  {proctor.cameraReady
                    ? <p className="font-bold text-emerald-700">✓ Camera is on. Sit facing the screen with your face clearly visible and well lit.</p>
                    : <button type="button" onClick={proctor.startCamera} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 font-bold text-white"><Camera size={16} /> Turn on camera</button>}
                  {proctor.cameraError && <p className="text-red-600">{proctor.cameraError}</p>}
                  <p className="text-xs leading-5 text-slate-500"><strong className="text-slate-700">Your privacy:</strong> the AI check runs on your own device; video is never sent or recorded. Only small photos are saved, encrypted, visible only to the recruiter of this job, and deleted automatically after 90 days. No audio is used and nothing is used to train AI.</p>
                </div>
              </div>
              <div className="mt-6 flex flex-wrap gap-2">
                <button type="button" onClick={begin} disabled={!proctor.cameraReady || !allAccepted} className="rounded-xl bg-blue-600 px-6 py-3 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">I understand · Start test</button>
                <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-6 py-3 font-bold text-slate-700 hover:bg-slate-50">Not now</button>
              </div>
            </div>
          )}

          {started && !test && !error && <p className="flex items-center gap-2 text-slate-500"><Loader2 className="animate-spin" size={18} /> Opening your test...</p>}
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
            <div className="select-none">
              <p className="mb-4 text-sm text-slate-500">Answer all questions, then submit. The test submits automatically when the timer reaches zero. {answered}/{test.questions.length} answered.</p>
              <ol className="space-y-4">
                {test.questions.map((q, i) => (
                  <li key={q.id} data-qid={q.id} className={`rounded-2xl border bg-white p-5 ${replacedIds[q.id] ? 'border-amber-300 ring-2 ring-amber-100' : 'border-slate-200'}`}>
                    {replacedIds[q.id] && <p className="mb-2 text-xs font-bold text-amber-700">New question: you left the test while on this question.</p>}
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
            </div>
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
    <p>We look forward to welcoming you to the team.</p><p class="muted">Issued via Talquev</p>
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

  const load = () => apiRequest(`/api/applications/${applicationId}/journey`).then(setJourney).catch((e) => setError(friendlyError(e)));
  useEffect(() => { load(); }, [applicationId]);

  const respond = async (accept) => {
    setResponding(true);
    try { await apiRequest(`/api/applications/${applicationId}/offer/respond`, { method: 'POST', body: JSON.stringify({ accept }) }); await load(); }
    catch (e) { setError(friendlyError(e)); } finally { setResponding(false); }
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
      <ol className="no-scrollbar mt-4 flex gap-0 overflow-x-auto px-2 pb-2 pt-1.5">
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
          <p className="mt-2 text-xs text-slate-400">Tip: open Talquev AI (bottom-right) and ask for a mock interview for this role.</p>
        </div>
      )}

      {testOpen && <TestRunner applicationId={applicationId} onClose={() => setTestOpen(false)} onSubmitted={load} />}
    </div>
  );
}
