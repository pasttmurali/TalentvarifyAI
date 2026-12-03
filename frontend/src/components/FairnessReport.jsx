import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, Scale } from 'lucide-react';
import { apiRequest, friendlyError } from '../services/api';

function Stat({ label, value, tone = 'text-slate-900' }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-extrabold ${tone}`}>{value}</p>
    </div>
  );
}

function Bar({ value, max, flagged = false }) {
  const width = max ? Math.max(2, (value / max) * 100) : 0;
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
      <div className={`h-full rounded-full ${flagged ? 'bg-amber-500' : 'bg-blue-500'}`} style={{ width: `${width}%` }} />
    </div>
  );
}

/**
 * Fairness & funnel report for one job (jobId) or all of the recruiter's jobs (jobId = "all").
 */
export default function FairnessReport({ jobId = 'all' }) {
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setReport(null); setError('');
    apiRequest(`/api/fairness-report?job_id=${encodeURIComponent(jobId)}`).then(setReport).catch((e) => setError(friendlyError(e)));
  }, [jobId]);

  if (error) return <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>;
  if (!report) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" /> Building fairness report...</p>;

  const { summary } = report;
  const maxBand = Math.max(1, ...report.score_distribution.map((b) => b.count));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-50 text-blue-700"><Scale size={22} /></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-extrabold text-slate-900">Fairness & funnel report</h3>
          <p className="text-sm text-slate-500">{report.scope} · checks whether comparable groups of candidates move forward at similar rates.</p>
        </div>
      </div>

      {/* Headline result */}
      {summary.applicants === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">No applications yet. The report fills in as candidates apply and move through the pipeline.</p>
      ) : report.flags.length ? (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="flex items-center gap-2 font-bold"><AlertTriangle size={18} /> {report.flags.length} group{report.flags.length > 1 ? 's' : ''} need review</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">{report.flags.map((flag) => <li key={flag}>{flag}</li>)}</ul>
          <p className="mt-2 text-xs text-amber-800">Review the decisions for these groups. A flag means "check", not proof of bias.</p>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">
          <CheckCircle2 size={18} /> No group falls below the four-fifths (80%) threshold{summary.applicants < 10 ? ', but there is still little data' : ''}.
        </div>
      )}

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Applicants" value={summary.applicants} />
        <Stat label="Moved past screening" value={summary.progressed} tone="text-blue-700" />
        <Stat label="Rejected" value={summary.rejected} />
        <Stat label="Average / median score" value={`${summary.average_score} / ${summary.median_score}`} />
        <Stat label="Recruiter score overrides" value={summary.score_overrides} />
        <Stat label="Rejected despite higher score" value={summary.inconsistent_rejections} tone={summary.inconsistent_rejections ? 'text-amber-600' : 'text-slate-900'} />
      </div>
      {summary.inconsistent_rejections > 0 && (
        <p className="-mt-3 text-xs text-slate-500">"Rejected despite higher score" counts rejected candidates whose match score was higher than the lowest-scoring candidate who moved forward. This can be fine (for example, a weak interview), but the reasons should be recorded.</p>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Funnel */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h4 className="font-bold text-slate-900">Hiring funnel</h4>
          <div className="mt-4 space-y-3">
            {report.funnel.map((step) => (
              <div key={step.stage} className="grid grid-cols-[120px_1fr_70px] items-center gap-3 text-sm">
                <span className="truncate font-semibold text-slate-700">{step.stage}</span>
                <Bar value={step.reached} max={summary.applicants} />
                <span className="text-right text-slate-500">{step.reached} · {step.rate}%</span>
              </div>
            ))}
            {!report.funnel.length && <p className="text-sm text-slate-400">No data yet.</p>}
          </div>
        </section>

        {/* Score distribution */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h4 className="font-bold text-slate-900">Match score distribution</h4>
          <div className="mt-4 flex h-40 items-end gap-3">
            {report.score_distribution.map((band) => (
              <div key={band.band} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-xs font-bold text-slate-600">{band.count}</span>
                <div className="w-full rounded-t-lg bg-gradient-to-t from-blue-600 to-blue-400" style={{ height: `${(band.count / maxBand) * 100}%`, minHeight: band.count ? 6 : 2 }} />
                <span className="text-[11px] text-slate-500">{band.band}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Group tables */}
      <div className="grid gap-6 lg:grid-cols-2">
        {Object.entries(report.groups).map(([dimension, groups]) => {
          const best = Math.max(1, ...groups.map((g) => g.selection_rate));
          return (
            <section key={dimension} className="rounded-2xl border border-slate-200 bg-white p-5">
              <h4 className="font-bold text-slate-900">{dimension}</h4>
              <div className="mt-3 space-y-3">
                {groups.map((g) => (
                  <div key={g.group} className="text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 truncate font-semibold text-slate-700">
                        {g.flag && <AlertTriangle size={14} className="shrink-0 text-amber-500" />}{g.group}
                      </span>
                      <span className="shrink-0 text-xs text-slate-500">{g.progressed}/{g.applicants} selected · avg {g.average_score}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <Bar value={g.selection_rate} max={best} flagged={g.flag} />
                      <span className={`w-24 shrink-0 text-right text-xs font-bold ${g.flag ? 'text-amber-600' : 'text-slate-600'}`}>
                        {g.selection_rate}%{g.impact_ratio !== null ? ` · ${Math.round(g.impact_ratio * 100)}%` : ''}
                      </span>
                    </div>
                    {!g.enough_data && <p className="mt-0.5 text-[11px] text-slate-400">Fewer than {report.method.minimum_group_size} applicants: not enough data to judge.</p>}
                  </div>
                ))}
                {!groups.length && <p className="text-sm text-slate-400">No data yet.</p>}
              </div>
            </section>
          );
        })}
      </div>

      {/* Method */}
      <section className="rounded-2xl border border-blue-100 bg-blue-50/60 p-5 text-sm text-slate-700">
        <p className="flex items-center gap-2 font-bold text-slate-900"><Info size={17} className="text-blue-600" /> How to read this report</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>{report.method.selection}</li>
          <li>{report.method.rule} The second percentage next to each group is this ratio.</li>
          <li>{report.method.limits}</li>
        </ul>
      </section>
    </div>
  );
}
