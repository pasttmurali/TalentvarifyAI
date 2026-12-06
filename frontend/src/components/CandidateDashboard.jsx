import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Briefcase, CheckCircle, Clock3, FileText, Loader2, MapPin, Search, Target, Trash2, Upload, X } from 'lucide-react';
import { apiForm, apiRequest, friendlyError } from '../services/api';
import ApplicationJourney from './ApplicationJourney';
import CvReviewModal from './CvReviewModal';
import JobImage from './JobImage';
import { fmt, revealOnOpen, skillLabel } from '../services/format';
import MoreList from './MoreList';

// =========================================================================================
// FILE: CandidateDashboard.jsx
// PURPOSE: Candidate portal to browse jobs, upload CVs, view AI match scores, and apply.
// =========================================================================================

export default function CandidateDashboard({ jobs = [], user, token, applications = [], onSaveProfile, onApply, onWithdraw, onNavigateProfile, initialJobId = '', onInitialJobOpened, focusApplication = null }) {
  // ---------------------------------------------------------------------------------------
  // STEP 1: REFS & DOM ANCHORS
  // WHY THIS STEP:
  // - 'fileInputRef': Provides programmatic access to the hidden file input element.
  // - 'applicationsRef': Enables smooth auto-scrolling to the applications history section.
  // ---------------------------------------------------------------------------------------
  const fileInputRef = useRef(null);
  const applicationsRef = useRef(null);
  const [selectedJobId, setSelectedJobId] = useState(() => (initialJobId && jobs.some((job) => job.id === initialJobId) ? initialJobId : jobs[0]?.id || null));
  const [resumeJobTitle, setResumeJobTitle] = useState('');
  const jobDetailsRef = useRef(null);

  // If the visitor clicked "Apply now" on the landing page, open that job right after sign-in
  useEffect(() => {
    if (!initialJobId) return;
    const job = jobs.find((item) => item.id === initialJobId);
    if (!job) return;
    setSelectedJobId(job.id);
    setResumeJobTitle(job.title);
    onInitialJobOpened?.();
    window.setTimeout(() => jobDetailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250);
  }, [initialJobId, jobs]);
  const [cvText, setCvText] = useState('');
  const [cvReview, setCvReview] = useState(null); // extracted CV details waiting for the candidate to confirm
  const [cvReviewSaving, setCvReviewSaving] = useState(false);
  const [fileName, setFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const [importStep, setImportStep] = useState(0);
  const [importElapsed, setImportElapsed] = useState(0);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [searchDraft, setSearchDraft] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [applied, setApplied] = useState(false);
  const [alreadyAppliedModal, setAlreadyAppliedModal] = useState(false);
  const [noSkillsModal, setNoSkillsModal] = useState(false);
  const selectedJob = jobs.find((job) => job.id === selectedJobId) || jobs[0];
  const hasProfileSkills = Boolean(
    String(user?.technicalSkills || '').trim() ||
    String(user?.softSkills || '').trim()
  );
  const jobSkills = selectedJob?.skills || 'React, JavaScript, Tailwind, TypeScript, Next.js';
  const filteredJobs = jobs.filter((job) => {
    const query = searchQuery.trim().toLowerCase();
    return !query || [job.title, job.company, job.location, job.type, job.skills].some((value) => String(value || '').toLowerCase().includes(query));
  });
  const existingApplication = applications.find((item) => item.jobId === selectedJob?.id && !['Withdrawn', 'Application Withdrawn'].includes(item.status));
  useEffect(() => {
    if (!existingApplication) setApplied(false);
  }, [existingApplication]);

  const mergeSkills = (existing, extracted) => {
    const merged = [];
    const seen = new Set();
    [...String(existing || '').split(','), ...extracted].forEach((skill) => {
      const clean = String(skill).trim();
      const key = clean.toLowerCase();
      if (clean && !seen.has(key)) { seen.add(key); merged.push(clean); }
    });
    return merged.join(', ');
  };

  // ---------------------------------------------------------------------------------------
  // STEP 2: CV UPLOAD & GEMINI AI EXTRACTION PIPELINE
  // WHY THIS STEP:
  // - Validates file format (PDF, DOCX, TXT, images) and size limit (<= 10MB).
  // - Sends file to /api/import-cv where backend extracts text & runs Gemini AI entity parser.
  // - Merges extracted hard & soft skills into candidate profile without overwriting existing data.
  // ---------------------------------------------------------------------------------------
  const handleImport = async (file) => {
    if (!file) return;
    const extension = file.name.split('.').pop()?.toLowerCase();
    if (!['pdf', 'docx', 'txt', 'jpg', 'jpeg', 'png', 'webp'].includes(extension)) { setError('Please choose a PDF, DOCX, TXT, JPG, PNG, or WebP file.'); return; }
    if (file.size > 10 * 1024 * 1024) { setError('CV file must be 10 MB or smaller.'); return; }
    setImporting(true); setError(''); setMessage(''); setResult(null);
    setImportStep(0); setImportElapsed(0);
    const importStepTimer = setInterval(() => setImportStep((s) => (s + 1) % 4), 4000);
    const importElapsedTimer = setInterval(() => setImportElapsed((e) => e + 1), 1000);
    try {
      const uploadData = new FormData(); uploadData.append('file', file);
      const imported = await apiForm(`/api/import-cv?token=${encodeURIComponent(token)}`, uploadData);

      let details, extractedTech, extractedSoft, extractedSkills;

      if (imported.structured_extraction) {
        // Primary path: use the full Gemini-parsed CV structure
        const extracted = imported.structured_extraction;
        extractedTech = (extracted.technical_skills || []).map((item) => (typeof item === 'object' ? item.skill : item)).filter(Boolean);
        extractedSoft = (extracted.soft_skills || []).map((item) => (typeof item === 'object' ? item.skill : item)).filter(Boolean);
        extractedSkills = [...extractedTech, ...extractedSoft];
        const months = (extracted.experience || []).reduce((sum, item) => sum + Number(item.duration_months || 0), 0);
        const expYears = extracted.personal_info?.experience_years != null
          ? Number(extracted.personal_info.experience_years)
          : (months ? Math.round((months / 12) * 10) / 10 : 0);
        details = {
          name: extracted.personal_info?.full_name || '',
          headline: extracted.personal_info?.headline || extracted.personal_info?.professional_title || '',
          phone: extracted.personal_info?.phone || '',
          location: extracted.personal_info?.location || '',
          bio: extracted.personal_info?.bio || extracted.professional_summary || '',
          experience: expYears,
          technical_skills: extractedTech,
          soft_skills: extractedSoft,
          linkedinUrl: extracted.social_links?.linkedin_url || imported.candidate_profile?.social_links?.linkedin_url || '',
          githubUrl: extracted.social_links?.github_url || imported.candidate_profile?.social_links?.github_url || '',
          portfolioUrl: extracted.social_links?.portfolio_url || imported.candidate_profile?.social_links?.portfolio_url || '',
        };
      } else {
        // Fallback: call analyze-cv when no structured extraction was returned
        const analysisData = new FormData();
        analysisData.append('job_title', selectedJob?.title || 'General Candidate Profile');
        analysisData.append('job_skills', jobSkills);
        analysisData.append('cv_text', imported.text);
        analysisData.append('candidate_experience', Number(user.experience || 0));
        analysisData.append('required_experience', Number(selectedJob?.experience || 0));
        const analysis = await apiForm('/api/analyze-cv', analysisData);
        details = analysis.profile_details || {};
        extractedTech = details.technical_skills || [];
        extractedSoft = details.soft_skills || [];
        extractedSkills = analysis.extracted_skills || [...extractedTech, ...extractedSoft];
        // Only the extracted profile details are used here. The official job-match score comes
        // from "Analyze & Apply", so this older analysis score is intentionally not displayed.
      }

      const newTechSkills = mergeSkills(user.technicalSkills || '', extractedTech);
      const newSoftSkills = mergeSkills(user.softSkills || '', extractedSoft);
      const combinedSkills = mergeSkills(user.skills, [...extractedSkills, ...extractedTech, ...extractedSoft]);

      const profileUpdate = {
        ...(details.name ? { name: details.name } : {}),
        technicalSkills: newTechSkills,
        softSkills: newSoftSkills,
        skills: combinedSkills,
        headline: details.headline || user.headline || '',
        phone: details.phone || user.phone || '',
        location: details.location || user.location || '',
        bio: details.bio || user.bio || '',
        experience: details.experience != null && Number(details.experience) > 0
          ? Number(details.experience)
          : Math.max(Number(user.experience || 0), 0),
        cvFileName: imported.filename || file.name,
        cvImportedAt: new Date().toISOString(),
        ...(details.linkedinUrl ? { linkedinUrl: details.linkedinUrl } : {}),
        ...(details.githubUrl ? { githubUrl: details.githubUrl } : {}),
        ...(details.portfolioUrl ? { portfolioUrl: details.portfolioUrl } : {}),
      };
      setCvText(imported.text); setFileName(imported.filename || file.name);
      // Let the candidate check and correct the extracted details before saving
      const extracted = imported.structured_extraction || {};
      setCvReview({
        update: { name: user.name || '', ...profileUpdate },
        fileName: imported.filename || file.name,
        records: { experience: extracted.experience || [], education: extracted.education || [], projects: extracted.projects || [], certifications: extracted.certifications || [], references: extracted.references || [] },
      });
    } catch (err) { setError(friendlyError(err) || 'CV processing failed. Please check the backend.'); }
    finally {
      setImporting(false);
      clearInterval(importStepTimer); clearInterval(importElapsedTimer);
      setImportStep(0); setImportElapsed(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };


  const profileText = [
    `Candidate: ${user.name || ''}`,
    `Professional headline: ${user.headline || ''}`,
    `Technical Skills: ${user.technicalSkills || ''}`,
    `Soft Skills: ${user.softSkills || ''}`,
    `Experience: ${user.experience || 0} years`,
    `About: ${user.bio || ''}`,
    `Location: ${user.location || ''}`,
  ].join('\n');

  // ---------------------------------------------------------------------------------------
  // STEP 3: CANDIDATE-TO-JOB AI MATCH EVALUATION
  // WHY THIS STEP:
  // - Verifies candidate has registered skills before running AI analysis.
  // - Calls POST /api/jobs/{id}/candidate-evaluation to run rule-based and AI scoring.
  // - Calculates match percentage, skill overlaps, missing gaps, and experience fit.
  // ---------------------------------------------------------------------------------------
  const analyze = async () => {
    if (!selectedJob) { setError('Please select a job first.'); return; }
    if (existingApplication || applied) {
      setAlreadyAppliedModal(true);
      setError('You have already applied for this job.');
      return;
    }
    const hasProfileSkills = Boolean(
      String(user.technicalSkills || '').trim() ||
      String(user.softSkills || '').trim()
    );
    if (!hasProfileSkills) {
      setResult(null);
      setNoSkillsModal(true);
      setError('Please add and save skills in your profile before running analysis.');
      return;
    }
    setLoading(true); setError('');
    try {
      const analysis = await apiRequest(`/api/jobs/${selectedJob.id}/candidate-evaluation?token=${encodeURIComponent(token)}`, { method: 'POST' });
      setResult(analysis);
    } catch (err) { setError(friendlyError(err) || 'Could not connect to the analysis service.'); }
    finally { setLoading(false); }
  };

  const showApplications = () => {
    setAlreadyAppliedModal(false);
    setTimeout(() => applicationsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };

  // ---------------------------------------------------------------------------------------
  // STEP 4: JOB APPLICATION SUBMISSION & PROFILE SNAPSHOT
  // WHY THIS STEP:
  // - Submits application to MongoDB with candidate's immutable profile snapshot at apply time.
  // - Stores match score breakdown so recruiters can view why candidate was ranked high/low.
  // - Updates UI state to 'Applied' and scrolls to the applications tracker.
  // ---------------------------------------------------------------------------------------
  const confirmApplication = async () => {
    if (!selectedJob || !result || existingApplication) return;
    setLoading(true); setError('');
    try {
      await onApply({
        jobId: selectedJob.id, jobTitle: selectedJob.title, company: selectedJob.company, location: selectedJob.location,
        score: result.score, matchedSkills: result.matched_skills || [],
        requiredSkills: jobSkills.split(',').map((skill) => skill.trim()).filter(Boolean),
        requiredExperience: Number(selectedJob.experience || 0), candidateExperience: Number(user.experience || 0), analysis: result,
        candidateSnapshot: { name: user.name || '', headline: user.headline || '', phone: user.phone || '', location: user.location || '',
          skills: [user.technicalSkills, user.softSkills].filter(Boolean).join(', '), technicalSkills: user.technicalSkills || '',
          softSkills: user.softSkills || '', experience: Number(user.experience || 0), cvFileName: fileName || user.cvFileName || '',
          portfolioUrl: user.portfolioUrl || '', linkedinUrl: user.linkedinUrl || '' },
      });
      setApplied(true);
      setTimeout(() => applicationsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    } catch (err) {
      setApplied(false);
      setError(friendlyError(err) || 'Application could not be submitted.');
    } finally { setLoading(false); }
  };

  const removeProfileSkill = async (key, skillToRemove) => {
    const existing = user[key] || '';
    const updatedList = existing.split(',').map((s) => s.trim()).filter((s) => s && s.toLowerCase() !== skillToRemove.toLowerCase());
    const updatedStr = updatedList.join(', ');

    const tech = key === 'technicalSkills' ? updatedStr : (user.technicalSkills || '');
    const soft = key === 'softSkills' ? updatedStr : (user.softSkills || '');
    const combined = Array.from(new Set([...tech.split(','), ...soft.split(',')])).map((s) => s.trim()).filter(Boolean).join(', ');

    const kind = key === 'technicalSkills' ? 'technical' : 'soft';
    try {
      await apiRequest(`/api/candidates/me/skills?skill=${encodeURIComponent(skillToRemove)}&kind=${kind}&token=${encodeURIComponent(token)}`, { method: 'DELETE' });
      await onSaveProfile({ [key]: updatedStr, skills: combined });
    } catch (error) { setError(friendlyError(error)); }
  };

  return <div className="min-w-0 space-y-6 sm:space-y-8">
    {cvReview && <CvReviewModal update={cvReview.update} records={cvReview.records} fileName={cvReview.fileName} saving={cvReviewSaving}
      onCancel={() => { setCvReview(null); setMessage('CV uploaded. Your profile details were not changed.'); }}
      onConfirm={async (finalUpdate) => {
        setCvReviewSaving(true);
        try {
          await onSaveProfile(finalUpdate);
          setMessage(`CV details checked and saved: ${finalUpdate.technicalSkills.split(',').filter((x) => x.trim()).length} technical and ${finalUpdate.softSkills.split(',').filter((x) => x.trim()).length} soft skills.`);
          setCvReview(null);
        } catch (err) { setError(friendlyError(err) || 'Could not save your profile.'); throw err; }
        finally { setCvReviewSaving(false); }
      }} />}
    {applications.length > 0 && <div className="flex justify-end"><button type="button" onClick={showApplications} className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-bold text-blue-700 hover:bg-blue-100">My Applications ({applications.length})</button></div>}
    <section>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h2 className="text-xl font-bold">Find your next role</h2><p className="mt-1 text-sm text-slate-500">Search by title, company, skill, or location.</p></div><form onSubmit={(event)=>{event.preventDefault();setSearchQuery(searchDraft);}} className="flex w-full max-w-xl gap-2"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18}/><input value={searchDraft} onChange={(e)=>setSearchDraft(e.target.value)} placeholder="Search jobs" className="h-11 w-full rounded-lg border border-slate-300 pl-10 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"/></div><button className="h-11 rounded-lg bg-slate-900 px-5 text-sm font-bold text-white hover:bg-slate-800">Search</button></form></div>
      <div className="no-scrollbar -mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-3 pt-1">{filteredJobs.map((job) => <button key={job.id} onClick={() => { setSelectedJobId(job.id); setResult(null); setApplied(false); }} className={`w-64 shrink-0 snap-start overflow-hidden rounded-xl border text-left transition ${selectedJob?.id === job.id ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-100' : 'border-slate-200 bg-white hover:border-slate-300'}`}><JobImage src={job.imageUrl} title={job.title} className="h-28 w-full"/><div className="p-4"><p className="font-bold">{job.title}</p><p className="mt-1 text-sm text-slate-500">{job.company} · {job.location}</p><div className="mt-3 flex gap-2"><span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold">{job.type}</span><span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700">{Number(job.experience || 0)}+ yrs</span></div></div></button>)}{!filteredJobs.length&&<div className="w-full rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">No jobs match “{searchQuery}”.</div>}</div>
    </section>

    <div className="grid gap-8 md:grid-cols-2"><div className="rounded-xl border bg-white p-6 shadow-sm">
      {resumeJobTitle && selectedJob?.title === resumeJobTitle && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900 animate-fade-up">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">✓</span>
          <p className="flex-1">Welcome back! Continue your application for <strong>{resumeJobTitle}</strong>: click <strong>Analyze &amp; Apply</strong> below.</p>
          <button type="button" onClick={() => setResumeJobTitle('')} aria-label="Dismiss" className="rounded-full px-2 text-blue-700 hover:bg-blue-100">×</button>
        </div>
      )}
      <h2 ref={jobDetailsRef} className="scroll-mt-24 text-xl font-bold">{selectedJob?.title || 'Select a job'}</h2><p className="mt-1 text-slate-500">{selectedJob ? `${selectedJob.company} · ${selectedJob.location}` : 'No available job selected'}</p><p className="mt-3 text-sm font-semibold text-slate-700">Experience: {Number(selectedJob?.experience || 0)}+ years required <span className="font-normal text-slate-400">· You have {Number(user.experience || 0)} years</span></p>
      {selectedJob?.description&&<p className="mt-4 text-sm leading-6 text-slate-600">{selectedJob.description}</p>}
      <div className="my-6"><h3 className="mb-2 text-sm font-semibold">Required Skills</h3><div className="flex flex-wrap gap-2"><MoreList items={jobSkills.split(',').map((x)=>x.trim()).filter(Boolean)} limit={10} render={(skill)=><span key={skill} className="rounded-full bg-slate-100 px-2 py-1 text-xs">{skill}</span>}/></div></div>
      <div className={`mt-2 rounded-2xl border p-4 sm:p-5 ${hasProfileSkills ? 'border-slate-200 bg-slate-50/60' : 'border-amber-300 bg-amber-50/80'}`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-sm font-bold text-slate-900"><FileText size={16} className={hasProfileSkills ? 'text-blue-600' : 'text-amber-600'} /> Your CV</label>
          {hasProfileSkills
            ? <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">Profile ready</span>
            : <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800 ring-1 ring-amber-300">Needed before you can apply</span>}
        </div>
        {!hasProfileSkills && <p className="mb-3 flex items-start gap-2 text-xs leading-5 text-amber-900"><AlertCircle size={15} className="mt-0.5 shrink-0" /> Your profile has no skills yet. Upload your CV once, or add skills on your profile, to get a match score.</p>}
        {hasProfileSkills && user.cvFileName && <p className="mb-3 text-xs leading-5 text-slate-500">Current CV: <b className="text-slate-700">{user.cvFileName}</b>{user.cvImportedAt ? ` · uploaded ${new Date(user.cvImportedAt).toLocaleDateString()}` : ''}. Upload again only if your CV has changed.</p>}
        <input ref={fileInputRef} type="file" accept=".pdf,.docx,.txt,.jpg,.jpeg,.png,.webp" className="hidden" onChange={(e)=>handleImport(e.target.files?.[0])}/>
        <button type="button" disabled={importing} onClick={()=>fileInputRef.current?.click()} onDragOver={(e)=>e.preventDefault()} onDrop={(e)=>{e.preventDefault();handleImport(e.dataTransfer.files?.[0]);}} className={`w-full rounded-xl border-2 border-dashed bg-white p-6 transition disabled:opacity-60 ${hasProfileSkills ? 'border-blue-200 hover:border-blue-400 hover:bg-blue-50/50' : 'border-amber-300 hover:border-amber-500 hover:bg-amber-50'}`}>{importing?<Loader2 className="mx-auto mb-2 animate-spin text-blue-600"/>:<Upload className={`mx-auto mb-2 ${hasProfileSkills ? 'text-blue-600' : 'text-amber-600'}`}/>}
        {importing ? (
          <>
            <p className="text-sm font-bold">{['Reading CV document…','Gemini AI extracting skills & experience…','Extracting languages, certifications & projects…','Building your profile — almost done…'][importStep]}</p>
            <p className="mt-1 text-xs text-blue-500 font-medium">⏱ {importElapsed}s · Usually 15–30 seconds</p>
          </>
        ) : (
          <p className="text-sm font-bold">{user.cvFileName ? 'Upload a new CV' : 'Drop your CV or click to browse'}</p>
        )}
        <p className="mt-1 text-xs text-slate-500">PDF, DOCX, TXT or image · Max 10 MB</p></button>
        {fileName&&<div className="mt-3 flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-800"><FileText size={18}/><span className="flex-1 truncate font-semibold">{fileName}</span><button onClick={()=>{setFileName('');setCvText('');setResult(null);}}><X size={16}/></button></div>}
        {message&&<p className="mt-3 flex items-center gap-2 text-sm font-semibold text-green-600"><CheckCircle size={17}/>{message}</p>}{error&&<p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700">{error}</p>}

        {(user.technicalSkills || user.softSkills) && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
            <p className="text-xs font-bold uppercase text-slate-600">Saved Profile Skills (Gemini Extracted from your cv)</p>
            {user.technicalSkills && (
              <div>
                <p className="text-[11px] font-semibold text-indigo-600 uppercase">Technical Skills</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  <MoreList items={user.technicalSkills.split(',').map((x) => x.trim()).filter(Boolean)} limit={10} render={(skill, i) => {
                    return (
                      <span key={i} className="inline-flex items-center gap-1 rounded-md bg-indigo-100/70 border border-indigo-200 px-2 py-0.5 text-xs font-medium text-indigo-800">
                        {skill}
                        <button
                          type="button"
                          onClick={() => removeProfileSkill('technicalSkills', skill)}
                          className="text-indigo-400 hover:text-red-600 rounded p-0.5 transition"
                          title={`Remove ${skill}`}
                        >
                          <X size={11} />
                        </button>
                      </span>
                    );
                  }} />
                </div>
              </div>
            )}
            {user.softSkills && (
              <div>
                <p className="text-[11px] font-semibold text-emerald-600 uppercase">Soft Skills</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  <MoreList items={user.softSkills.split(',').map((x) => x.trim()).filter(Boolean)} limit={10} render={(skill, i) => {
                    return (
                      <span key={i} className="inline-flex items-center gap-1 rounded-md bg-emerald-100/70 border border-emerald-200 px-2 py-0.5 text-xs font-medium text-emerald-800">
                        {skill}
                        <button
                          type="button"
                          onClick={() => removeProfileSkill('softSkills', skill)}
                          className="text-emerald-400 hover:text-red-600 rounded p-0.5 transition"
                          title={`Remove ${skill}`}
                        >
                          <X size={11} />
                        </button>
                      </span>
                    );
                  }} />
                </div>
              </div>
            )}
          </div>
        )}

        <button onClick={analyze} disabled={loading||importing||!selectedJob} className={`mt-5 flex w-full items-center justify-center gap-2 rounded-lg py-3 font-bold text-white transition ${existingApplication || applied ? 'bg-amber-600 hover:bg-amber-700' : 'bg-blue-600 hover:bg-blue-700'}`}>{loading?<><Loader2 className="animate-spin" size={18}/>Analyzing with Gemini...</>:existingApplication || applied ? 'Already Applied' : 'Analyze & Apply'}</button>
      </div>
    </div>

    {hasProfileSkills && result && !existingApplication && !applied ? <div className="relative overflow-hidden rounded-xl border bg-white p-6 shadow-sm">
      <div className="absolute inset-x-0 top-0 h-1 bg-blue-600"/>
      <h3 className="mb-6 flex items-center gap-2 text-lg font-bold"><span className="rounded-lg bg-blue-100 p-1.5 text-blue-700"><Target size={18}/></span>Compatibility Analysis</h3>
      <div className="mb-6 flex items-center gap-4"><div className={`flex h-16 w-16 items-center justify-center rounded-full border-4 ${result.score>=80?'border-green-500 text-green-600':result.score>=50?'border-orange-500 text-orange-600':'border-red-500 text-red-600'}`}><b>{fmt(result.score)}%</b></div><div><p className="font-bold">{result.match_level||(result.score>=80?'Strong Match':result.score>=50?'Moderate Match':'Low Match')}</p><p className="text-sm text-slate-500">Final compatibility score for this job</p></div></div>
      <CandidateImprovementSuggestions analysis={result}/>
      <ResultBox title="Strongest Matches" text={result.strongest_matches?.map((s) => skillLabel(s, jobSkills)).join(', ')||'No strong match evidence identified'} color="green"/>
      <ResultBox title="Recommendation" text={result.recommendation?.reason||'Manual review recommended'} color="blue"/>
      <button onClick={confirmApplication} disabled={existingApplication||applied} className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 py-3 font-bold text-white hover:bg-slate-800 disabled:bg-green-600"><CheckCircle size={18}/>{existingApplication||applied?'Application submitted':'Confirm Application'}</button>
    </div> : existingApplication || applied ? <div className="flex min-h-96 flex-col items-center justify-center rounded-xl border bg-slate-50 p-6 text-center"><FileText className="mb-4 text-slate-300" size={48}/><h3 className="font-bold text-slate-500">Application Already Submitted</h3><p className="mt-2 max-w-sm text-slate-400">You have already applied for this position. You can track your status in My Applications below.</p></div>
    : <ApplyGuide hasProfileSkills={hasProfileSkills} hasCv={Boolean(user.cvFileName)} onUpload={() => fileInputRef.current?.click()} onNavigateProfile={onNavigateProfile} />}
    </div>
    
    {alreadyAppliedModal && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
        <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-amber-200">
          <div className="flex items-center gap-3 text-amber-600 mb-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 border border-amber-200">
              <AlertCircle size={26} />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">Already Applied</h3>
              <p className="text-xs text-amber-700 font-medium">Application record exists</p>
            </div>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            You have already submitted an application for <strong className="text-slate-900">{selectedJob?.title}</strong> at <strong>{selectedJob?.company}</strong>.
          </p>
          <div className="mt-3 text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-1">
            <p><span className="font-semibold text-slate-500">Current Status:</span> <span className="font-bold text-amber-700">{existingApplication?.status || 'Under review'}</span></p>
            <p className="text-[11px] text-slate-400">You can view or withdraw this application under "My Applications".</p>
          </div>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <button onClick={showApplications} className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700">View My Applications</button>
            <button
              onClick={() => setAlreadyAppliedModal(false)}
              className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800 transition"
            >
              OK, Got it
            </button>
          </div>
        </div>
      </div>
    )}

    {noSkillsModal && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
        <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-amber-200 space-y-4">
          <div className="flex items-center gap-3 text-amber-600">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 border border-amber-200 shrink-0">
              <AlertCircle size={26} />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">Skills or CV Required</h3>
              <p className="text-xs text-amber-700 font-medium">No skills found in your profile</p>
            </div>
          </div>

          <p className="text-sm text-slate-600 leading-relaxed">
            To run an AI compatibility analysis for <strong className="text-slate-900">{selectedJob?.title}</strong>, please add your skills in your profile or upload a CV first.
          </p>

          <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-200 text-xs text-slate-600 space-y-1.5">
            <p className="font-semibold text-slate-800">Choose how to add your skills:</p>
            <p>1. 📁 <strong>Upload CV</strong> — Gemini AI will automatically extract and save all your skills.</p>
            <p>2. ✏️ <strong>Profile Page</strong> — Enter your technical & soft skills manually.</p>
          </div>

          <div className="flex flex-col sm:flex-row justify-end gap-2.5 pt-2">
            <button
              onClick={() => setNoSkillsModal(false)}
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
            >
              Cancel
            </button>
            {onNavigateProfile && (
              <button
                onClick={() => {
                  setNoSkillsModal(false);
                  onNavigateProfile();
                }}
                className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-bold text-blue-700 hover:bg-blue-100 transition"
              >
                ✏️ Go to Profile
              </button>
            )}
            <button
              onClick={() => {
                setNoSkillsModal(false);
                fileInputRef.current?.click();
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700 transition"
            >
              <Upload size={14} /> Upload CV Now
            </button>
          </div>
        </div>
      </div>
    )}

    <div ref={applicationsRef} className="scroll-mt-24"><ApplicationStatus applications={applications} jobs={jobs} onWithdraw={onWithdraw} focusApplication={focusApplication}/></div>
  </div>;
}


function ResultBox({ title, text, color }) { const style={green:'border-green-100 bg-green-50 text-green-800',red:'border-red-100 bg-red-50 text-red-800',blue:'border-blue-100 bg-blue-50 text-blue-900'}; return <div className={`mb-3 rounded-lg border p-4 ${style[color]}`}><h4 className="mb-2 text-xs font-bold uppercase">{title === 'AI Suggestion' ? 'Career Guidance' : title}</h4><p className="text-sm leading-6">{text}</p></div>; }

const IMPROVEMENT_LABELS = {
  technical_skills: 'Technical skills',
  experience: 'Experience',
  projects: 'Projects',
  education: 'Education',
  certifications: 'Certifications',
  github_evidence: 'GitHub evidence',
  job_relevance: 'Job relevance',
  technical_assessment: 'Technical assessment',
  structured_interview: 'Structured interview',
};

const IMPROVEMENT_TIPS = {
  technical_skills: 'Add role-relevant skills and show where you used each one.',
  experience: 'Describe responsibilities, duration, measurable outcomes, and technologies used.',
  projects: 'Add relevant projects with your contribution, technologies, outcomes, and working links.',
  education: 'Complete the qualification, institution, field, dates, and grade where available.',
  certifications: 'Add relevant certifications with issuer, credential link, and skills covered.',
  github_evidence: 'Verify your GitHub profile and keep relevant repositories documented and public.',
  job_relevance: 'Tailor your profile evidence to the role requirements and use concrete examples.',
  technical_assessment: 'Complete the technical assessment and review the role-specific topics.',
  structured_interview: 'Prepare concise examples that explain your decisions, contribution, and results.',
};

function getCandidateImprovements(analysis = {}) {
  const improvements = [];
  const seen = new Set();
  const add = (area, suggestion) => {
    const clean = String(suggestion || '').trim();
    const key = `${area}:${clean}`.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      improvements.push({ area, suggestion: clean });
    }
  };

  (analysis.skill_gaps || []).map((skill) => skillLabel(skill)).forEach((skill) => add(
    'Skills',
    `Build practical evidence for ${skill}, then add the project, certification, or work example to your profile.`,
  ));

  const skillDetails = analysis.skill_analysis || analysis.skill_breakdown || [];
  skillDetails
    .filter((item) => ['partial', 'missing'].includes(String(item.candidate_match || item.status || '').toLowerCase()))
    .forEach((item) => add(
      item.skill || 'Skills',
      item.explanation || item.evidence || `Add clear evidence showing how you have used ${item.skill}.`,
    ));

  Object.entries(analysis.score_breakdown || {}).forEach(([category, item = {}]) => {
    const score = Number(item.score ?? item.weighted_score ?? 0);
    const maximum = Number(item.max ?? item.maximum_score ?? 0);
    if (maximum > 0 && score < maximum) {
      const area = IMPROVEMENT_LABELS[category] || category.replaceAll('_', ' ');
      const missing = Array.isArray(item.missing_evidence) ? item.missing_evidence.filter(Boolean) : [];
      add(area, missing.length ? `Add evidence for ${missing.join(', ')}.` : IMPROVEMENT_TIPS[category]);
    }
  });

  if (!improvements.length) {
    add('Profile evidence', 'Keep your projects, experience, certifications, and verified links current for future applications.');
  }
  return improvements.slice(0, 6);
}

function CandidateImprovementSuggestions({ analysis }) {
  const improvements = getCandidateImprovements(analysis);
  return <section className="mb-4 rounded-lg border border-amber-200 bg-amber-50/60 p-4">
    <h4 className="text-xs font-bold uppercase text-amber-900">How to improve</h4>
    <div className="mt-3 space-y-3">{improvements.map((item, index) => <div key={`${item.area}-${index}`} className="flex gap-3 text-sm leading-6 text-slate-700"><CheckCircle className="mt-1 shrink-0 text-amber-600" size={16}/><p><strong className="text-slate-900">{item.area}:</strong> {item.suggestion}</p></div>)}</div>
  </section>;
}

function ApplicationReview({ application }) {
  const analysis = application.enterpriseEvaluation || application.analysis || {};
  const profile = application.candidateSnapshot || {};
  return <div ref={revealOnOpen} className="scroll-mt-24 border-t border-slate-200 bg-slate-50 px-5 py-5"><h3 className="mb-5 flex items-center gap-2 text-lg font-bold text-slate-900"><span className="rounded-lg bg-blue-100 p-1.5 text-blue-700"><Target size={18}/></span>Compatibility Analysis</h3><div className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr]"><div><h4 className="text-xs font-bold uppercase text-slate-500">Submitted Profile</h4><dl className="mt-3 grid gap-3 text-sm"><div><dt className="text-xs text-slate-400">Candidate</dt><dd className="font-semibold text-slate-800">{profile.name||'Not recorded'}</dd></div><div><dt className="text-xs text-slate-400">Headline</dt><dd className="font-semibold text-slate-800">{profile.headline||'Not provided'}</dd></div><div><dt className="text-xs text-slate-400">Experience</dt><dd className="font-semibold text-slate-800">{application.candidateExperience??profile.experience??0} years / {application.requiredExperience??0} required</dd></div><div><dt className="text-xs text-slate-400">CV</dt><dd className="font-semibold text-slate-800">{profile.cvFileName||'Profile application'}</dd></div></dl></div><div><h4 className="text-xs font-bold uppercase text-slate-500">Final Score</h4><div className="mt-3 text-sm font-bold"><span className="rounded-lg bg-blue-600 px-3 py-2 text-white">{fmt(application.overallScore??application.score)}% total</span></div><div className="mt-5"><CandidateImprovementSuggestions analysis={analysis}/></div></div></div><div className="mt-5 border-t border-slate-200 pt-5"><h4 className="text-xs font-bold uppercase text-blue-700">Recommendation</h4><p className="mt-2 text-sm leading-6 text-slate-700">{analysis.recommendation?.reason||analysis.ai_suggestion||'Keep your profile evidence current and tailor it to the role requirements.'}</p></div></div>;
}

function ApplicationStatus({ applications, jobs, onWithdraw, focusApplication }) {
  const [pendingWithdrawal, setPendingWithdrawal] = useState(null);
  const [expandedId, setExpandedId] = useState(null);
  const [progressId, setProgressId] = useState(null); // application whose hiring progress is open
  // A clicked notification opens that application's progress tracker and scrolls to it
  const handledFocus = useRef(null);
  useEffect(() => {
    if (!focusApplication?.id || handledFocus.current === focusApplication.at) return;
    if (!applications.some((item) => item.id === focusApplication.id)) return;
    handledFocus.current = focusApplication.at;   // run once per click, not on every re-render
    setProgressId(focusApplication.id);
    const timer = window.setTimeout(() => {
      document.getElementById(`application-${focusApplication.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [focusApplication, applications]);
  const confirmWithdrawal = () => {
    onWithdraw(pendingWithdrawal.id);
    setPendingWithdrawal(null);
  };

  return <section>
    <div className="mb-4 flex items-end justify-between"><div><h2 className="text-xl font-bold text-slate-900">My applications</h2><p className="mt-1 text-sm text-slate-500">Track every submitted application in one place.</p></div><span className="text-sm font-semibold text-slate-500">{applications.length} total</span></div>
    <div className="grid gap-4">{applications.map((application)=>{const job=jobs.find((item)=>item.id===application.jobId);const expanded=expandedId===application.id;return <div key={application.id} id={`application-${application.id}`} className="scroll-mt-24"><ApplicationCard application={application} job={job}
      progressOpen={progressId===application.id} detailsOpen={expanded}
      onToggleProgress={()=>setProgressId(progressId===application.id?null:application.id)}
      onToggleDetails={()=>setExpandedId(expanded?null:application.id)}
      onWithdraw={()=>setPendingWithdrawal(application)}>
      {progressId===application.id&&<ApplicationJourney applicationId={application.id} candidateName={application.candidateSnapshot?.name}/>}
      {expanded&&<ApplicationReview application={application}/>}
    </ApplicationCard></div>})}{!applications.length&&<div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center"><Briefcase className="mx-auto text-slate-300" size={32}/><p className="mt-3 font-semibold text-slate-600">No applications yet</p><p className="mt-1 text-sm text-slate-400">Analyze a role and confirm your first application.</p></div>}</div>
    {pendingWithdrawal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-labelledby="withdraw-title"><div className="w-full max-w-md rounded-lg bg-white shadow-2xl"><div className="flex items-center justify-between border-b border-slate-200 px-5 py-4"><h3 id="withdraw-title" className="font-bold text-slate-900">Withdraw Application</h3><button onClick={()=>setPendingWithdrawal(null)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Close"><X size={19}/></button></div><div className="p-5"><p className="text-sm leading-6 text-slate-600">Are you sure you want to withdraw your application for <strong className="text-slate-900">{pendingWithdrawal.jobTitle}</strong>? This application record will be removed.</p><div className="mt-6 flex justify-end gap-3"><button onClick={()=>setPendingWithdrawal(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50">Cancel</button><button onClick={confirmWithdrawal} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700">Withdraw Application</button></div></div></div></div>}
  </section>;
}


/** Right-hand guide shown before analysing: how the CV, profile and Apply steps fit together. */
function ApplyGuide({ hasProfileSkills, hasCv, onUpload, onNavigateProfile }) {
  const steps = [
    ['Upload your CV once', 'AI reads your details, skills, experience, projects and certificates. It is saved to your profile and used for every job: no need to upload it again for each application.', hasCv],
    ['Check and save', 'Review what was extracted, fix anything wrong, then save it to your profile.', hasProfileSkills],
    ['Edit any time', 'On your Profile you can add skills, jobs, projects or certificates manually, and remove anything that is wrong.', false],
    ['Analyze & Apply', 'Pick a job and click Analyze & Apply to see your match score, then confirm your application.', false],
  ];
  return (
    <div className="flex min-h-96 flex-col rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <p className="text-xs font-bold uppercase tracking-wider text-blue-600">How to apply</p>
      <h3 className="mt-1 text-lg font-extrabold text-slate-900">Your profile does the work</h3>
      <ol className="mt-5 space-y-4">
        {steps.map(([title, text, done], index) => (
          <li key={title} className="flex gap-3">
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${done ? 'bg-emerald-500 text-white' : 'bg-blue-50 text-blue-700 ring-1 ring-blue-200'}`}>{done ? <CheckCircle size={16} /> : index + 1}</span>
            <div><p className="font-bold text-slate-900">{title}</p><p className="mt-0.5 text-sm leading-6 text-slate-500">{text}</p></div>
          </li>
        ))}
      </ol>
      <div className="mt-auto flex flex-wrap gap-2 pt-6">
        {!hasCv && <button type="button" onClick={onUpload} className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700"><Upload size={15} /> Upload CV</button>}
        {onNavigateProfile && <button type="button" onClick={onNavigateProfile} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">Edit profile manually</button>}
      </div>
    </div>
  );
}


// Colour per hiring stage / status (unknown statuses fall back to blue)
const STATUS_STYLES = {
  applied: ['bg-blue-50 text-blue-700 ring-blue-200', 'from-blue-400 to-blue-600'],
  screening: ['bg-indigo-50 text-indigo-700 ring-indigo-200', 'from-indigo-400 to-indigo-600'],
  shortlisted: ['bg-indigo-50 text-indigo-700 ring-indigo-200', 'from-indigo-400 to-indigo-600'],
  'online assessment': ['bg-violet-50 text-violet-700 ring-violet-200', 'from-violet-400 to-violet-600'],
  interview: ['bg-amber-50 text-amber-700 ring-amber-200', 'from-amber-400 to-amber-600'],
  offer: ['bg-emerald-50 text-emerald-700 ring-emerald-200', 'from-emerald-400 to-emerald-600'],
  selected: ['bg-emerald-50 text-emerald-700 ring-emerald-200', 'from-emerald-400 to-emerald-600'],
  hired: ['bg-emerald-50 text-emerald-700 ring-emerald-200', 'from-emerald-400 to-emerald-600'],
  rejected: ['bg-red-50 text-red-700 ring-red-200', 'from-red-400 to-red-600'],
};
function statusStyle(status) {
  const key = String(status || '').toLowerCase();
  const match = Object.keys(STATUS_STYLES).find((name) => key.includes(name));
  return STATUS_STYLES[match] || STATUS_STYLES.applied;
}

/** One application in "My applications": same actions as before, with a clearer layout. */
function ApplicationCard({ application, job, progressOpen, detailsOpen, onToggleProgress, onToggleDetails, onWithdraw, children }) {
  const [pill, bar] = statusStyle(application.status);
  const score = Math.max(0, Math.min(100, Number(application.score) || 0));
  const ring = score >= 70 ? '#10b981' : score >= 50 ? '#f59e0b' : '#3a9cc4';
  const open = progressOpen || detailsOpen;
  return (
    <article className={`group relative overflow-hidden rounded-2xl border bg-white shadow-sm transition-shadow duration-200 hover:shadow-lg ${open ? 'border-blue-300 ring-4 ring-blue-50' : 'border-slate-200 hover:border-blue-200'}`}>
      <div className={`absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b ${bar}`} />
      <div className="flex items-start gap-3 p-4 pl-5 sm:items-center sm:gap-5 sm:p-5 sm:pl-6">
        <div className="flex min-w-0 flex-1 items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-50 to-blue-100 text-blue-700 ring-1 ring-blue-100 transition group-hover:scale-105"><Briefcase size={22} /></div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-extrabold leading-tight text-slate-900">{application.jobTitle || job?.title}</h3>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${pill}`}>{application.status}</span>
            </div>
            <p className="mt-1 text-sm font-medium text-slate-500">{application.company || job?.company}</p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
              {(application.location || job?.location) && <span className="flex items-center gap-1"><MapPin size={13} />{application.location || job?.location}</span>}
              <span className="flex items-center gap-1"><Clock3 size={13} />Applied {new Date(application.appliedAt).toLocaleDateString()}</span>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-center gap-1" title="Your match score for this job">
          <div className="relative flex h-14 w-14 items-center justify-center rounded-full sm:h-16 sm:w-16" style={{ background: `conic-gradient(${ring} ${score * 3.6}deg, #e8f4f8 0deg)` }}>
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-xs font-extrabold text-slate-900 sm:h-12 sm:w-12 sm:text-sm">{fmt(application.score)}%</div>
          </div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Match</span>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 border-t border-slate-100 bg-slate-50/60 p-3 sm:flex sm:items-center sm:px-5 sm:py-3 sm:pl-6">
        <button type="button" onClick={onToggleProgress} aria-expanded={progressOpen} className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition sm:px-3.5 ${progressOpen ? 'bg-blue-700 text-white shadow-inner' : 'bg-blue-600 text-white shadow-sm hover:bg-blue-700'}`}><Target size={14} className="shrink-0" /><span>{progressOpen ? 'Hide progress' : 'Track progress'}</span></button>
        <button type="button" onClick={onToggleDetails} aria-expanded={detailsOpen} className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-bold transition sm:px-3.5 ${detailsOpen ? 'border-blue-300 bg-blue-50 text-blue-800' : 'border-slate-200 bg-white text-slate-700 hover:border-blue-200 hover:text-blue-700'}`}><FileText size={14} className="shrink-0" /><span>{detailsOpen ? 'Hide details' : 'Review details'}</span></button>
        <button type="button" onClick={onWithdraw} className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-2 py-2 text-xs font-bold text-red-600 shadow-sm transition hover:border-red-600 hover:bg-red-600 hover:text-white active:scale-[0.98] sm:ml-auto sm:px-3.5"><Trash2 size={14} className="shrink-0" /><span>Withdraw</span></button>
      </div>
      {children}
    </article>
  );
}
