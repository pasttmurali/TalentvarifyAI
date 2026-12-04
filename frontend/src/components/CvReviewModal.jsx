import React, { useState } from 'react';
import { AlertCircle, Award, Briefcase, CheckCircle2, FolderGit2, GraduationCap, Plus, Users, X } from 'lucide-react';
import { friendlyError } from '../services/api';
import MoreList from './MoreList';

const split = (value) => String(value || '').split(',').map((item) => item.trim()).filter(Boolean);

function SkillEditor({ label, skills, setSkills, tone }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const values = split(draft);
    const lower = skills.map((s) => s.toLowerCase());
    setSkills([...skills, ...values.filter((v) => !lower.includes(v.toLowerCase()))]);
    setDraft('');
  };
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{label} <span className="font-normal normal-case text-slate-400">({skills.length})</span></p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <MoreList items={skills} limit={15} render={(skill) => (
          <span key={skill} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>
            {skill}
            <button type="button" onClick={() => setSkills(skills.filter((s) => s !== skill))} aria-label={`Remove ${skill}`} className="rounded-full p-0.5 hover:bg-black/10"><X size={12} /></button>
          </span>
        )} />
        {!skills.length && <span className="text-xs text-slate-400">None found. Add them below.</span>}
      </div>
      <div className="mt-2 flex gap-2">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
          placeholder="Add a missing skill (comma-separate several)" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm" />
        <button type="button" onClick={add} className="rounded-xl bg-slate-900 px-3 text-white" aria-label={`Add ${label}`}><Plus size={16} /></button>
      </div>
    </div>
  );
}

function Input({ label, value, onChange, type = 'text', multiline = false }) {
  const className = 'mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm';
  return (
    <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
      {label}
      {multiline
        ? <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={3} className={`${className} normal-case tracking-normal`} />
        : <input type={type} value={value} onChange={(e) => onChange(e.target.value)} className={`${className} normal-case tracking-normal`} />}
    </label>
  );
}

/**
 * Review screen shown after CV extraction. The candidate checks and corrects what the AI
 * extracted before it is saved to the profile.
 *   update   - the profile fields that would be saved
 *   records  - extracted experience / education / projects (read-only summary)
 *   onConfirm(finalUpdate), onCancel()
 */
export default function CvReviewModal({ update, records = {}, fileName, onConfirm, onCancel, saving = false }) {
  // AI output can exceed the profile limits (headline 150, skill 60 chars): trim it so saving works
  const fit = (text, max) => { const s = String(text || '').trim(); return s.length <= max ? s : `${s.slice(0, max - 1).replace(/[\s,;:.-]+\S*$/, '')}…`; };
  const [saveError, setSaveError] = useState('');
  const [fields, setFields] = useState({
    name: fit(update.name, 100), headline: fit(update.headline, 150), phone: update.phone || '', location: update.location || '',
    bio: update.bio || '', experience: update.experience ?? '', linkedinUrl: update.linkedinUrl || '', githubUrl: update.githubUrl || '', portfolioUrl: update.portfolioUrl || '',
  });
  const [technical, setTechnical] = useState(split(update.technicalSkills).filter((s) => s.length <= 60));
  const [soft, setSoft] = useState(split(update.softSkills).filter((s) => s.length <= 60));
  const set = (key) => (value) => setFields((current) => ({ ...current, [key]: value }));

  const confirm = async () => {
    const combined = Array.from(new Set([...technical, ...soft])).join(', ');
    setSaveError('');
    try {
      await onConfirm({
        ...update, ...fields,
        experience: fields.experience === '' ? 0 : Number(fields.experience),
        technicalSkills: technical.join(', '), softSkills: soft.join(', '), skills: combined,
      });
    } catch (error) {
      setSaveError(friendlyError(error, 'Could not save your profile. Please check the fields and try again.'));
    }
  };

  const experience = records.experience || [];
  const education = records.education || [];
  const projects = records.projects || [];
  const certifications = records.certifications || [];
  const references = records.references || [];

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-slate-950/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="cv-review-title">
      <div className="flex h-[100dvh] w-full max-w-3xl flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92dvh] sm:rounded-3xl">
        <div className="shrink-0 border-b border-slate-100 px-4 py-4 sm:px-6 sm:py-5">
          <h3 id="cv-review-title" className="flex items-center gap-2 text-lg font-extrabold text-slate-900 sm:text-xl"><CheckCircle2 className="shrink-0 text-emerald-500" size={22} /> Check your CV details</h3>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">We read <strong className="break-all">{fileName}</strong> with AI. Please check everything below, fix mistakes, remove wrong skills and add missing ones, then save.</p>
          <p className="mt-3 hidden items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 sm:flex">
            <AlertCircle size={15} className="mt-0.5 shrink-0" /> AI extraction can miss details or guess wrong, especially for designed or scanned CVs. Recruiters see what you save here.
          </p>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
          <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 sm:hidden">
            <AlertCircle size={15} className="mt-0.5 shrink-0" /> AI extraction can miss details or guess wrong, especially for designed or scanned CVs. Recruiters see what you save here.
          </p>
          <section className="grid gap-4 sm:grid-cols-2">
            <Input label="Full name" value={fields.name} onChange={set('name')} />
            <Input label="Professional headline" value={fields.headline} onChange={set('headline')} />
            <Input label="Phone" value={fields.phone} onChange={set('phone')} />
            <Input label="Location" value={fields.location} onChange={set('location')} />
            <Input label="Experience (years)" type="number" value={fields.experience} onChange={set('experience')} />
            <Input label="GitHub URL" value={fields.githubUrl} onChange={set('githubUrl')} />
            <Input label="LinkedIn URL" value={fields.linkedinUrl} onChange={set('linkedinUrl')} />
            <Input label="Portfolio URL" value={fields.portfolioUrl} onChange={set('portfolioUrl')} />
            <div className="sm:col-span-2"><Input label="About me" value={fields.bio} onChange={set('bio')} multiline /></div>
          </section>

          <section className="space-y-5 rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
            <SkillEditor label="Technical skills" skills={technical} setSkills={setTechnical} tone="bg-blue-50 text-blue-800 ring-1 ring-blue-100" />
            <SkillEditor label="Soft skills" skills={soft} setSkills={setSoft} tone="bg-indigo-50 text-indigo-800 ring-1 ring-indigo-100" />
          </section>

          {(experience.length > 0 || education.length > 0 || projects.length > 0 || certifications.length > 0 || references.length > 0) && (
            <section>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Also found in your CV</p>
              <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {[[Briefcase, 'Work experience', experience.map((e) => `${e.role || e.position || 'Role'}${e.company ? ` · ${e.company}` : ''}${e.duration_months ? ` (${Math.round(e.duration_months / 12 * 10) / 10} yrs)` : ''}`)],
                  [GraduationCap, 'Education', education.map((e) => e.qualification || e.degree || e.institution || 'Education')],
                  [FolderGit2, 'Projects', projects.map((p) => p.name || 'Project')],
                  [Award, 'Certifications', certifications.map((c) => `${c.name || 'Certificate'}${c.issuer ? ` · ${c.issuer}` : ''}`)],
                  [Users, 'References', references.map((r) => `${r.name}${r.title ? ` · ${r.title}` : ''}${r.organization ? `, ${r.organization}` : ''}`)]].map(([Icon, label, items]) => (
                  <div key={label} className="min-w-0 rounded-2xl border border-slate-200 p-3 text-sm">
                    <p className="flex items-center gap-1.5 font-bold text-slate-800"><Icon size={15} className="text-blue-500" /> {label} ({items.length})</p>
                    <ul className="mt-1.5 space-y-1 text-xs text-slate-600">{items.slice(0, 5).map((item, i) => <li key={i} className="break-words [overflow-wrap:anywhere]">• {item}</li>)}</ul>
                    {!items.length && <p className="mt-1 text-xs text-slate-400">None found</p>}
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-400">You can edit or add work experience, education and projects after saving, in the profile sections below.</p>
            </section>
          )}
        </div>

        {saveError && <p role="alert" className="mx-4 mt-3 flex shrink-0 sm:mx-6 items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700"><AlertCircle size={16} className="mt-0.5 shrink-0" /> {saveError}</p>}
        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-slate-100 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-6 sm:py-4">
          <button type="button" disabled={saving} onClick={onCancel} className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60">Don't update my profile</button>
          <button type="button" disabled={saving || !fields.name.trim()} onClick={confirm} className="rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-bold text-white disabled:opacity-60">{saving ? 'Saving...' : 'Looks good, save to profile'}</button>
        </div>
      </div>
    </div>
  );
}
