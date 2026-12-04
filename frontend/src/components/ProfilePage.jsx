import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  ArrowRight,
  Building2,
  CheckCircle,
  CheckCircle2,
  ChevronRight,
  Code,
  Cpu,
  Eye,
  ExternalLink,
  FileCode2,
  FileText,
  FolderGit2,
  GitBranch,
  Github,
  GitPullRequest,
  GraduationCap,
  HeartHandshake,
  History,
  Languages,
  Layers,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Briefcase,
  Save,
  Settings,
  ShieldCheck,
  Sparkles,
  Upload,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { apiForm, apiRequest, friendlyError } from '../services/api';
import CvReviewModal from './CvReviewModal';

const RECORD_PREVIEW = 2;   // work experience, education, projects, certificates shown before "See more"
const SKILL_PREVIEW = 12;   // skill badges shown before "See more"
import DeleteAccount from './DeleteAccount';
import MoreList from './MoreList';

export default function ProfilePage({ user, token, onSave, onDeleteAccount, onPhotoChange }) {
  const [form, setForm] = useState({
    name: user.name || '',
    phone: user.phone || '',
    location: user.location || '',
    headline: user.headline || '',
    company: user.company || '',
    bio: user.bio || '',
    technicalSkills: user.technicalSkills || '',
    softSkills: user.softSkills || '',
    skills: user.skills || '',
    experience: user.experience || '',
    linkedinUrl: user.linkedinUrl || '',
    githubUrl: user.githubUrl || '',
    portfolioUrl: user.portfolioUrl || '',
  });
  const [saved, setSaved] = useState(false);
  const [cvImporting, setCvImporting] = useState(false);
  const [cvImportStep, setCvImportStep] = useState(0);
  const [cvImportElapsed, setCvImportElapsed] = useState(0);
  const [cvMessage, setCvMessage] = useState('');
  const [cvError, setCvError] = useState('');
  const [githubEvidence, setGithubEvidence] = useState(null);
  const [structured, setStructured] = useState({ languages: [], projects: [], certifications: [], education: [] });
  const [skillMatrix, setSkillMatrix] = useState([]);
  const [showSkillMatrixDetails, setShowSkillMatrixDetails] = useState(false);
  const [showAllSkillMatrix, setShowAllSkillMatrix] = useState(false);
  const [githubLoading, setGithubLoading] = useState(false);
  const [githubError, setGithubError] = useState('');
  const [linkedinLoading, setLinkedinLoading] = useState(false);
  const [linkedinError, setLinkedinError] = useState('');
  const [portfolioLoading, setPortfolioLoading] = useState(false);
  const [portfolioError, setPortfolioError] = useState('');
  const [portfolioEvidence, setPortfolioEvidence] = useState(null);
  const [linkedinVerification, setLinkedinVerification] = useState(user.linkedinVerification || null);
  const [linkedinHistory, setLinkedinHistory] = useState([]);
  const [showLinkedinHistory, setShowLinkedinHistory] = useState(false);
  const [selectedSkillDrillDown, setSelectedSkillDrillDown] = useState(null);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [resettingProfile, setResettingProfile] = useState(false);
  const [snapshots, setSnapshots] = useState([]);
  const [compareData, setCompareData] = useState(null);
  const [compareFromId, setCompareFromId] = useState('');
  const [compareToId, setCompareToId] = useState('');
  const [profilePhotoUrl, setProfilePhotoUrl] = useState(user.profilePhotoUrl || '');
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [showPhotoSettings, setShowPhotoSettings] = useState(false);
  const [photoVisibleToRecruiters, setPhotoVisibleToRecruiters] = useState(user.photoVisibleToRecruiters === true);
  const [showQualityExplanation, setShowQualityExplanation] = useState(false);
  const fileInputRef = useRef(null);
  const photoInputRef = useRef(null);

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const uploadPhoto = async (file) => {
    if (photoInputRef.current) photoInputRef.current.value = '';   // so the same file can be chosen again
    if (!file) return;
    setPhotoError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 15 * 1024 * 1024) {
      setPhotoError('Choose a JPG, PNG, or WebP image up to 15 MB.');
      return;
    }
    setPhotoUploading(true);
    try {
      const upload = await shrinkImage(file);   // phone photos are resized to 800 px (~150 KB) before upload
      const data = new FormData(); data.append('file', upload);
      const result = await apiForm(`/api/profile/photo?token=${encodeURIComponent(token)}`, data);
      setProfilePhotoUrl(result.profilePhotoUrl);
      onPhotoChange?.(result.profilePhotoUrl); // update the signed-in user everywhere (header, other pages)
    } catch (error) { setPhotoError(friendlyError(error)); }
    finally { setPhotoUploading(false); }
  };

  const loadData = () => {
    if (user.role !== 'candidate') return;
    apiRequest(`/api/candidates/me/structured?token=${encodeURIComponent(token)}`)
      .then((data) => {
        setStructured(data);
        if (data.github) {
          setGithubEvidence(data.github);
          if (data.github.github_url) update('githubUrl', data.github.github_url);
        }
        if (data.linkedin) setLinkedinVerification(data.linkedin);
        setLinkedinHistory(data.linkedin_history || []);
        if (data.portfolio) {
          setPortfolioEvidence(data.portfolio);
          update('portfolioUrl', data.portfolio.portfolio_url);
        }
      })
      .catch(() => {});

    apiRequest(`/api/candidates/me/skills/matrix?token=${encodeURIComponent(token)}`)
      .then((data) => setSkillMatrix(data || []))
      .catch(() => {});
  };

  useEffect(() => {
    setCvError('');
    loadData();
  }, [token, user.role]);

  const verifyGithub = async () => {
    setGithubLoading(true);
    setGithubError('');
    try {
      const evidence = await apiRequest(`/api/candidates/me/github/verify?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        body: JSON.stringify({ data: { github_url: form.githubUrl } }),
      });
      setGithubEvidence(evidence);
      update('githubUrl', evidence.github_url);
      await onSave({ githubUrl: evidence.github_url });
      loadData();
    } catch (error) {
      setGithubError(friendlyError(error));
    } finally {
      setGithubLoading(false);
    }
  };

  const verifyLinkedinUrl = async () => {
    setLinkedinLoading(true);
    setLinkedinError('');
    try {
      const verification = await apiRequest(`/api/candidates/me/linkedin/verify?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        body: JSON.stringify({ data: { linkedin_url: form.linkedinUrl } }),
      });
      setLinkedinVerification(verification);
      update('linkedinUrl', verification.url);
      await onSave({ linkedinUrl: verification.url });
      loadData();
    } catch (error) {
      setLinkedinError(friendlyError(error));
    } finally {
      setLinkedinLoading(false);
    }
  };

  const connectLinkedin = async () => {
    setLinkedinLoading(true);
    setLinkedinError('');
    try {
      const result = await apiRequest(`/api/candidates/me/linkedin/connect?token=${encodeURIComponent(token)}`, { method: 'POST' });
      window.location.assign(result.authorization_url);
    } catch (error) {
      setLinkedinError(friendlyError(error));
      // Keep the last API-verified snapshot visible when LinkedIn is unavailable.
      setLinkedinLoading(false);
    }
  };

  const verifyPortfolio = async () => {
    setPortfolioLoading(true); setPortfolioError('');
    try {
      const evidence = await apiRequest(`/api/candidates/me/portfolio/verify?token=${encodeURIComponent(token)}`, {
        method: 'POST', body: JSON.stringify({ data: { portfolio_url: form.portfolioUrl } }),
      });
      setPortfolioEvidence(evidence);
      update('portfolioUrl', evidence.portfolio_url);
      await onSave({ portfolioUrl: evidence.portfolio_url });
      loadData();
    } catch (error) { setPortfolioError(friendlyError(error)); }
    finally { setPortfolioLoading(false); }
  };

  const openHistory = async () => {
    setShowHistoryModal(true);
    try {
      const history = await apiRequest(`/api/candidates/me/github/snapshots?token=${encodeURIComponent(token)}`);
      setSnapshots(history || []);
      if (history && history.length >= 2) {
        setCompareFromId(history[1].id);
        setCompareToId(history[0].id);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const runComparison = async () => {
    if (!compareFromId || !compareToId) return;
    try {
      const res = await apiRequest(`/api/candidates/me/github/compare?from_id=${encodeURIComponent(compareFromId)}&to_id=${encodeURIComponent(compareToId)}&token=${encodeURIComponent(token)}`);
      setCompareData(res);
    } catch (e) {
      console.error(e);
    }
  };

  const hasSkills = Boolean(String(form.technicalSkills).trim() || String(form.softSkills).trim());

  // Profile strength checklist (display only)
  const splitList = (value) => String(value || '').split(',').map((item) => item.trim()).filter(Boolean);
  const technicalList = splitList(form.technicalSkills);
  const softList = splitList(form.softSkills);
  const completenessItems = user.role === 'candidate'
    ? [
        ['Photo', Boolean(profilePhotoUrl), 'profile-top'],
        ['Headline', Boolean(form.headline.trim()), 'profile-details'],
        ['Location', Boolean(form.location.trim()), 'profile-details'],
        ['Phone', Boolean(form.phone.trim()), 'profile-details'],
        ['About me', Boolean(form.bio.trim()), 'profile-details'],
        ['CV', Boolean(user.cvFileName), 'profile-cv'],
        ['Technical skills', technicalList.length > 0, 'profile-details'],
        ['Soft skills', softList.length > 0, 'profile-details'],
        ['GitHub', Boolean(form.githubUrl.trim()), 'profile-details'],
        ['LinkedIn', Boolean(form.linkedinUrl.trim()), 'profile-details'],
        ['Portfolio', Boolean(form.portfolioUrl.trim()), 'profile-details'],
      ]
    : [
        ['Photo', Boolean(profilePhotoUrl), 'profile-top'],
        ['Company', Boolean(form.company.trim()), 'profile-details'],
        ['Location', Boolean(form.location.trim()), 'profile-details'],
        ['Phone', Boolean(form.phone.trim()), 'profile-details'],
        ['About', Boolean(form.bio.trim()), 'profile-details'],
      ];
  const completeness = Math.round((completenessItems.filter(([, done]) => done).length / completenessItems.length) * 100);
  const missingItems = completenessItems.filter(([, done]) => !done);
  const jumpTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const sectionNav = user.role === 'candidate'
    ? [['profile-cv', 'CV import', FileText], ['profile-skills', 'Skills matrix', Layers], ['profile-github', 'GitHub evidence', Github], ['profile-details', 'Details', User]]
    : [['profile-details', 'Details', User]];

  const profileTechnicalSkills = String(form.technicalSkills || '')
    .split(',')
    .map((skill) => skill.trim())
    .filter(Boolean);
  const isProfileTechnicalSkill = (value) => {
    const key = String(value || '').trim().toLowerCase();
    return profileTechnicalSkills.some((skill) => {
      const profileKey = skill.toLowerCase();
      return profileKey === key || (
        Math.min(profileKey.length, key.length) >= 3
        && (profileKey.includes(key) || key.includes(profileKey))
      );
    });
  };
  const savedTechnicalSkillKeys = new Set(
    String(user.technicalSkills || '').split(',').map((skill) => skill.trim().toLowerCase()).filter(Boolean),
  );
  const profileSkillMatrix = skillMatrix.filter(
    (item) => savedTechnicalSkillKeys.has(String(item.skill || '').trim().toLowerCase()),
  );
  const SKILL_MATRIX_PREVIEW = 3; // rows shown before "See more"
  const displayedProfileSkillMatrix = showAllSkillMatrix ? profileSkillMatrix : profileSkillMatrix.slice(0, SKILL_MATRIX_PREVIEW);
  const profileQualityScore = githubEvidence?.analysis?.code_quality_score
    ?? (githubEvidence?.repositories?.length
      ? Math.round(
        githubEvidence.repositories.reduce((total, repo) => total + Number(repo.code_quality?.score || 0), 0)
        / githubEvidence.repositories.length,
      )
      : 0);

  const mergeSkills = (existing, extracted) => {
    const merged = [];
    const seen = new Set();
    [...String(existing || '').split(','), ...extracted].forEach((skill) => {
      const clean = String(skill).trim();
      const key = clean.toLowerCase();
      if (clean && !seen.has(key)) {
        seen.add(key);
        merged.push(clean);
      }
    });
    return merged.join(', ');
  };

  // CV review: extracted details wait here until the candidate checks and confirms them
  const [cvReview, setCvReview] = useState(null); // { update, records, fileName, counts }
  const [cvReviewSaving, setCvReviewSaving] = useState(false);

  const confirmCvReview = async (finalUpdate) => {
    setCvReviewSaving(true);
    try {
      setForm((current) => ({ ...current, ...finalUpdate }));
      await onSave(finalUpdate);
      loadData();
      const tech = finalUpdate.technicalSkills.split(',').filter((x) => x.trim()).length;
      const softCount = finalUpdate.softSkills.split(',').filter((x) => x.trim()).length;
      setCvMessage(`CV details checked and saved: ${tech} technical and ${softCount} soft skills.`);
      setCvReview(null);
    } catch (error) {
      setCvError(friendlyError(error) || 'Could not save your profile.');
      throw error;   // shown inside the review popup too
    } finally {
      setCvReviewSaving(false);
    }
  };

  const handleCvImport = async (file) => {
    if (!file) return;
    const extension = file.name.split('.').pop()?.toLowerCase();
    if (!['pdf', 'docx', 'txt', 'jpg', 'jpeg', 'png', 'webp'].includes(extension)) {
      setCvError('Please choose a PDF, DOCX, TXT, JPG, PNG, or WebP file.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setCvError('CV file must be 10 MB or smaller.');
      return;
    }
    setCvImporting(true);
    setCvError('');
    setCvMessage('');
    setCvImportStep(0);
    setCvImportElapsed(0);
    const stepMessages = [
      'Reading CV document…',
      'Gemini AI is extracting skills & experience…',
      'Extracting languages, certifications & projects…',
      'Building your profile — almost done…',
    ];
    const stepTimer = setInterval(() => setCvImportStep((s) => (s + 1) % stepMessages.length), 4000);
    const elapsedTimer = setInterval(() => setCvImportElapsed((e) => e + 1), 1000);
    try {
      const uploadData = new FormData();
      uploadData.append('file', file);
      const imported = await apiForm(`/api/import-cv?token=${encodeURIComponent(token)}`, uploadData);

      let details, extractedTech, extractedSoft, extractedSkills, linkedinLink, githubLink, portfolioLink;
      if (imported.structured_extraction) {
        const extracted = imported.structured_extraction;
        extractedTech = (extracted.technical_skills || []).map((item) => (typeof item === 'object' ? item.skill : item)).filter(Boolean);
        extractedSoft = (extracted.soft_skills || []).map((item) => (typeof item === 'object' ? item.skill : item)).filter(Boolean);
        extractedSkills = [...extractedTech, ...extractedSoft];
        const months = (extracted.experience || []).reduce((sum, item) => sum + Number(item.duration_months || 0), 0);
        const expYears = extracted.personal_info?.experience_years != null ? Number(extracted.personal_info.experience_years) : (months ? Math.round((months / 12) * 10) / 10 : 0);
        linkedinLink = extracted.personal_info?.linkedin_url || imported.candidate_profile?.social_links?.linkedin_url || '';
        githubLink = extracted.github?.profile_url || imported.candidate_profile?.social_links?.github_url || '';
        portfolioLink = extracted.personal_info?.portfolio_url || imported.candidate_profile?.social_links?.portfolio_url || '';

        details = {
          headline: extracted.personal_info?.headline || extracted.personal_info?.professional_title || '',
          phone: extracted.personal_info?.phone || '',
          location: extracted.personal_info?.location || '',
          bio: extracted.personal_info?.bio || extracted.professional_summary || '',
          experience: expYears,
          technical_skills: extractedTech,
          soft_skills: extractedSoft,
        };
      } else {
        const analysisData = new FormData();
        analysisData.append('job_title', 'General Candidate Profile');
        analysisData.append('job_skills', 'General');
        analysisData.append('cv_text', imported.text);
        analysisData.append('candidate_experience', Number(form.experience || 0));
        analysisData.append('required_experience', 0);
        const analysis = await apiForm('/api/analyze-cv', analysisData);
        details = analysis.profile_details || {};
        extractedTech = details.technical_skills || [];
        extractedSoft = details.soft_skills || [];
        extractedSkills = analysis.extracted_skills || [...extractedTech, ...extractedSoft];
      }

      const newTechSkills = mergeSkills(form.technicalSkills || '', extractedTech);
      const newSoftSkills = mergeSkills(form.softSkills || '', extractedSoft);
      const combinedSkills = mergeSkills(form.skills, [...extractedSkills, ...extractedTech, ...extractedSoft]);

      const newHeadline = details.headline || form.headline || '';
      const newPhone = details.phone || form.phone || '';
      const newLocation = details.location || form.location || '';
      const newBio = details.bio || form.bio || '';
      const newExperience = details.experience != null && details.experience !== '' ? Number(details.experience) : Number(form.experience || 0);

      const profileUpdate = {
        name: imported.structured_extraction?.personal_info?.full_name || form.name,
        company: form.company,
        technicalSkills: newTechSkills,
        softSkills: newSoftSkills,
        skills: combinedSkills,
        headline: newHeadline,
        phone: newPhone,
        location: newLocation,
        bio: newBio,
        experience: newExperience,
        cvFileName: imported.filename || file.name,
        cvImportedAt: new Date().toISOString(),
        ...(linkedinLink ? { linkedinUrl: linkedinLink } : {}),
        ...(githubLink ? { githubUrl: githubLink } : {}),
        ...(portfolioLink ? { portfolioUrl: portfolioLink } : {}),
      };

      // Show the review screen instead of saving straight away
      const extracted = imported.structured_extraction || {};
      setCvReview({
        update: profileUpdate,
        fileName: imported.filename || file.name,
        records: { experience: extracted.experience || [], education: extracted.education || [], projects: extracted.projects || [], certifications: extracted.certifications || [], references: extracted.references || [] },
      });
      loadData();
    } catch (err) {
      setCvError(friendlyError(err) || 'CV processing failed. Please check the backend.');
    } finally {
      setCvImporting(false);
      clearInterval(stepTimer);
      clearInterval(elapsedTimer);
      setCvImportStep(0);
      setCvImportElapsed(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const submit = (event) => {
    event.preventDefault();
    const techList = form.technicalSkills.split(',').map((s) => s.trim()).filter(Boolean);
    const softList = form.softSkills.split(',').map((s) => s.trim()).filter(Boolean);
    const combined = Array.from(new Set([...techList, ...softList])).join(', ');

    const payload = {
      ...form,
      skills: combined,
    };
    onSave(payload);
    setSaved(true);
    setTimeout(() => setSaved(false), 2200);
    loadData();
  };

  const resetProfile = async () => {
    const confirmed = window.confirm('This will clear your saved technical skills, soft skills, profile details, project/certification/language records, and CV imports for your account. Do you want to continue?');
    if (!confirmed) return;
    setResettingProfile(true);
    setCvError('');
    setCvMessage('');
    try {
      await apiRequest(`/api/candidates/me/reset-profile?token=${encodeURIComponent(token)}`, { method: 'POST' });
      const resetForm = {
        name: user.name || '',
        phone: '',
        location: '',
        headline: '',
        company: '',
        bio: '',
        technicalSkills: '',
        softSkills: '',
        skills: '',
        experience: '',
        linkedinUrl: '',
        githubUrl: '',
        portfolioUrl: '',
      };
      setForm((current) => ({ ...current, ...resetForm }));
      setStructured({ languages: [], projects: [], certifications: [], education: [] });
      setSkillMatrix([]);
      setGithubEvidence(null);
      setLinkedinVerification(null);
      setLinkedinHistory([]);
      setPortfolioEvidence(null);
      await onSave(resetForm);
      setCvError('');
      setCvMessage('Profile reset successfully.');
    } catch (error) {
      console.error('Profile reset error:', error);
      setCvError(friendlyError(error) || 'Profile reset failed.');
    } finally {
      setResettingProfile(false);
    }
  };

  const [showAllTech, setShowAllTech] = useState(false);
  const [showAllGithubSkills, setShowAllGithubSkills] = useState(false);
  const verifiedGithubSkills = (githubEvidence?.skill_evidence || []).filter((item) => isProfileTechnicalSkill(item.skill));
  const [showAllSoft, setShowAllSoft] = useState(false);
  const techBadges = (form.technicalSkills || '').split(',').map((s) => s.trim()).filter(Boolean);
  const softBadges = (form.softSkills || '').split(',').map((s) => s.trim()).filter(Boolean);

  const removeTechSkill = async (skillToRemove) => {
    const updatedList = techBadges.filter((s) => s.toLowerCase() !== skillToRemove.toLowerCase());
    try {
      await apiRequest(`/api/candidates/me/skills?skill=${encodeURIComponent(skillToRemove)}&kind=technical&token=${encodeURIComponent(token)}`, { method: 'DELETE' });
      update('technicalSkills', updatedList.join(', '));
      await onSave({ technicalSkills: updatedList.join(', '), softSkills: form.softSkills });
      loadData();
    } catch (error) { setCvError(friendlyError(error)); }
  };

  const removeSoftSkill = async (skillToRemove) => {
    const updatedList = softBadges.filter((s) => s.toLowerCase() !== skillToRemove.toLowerCase());
    try {
      await apiRequest(`/api/candidates/me/skills?skill=${encodeURIComponent(skillToRemove)}&kind=soft&token=${encodeURIComponent(token)}`, { method: 'DELETE' });
      update('softSkills', updatedList.join(', '));
      await onSave({ technicalSkills: form.technicalSkills, softSkills: updatedList.join(', ') });
      loadData();
    } catch (error) { setCvError(friendlyError(error)); }
  };

  return (
    <div id="profile-top" className="mx-auto min-w-0 max-w-5xl scroll-mt-24 space-y-6">
      {/* PROFILE HERO */}
      <section className="overflow-hidden rounded-3xl border border-blue-100 bg-white shadow-soft">
        <div className="relative h-32 bg-gradient-to-br from-blue-800 via-blue-600 to-indigo-500 sm:h-40">
          <div className="absolute inset-0 bg-[url('/landing-network-bg.png')] bg-cover bg-center opacity-30 mix-blend-screen" />
          <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
        </div>
        <div className="relative px-5 pb-6 sm:px-8">
          <div className="-mt-14 flex flex-col gap-5 sm:-mt-16 sm:flex-row sm:items-end">
            <div className="relative w-fit">
              <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-3xl bg-gradient-to-br from-blue-100 to-blue-50 text-blue-700 shadow-lg ring-4 ring-white sm:h-32 sm:w-32">
                {profilePhotoUrl ? <img src={profilePhotoUrl} alt="Profile" className="h-full w-full object-cover" /> : <User size={44} />}
              </div>
              <input ref={photoInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => uploadPhoto(e.target.files?.[0])} />
              <button type="button" disabled={photoUploading} onClick={() => setShowPhotoSettings(true)} className="absolute -bottom-2 -right-2 flex h-10 w-10 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg ring-4 ring-white disabled:opacity-60" title="Profile photo settings" aria-label="Profile photo settings">
                {photoUploading ? <Loader2 size={16} className="animate-spin" /> : <Settings size={16} />}
              </button>
            </div>
            <div className="min-w-0 flex-1 sm:pb-1">
              <h2 className="truncate text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">{form.name || user.name}</h2>
              <p className="mt-0.5 font-semibold text-blue-700">{(user.role === 'recruiter' ? form.company : form.headline) || (user.role === 'recruiter' ? 'Add your company' : 'Add a professional headline')}</p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold text-slate-600">
                <span className="flex min-w-0 items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5"><Mail size={13} className="shrink-0" /><span className="truncate">{user.email}</span></span>
                {form.location && <span className="flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5"><MapPin size={13} />{form.location}</span>}
                {form.phone && <span className="flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5"><Phone size={13} />{form.phone}</span>}
                {user.role === 'candidate' && Number(form.experience) > 0 && <span className="flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-amber-700"><Briefcase size={13} />{form.experience}+ years</span>}
              </div>
            </div>
          </div>

          {/* Quick stats */}
          {user.role === 'candidate' && (
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['Technical skills', technicalList.length, Cpu, 'text-blue-600 bg-blue-50'],
                ['Soft skills', softList.length, HeartHandshake, 'text-indigo-600 bg-indigo-50'],
                ['GitHub', githubEvidence?.verification_status === 'verified' ? 'Verified' : form.githubUrl ? 'Linked' : 'Not added', Github, 'text-slate-800 bg-slate-100'],
                ['CV', user.cvFileName ? 'Uploaded' : 'Not added', FileText, 'text-emerald-600 bg-emerald-50'],
              ].map(([label, value, Icon, tone]) => (
                <div key={label} className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-3">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone}`}><Icon size={19} /></span>
                  <div className="min-w-0"><p className="truncate text-xs text-slate-500">{label}</p><p className="truncate font-extrabold text-slate-900">{value}</p></div>
                </div>
              ))}
            </div>
          )}

          {/* Missing items */}
          {missingItems.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Complete your profile:</span>
              {missingItems.map(([label, , target]) => (
                <button key={label} type="button" onClick={() => (label === 'Photo' ? setShowPhotoSettings(true) : jumpTo(target))} className="rounded-full border border-dashed border-blue-300 px-3 py-1 text-xs font-bold text-blue-700 hover:border-solid hover:bg-blue-50">+ {label}</button>
              ))}
            </div>
          )}
          {photoError && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{photoError}</p>}
        </div>
      </section>

      {/* Section navigation */}
      {sectionNav.length > 1 && (
        <nav aria-label="Profile sections" className="sticky top-[72px] z-30 -mx-1 flex gap-2 overflow-x-auto rounded-2xl border border-blue-100 bg-white/85 p-1.5 shadow-sm backdrop-blur-xl">
          {sectionNav.map(([id, label, Icon]) => (
            <button key={id} type="button" onClick={() => jumpTo(id)} className="flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-bold text-slate-600 hover:bg-blue-50 hover:text-blue-800">
              <Icon size={16} className="text-blue-500" /> {label}
            </button>
          ))}
        </nav>
      )}

      {cvReview && (
        <CvReviewModal
          update={cvReview.update}
          records={cvReview.records}
          fileName={cvReview.fileName}
          saving={cvReviewSaving}
          onConfirm={confirmCvReview}
          onCancel={() => { setCvReview(null); setCvMessage('CV uploaded. Your profile details were not changed.'); }}
        />
      )}

      {showPhotoSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-4">
              <div><h3 className="font-bold text-slate-900">Profile photo settings</h3><p className="text-xs text-slate-500">Manage your professional photo and recruiter privacy.</p></div>
              <button type="button" onClick={() => setShowPhotoSettings(false)} className="rounded-lg p-2 hover:bg-slate-100"><X size={19} /></button>
            </div>
            <div className="mt-5 flex flex-col items-center">
              <div className="flex h-28 w-28 overflow-hidden items-center justify-center rounded-full bg-slate-100 text-slate-500 ring-4 ring-slate-200">
                {profilePhotoUrl ? <img src={profilePhotoUrl} alt="Profile preview" className="h-full w-full object-cover" /> : <User size={42} />}
              </div>
              <button type="button" disabled={photoUploading} onClick={() => photoInputRef.current?.click()} className="mt-4 flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">
                <Upload size={16} /> {profilePhotoUrl ? 'Change photo' : 'Upload photo'}
              </button>
              <p className="mt-2 text-xs text-slate-500">JPG, PNG, or WebP · maximum 2 MB</p>
            </div>
            <label className="mt-6 flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <span><span className="block text-sm font-bold text-slate-900">Recruiters can see my photo</span><span className="mt-1 block text-xs leading-5 text-slate-500">When disabled, recruiters only see a generic avatar. This does not affect your evaluation score.</span></span>
              <input type="checkbox" checked={photoVisibleToRecruiters} onChange={async (event) => { const visible = event.target.checked; setPhotoVisibleToRecruiters(visible); await onSave({ photoVisibleToRecruiters: visible }); }} className="mt-1 h-5 w-5 accent-blue-600" />
            </label>
          </div>
        </div>
      )}

      {user.role === 'candidate' && !hasSkills && (
        <div className="flex items-start gap-4 rounded-3xl border border-amber-200 bg-gradient-to-r from-amber-50 to-white p-5 text-amber-900 shadow-sm">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 border border-amber-300 text-amber-700">
            <AlertCircle size={22} />
          </div>
          <div className="space-y-1">
            <h4 className="font-bold text-base text-amber-950">Action Required: No Skills Found in Profile</h4>
            <p className="text-sm text-amber-800 leading-relaxed">
              Your profile does not have any technical or soft skills listed. To apply for jobs and run AI compatibility analysis, <strong>import your CV below</strong> or <strong>type your skills manually</strong> into the skills section.
            </p>
          </div>
        </div>
      )}

      {user.role === 'candidate' && (
        <div id="profile-cv" className="scroll-mt-36 space-y-4 rounded-3xl border border-blue-100 bg-white p-5 shadow-soft sm:p-7">
          <div className="flex items-center justify-between border-b pb-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50"><FileText className="text-blue-600" size={19} /></span> Import CV to Auto-Fill Skills
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Upload your CV to automatically extract technical skills, soft skills, and experience with Gemini AI.</p>
            </div>
          </div>

          <input ref={fileInputRef} type="file" accept=".pdf,.docx,.txt,.jpg,.jpeg,.png,.webp" className="hidden" onChange={(e) => handleCvImport(e.target.files?.[0])} />
          <button
            type="button"
            disabled={cvImporting}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); handleCvImport(e.dataTransfer.files?.[0]); }}
            className="group w-full rounded-2xl border-2 border-dashed border-blue-300 bg-gradient-to-br from-blue-50/80 to-white p-8 text-center transition hover:border-blue-500 hover:bg-blue-50 disabled:opacity-60"
          >
            <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-blue-600 shadow-soft ring-1 ring-blue-100 transition group-hover:-translate-y-1">{cvImporting ? <Loader2 className="animate-spin" size={26} /> : <Upload size={26} />}</span>
            {cvImporting ? (
              <>
                <p className="text-sm font-bold text-slate-800">
                  {['Reading CV document…', 'Gemini AI is extracting skills & experience…', 'Extracting languages, certifications & projects…', 'Building your profile — almost done…'][cvImportStep]}
                </p>
                <p className="mt-1 text-xs text-blue-500 font-medium">⏱ {cvImportElapsed}s elapsed · Usually 15–30 seconds</p>
              </>
            ) : (
              <p className="text-sm font-bold text-slate-800">Drop CV here or click to browse file</p>
            )}
            <p className="mt-1 text-xs text-slate-500">PDF, DOCX, TXT or image · Max 10 MB</p>
          </button>

          {cvMessage && (
            <p className="mt-2 flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm font-semibold text-green-700 border border-green-200">
              <CheckCircle size={18} /> {cvMessage}
            </p>
          )}
          {cvError && (
            <p role="alert" className="mt-2 rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700 border border-red-200">
              {cvError}
            </p>
          )}
        </div>
      )}

      {/* Multi-Source Technical Skills Matrix */}
      {user.role === 'candidate' && profileSkillMatrix.length > 0 && (
        <section id="profile-skills" className="scroll-mt-36 rounded-3xl border border-blue-100 bg-white p-5 shadow-soft sm:p-7">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b pb-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50"><Layers className="text-blue-600" size={19} /></span> Multi-Source Technical Skills Matrix
              </h3>
              <p className="text-xs text-slate-500">Cross-verified evidence combined from CV, Experience, Projects, and GitHub.</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
                {profileSkillMatrix.length} Saved Technical Skills
              </span>
              <button
                type="button"
                onClick={() => setShowSkillMatrixDetails((current) => !current)}
                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50"
              >
                <Eye size={14} /> {showSkillMatrixDetails ? 'Hide Details' : 'Details'}
              </button>
            </div>
          </div>

          {showSkillMatrixDetails && <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-500 bg-slate-50">
                  <th className="py-3 px-4">Skill</th>
                  <th className="py-3 px-4 text-center">CV Evidence</th>
                  <th className="py-3 px-4 text-center">Experience</th>
                  <th className="py-3 px-4 text-center">Projects</th>
                  <th className="py-3 px-4 text-center">Portfolio</th>
                  <th className="py-3 px-4 text-center">LinkedIn</th>
                  <th className="py-3 px-4 text-center">GitHub Verification</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedProfileSkillMatrix.map((item, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70 transition">
                    <td className="py-3 px-4 font-bold text-slate-800 flex items-center gap-2">
                      <Cpu size={15} className="text-indigo-600 shrink-0" />
                      {item.skill}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {item.cv_evidence ? <span className="inline-flex items-center text-green-600 font-bold">✓</span> : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {item.experience_evidence ? <span className="inline-flex items-center text-green-600 font-bold">✓</span> : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {item.projects_evidence ? <span className="inline-flex items-center text-green-600 font-bold">✓</span> : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {item.portfolio_evidence && item.portfolio_url ? (
                        <a href={item.portfolio_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-700 hover:underline" title="Portfolio link provided">
                          <ExternalLink size={13} /> Available
                        </a>
                      ) : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {item.linkedin_evidence && item.linkedin_url ? (
                        <a href={item.linkedin_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-700 hover:underline" title="LinkedIn profile link provided">
                          <ExternalLink size={13} /> Available
                        </a>
                      ) : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {item.github_evidence ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-bold text-green-700 border border-green-200">
                          <CheckCircle2 size={12} /> Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-500">
                          Not Verified
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {item.github_details ? (
                        <button
                          type="button"
                          onClick={() => setSelectedSkillDrillDown(item.github_details)}
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/50 px-2.5 py-1 text-xs font-bold text-blue-700 hover:bg-blue-100 transition"
                        >
                          <Eye size={13} /> View Evidence
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">CV Claim Only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {profileSkillMatrix.length > SKILL_MATRIX_PREVIEW && (
              <button
                type="button"
                onClick={() => setShowAllSkillMatrix((current) => !current)}
                className="mt-3 w-full rounded-lg border border-blue-200 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50"
              >
                {showAllSkillMatrix ? 'Show less' : `See more (${profileSkillMatrix.length - SKILL_MATRIX_PREVIEW})`}
              </button>
            )}
          </div>}
        </section>
      )}

      {/* GitHub Evidence Section */}
      {user.role === 'candidate' && (
        <section id="profile-github" className="scroll-mt-36 space-y-4 rounded-3xl border border-blue-100 bg-gradient-to-b from-slate-50 to-white p-5 shadow-soft sm:p-7">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-4">
            <div>
              <h4 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white"><Github size={18} /></span> Verified GitHub Evidence & Historical Snapshots
              </h4>
              <p className="mt-1 text-xs text-slate-500">
                Public repository facts retrieved strictly from GitHub API. Snapshots are persistent and never overwritten.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={verifyPortfolio} disabled={portfolioLoading || !form.portfolioUrl.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs font-bold text-violet-700 hover:bg-violet-100 disabled:opacity-50">
                {portfolioLoading ? <Loader2 className="animate-spin" size={14} /> : <ExternalLink size={14} />}
                {portfolioLoading ? 'Checking portfolio...' : 'Collect portfolio evidence'}
              </button>
              {portfolioEvidence?.verification_status === 'verified_content' && <span className="text-xs font-semibold text-green-700">Portfolio content verified · {(portfolioEvidence.matched_skills || []).length} skill matches</span>}
              {portfolioError && <span className="text-xs font-semibold text-red-600">{portfolioError}</span>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openHistory}
                className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 shadow-sm"
              >
                <History size={15} /> Evidence History
              </button>
              <button
                type="button"
                onClick={verifyGithub}
                disabled={githubLoading || !form.githubUrl.trim()}
                className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 shadow-sm"
              >
                {githubLoading ? <Loader2 className="animate-spin" size={15} /> : <Github size={15} />}
                Refresh GitHub Scan
              </button>
            </div>
          </div>

          {githubEvidence?.latest_refresh_failed && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900 text-sm flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertCircle size={18} className="text-amber-700 shrink-0" />
                <span>
                  <strong>Couldn't refresh GitHub</strong>: {/token|rate limit/i.test(githubEvidence.refresh_failure_reason || '') ? 'GitHub is busy right now. Please try again in about an hour' : (githubEvidence.refresh_failure_reason || 'GitHub is unavailable right now').replace(/\.+$/, '')}. Showing your last verified result from {githubEvidence.last_verified_at ? new Date(githubEvidence.last_verified_at).toLocaleDateString() : 'earlier'}.
                </span>
              </div>
            </div>
          )}

          {githubError && (
            <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 border border-red-200">
              {githubError}
            </p>
          )}

          {githubEvidence?.verification_status === 'verified' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <EvidenceMetric label="Status" value="Verified" icon={<ShieldCheck size={16} className="text-green-600" />} />
                <EvidenceMetric label="Repositories" value={githubEvidence.analysis?.repository_count ?? githubEvidence.repositories?.length ?? 0} />
                <EvidenceMetric label="Tested Repos" value={githubEvidence.analysis?.tested_repository_count ?? 0} />
                <div className="rounded-xl bg-white p-3.5 ring-1 ring-slate-200 shadow-sm">
                  <p className="text-xs text-slate-500">Quality Score</p>
                  <p className="mt-1 text-base font-extrabold text-slate-900">{profileQualityScore}/100</p>
                  <button type="button" onClick={() => setShowQualityExplanation(true)} className="mt-2 text-xs font-bold text-blue-700 hover:underline">How is this calculated?</button>
                </div>
              </div>

              {showQualityExplanation && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
                  <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
                    <div className="flex items-start justify-between"><div><h3 className="text-lg font-bold text-slate-900">GitHub Quality Score</h3><p className="mt-1 text-sm text-slate-500">Average evidence score across the repositories inspected by the backend.</p></div><button type="button" onClick={() => setShowQualityExplanation(false)} className="rounded-lg p-2 hover:bg-slate-100"><X size={19} /></button></div>
                    <div className="mt-5 space-y-2 text-sm text-slate-700">
                      <p className="font-semibold">Each repository can receive up to 100 points:</p>
                      <p>README documentation — 30 points</p><p>Automated tests — 25 points</p><p>License — 15 points</p><p>Repository description — 15 points</p><p>Docker or CI/CD workflow — 15 points</p>
                    </div>
                    <div className="mt-5 space-y-2 border-t pt-4">
                      {(githubEvidence.analysis?.selected_repositories || githubEvidence.repositories || []).map((repo) => <div key={repo.repository_url || repo.name} className="flex justify-between rounded-lg bg-slate-50 p-3 text-sm"><span className="font-semibold text-slate-800">{repo.repository_name || repo.name}</span><span className="font-bold text-blue-700">{repo.code_quality?.score ?? 0}/100</span></div>)}
                    </div>
                    <p className="mt-4 rounded-lg bg-blue-50 p-3 text-xs leading-5 text-blue-900">The final value is the arithmetic average of these repository scores. It measures public repository hygiene only and is not a hiring decision.</p>
                  </div>
                </div>
              )}

              {/* Detected Skills with clickable drill-down */}
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Verified skills · tap a skill for evidence
                </p>
                <div className="flex flex-wrap gap-2">
                  {(showAllGithubSkills ? verifiedGithubSkills : verifiedGithubSkills.slice(0, SKILL_PREVIEW)).map((item, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setSelectedSkillDrillDown(item)}
                      className="group flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-indigo-800 shadow-sm hover:border-indigo-400 hover:bg-indigo-50/50 transition"
                    >
                      <Cpu size={14} className="text-indigo-600" />
                      <span>{item.skill}</span>
                      <span className="rounded-md bg-indigo-100 px-1.5 py-0.5 text-[10px] text-indigo-700">
                        {Math.round((item.confidence || 0.9) * 100)}%
                      </span>
                    </button>
                  ))}
                  {verifiedGithubSkills.length > SKILL_PREVIEW && (
                    <button type="button" onClick={() => setShowAllGithubSkills((v) => !v)} className="rounded-xl border border-indigo-200 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50">
                      {showAllGithubSkills ? 'Show less' : `+${verifiedGithubSkills.length - SKILL_PREVIEW} more`}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Form Section */}
      <form id="profile-details" onSubmit={submit} className="scroll-mt-36 space-y-6 rounded-3xl border border-blue-100 bg-white p-5 shadow-soft sm:p-7">
        <h3 className="flex items-center gap-2 border-b pb-4 text-lg font-bold text-slate-900"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50"><User className="text-blue-600" size={19} /></span> Personal & Professional Information</h3>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Full name" value={form.name} onChange={(v) => update('name', v)} required />
          <Field label="Phone number" value={form.phone} onChange={(v) => update('phone', v)} placeholder="+94 77 123 4567" />
          <Field label="Location" value={form.location} onChange={(v) => update('location', v)} placeholder="Colombo, Sri Lanka" icon={<MapPin size={16} />} />
          {user.role === 'recruiter' ? (
            <Field label="Company" value={form.company} onChange={(v) => update('company', v)} placeholder="Company name" icon={<Building2 size={16} />} />
          ) : (
            <Field label="Professional headline" value={form.headline} onChange={(v) => update('headline', v)} placeholder="Full Stack Developer" />
          )}
        </div>

        {user.role === 'candidate' && (
          <div className="space-y-2">
            <div className="grid gap-5 sm:grid-cols-3">
            <Field label="LinkedIn URL" value={form.linkedinUrl} onChange={(v) => update('linkedinUrl', v)} placeholder="https://linkedin.com/in/..." />
            <Field label="GitHub URL" value={form.githubUrl} onChange={(v) => update('githubUrl', v)} placeholder="https://github.com/username" />
            <Field type="url" label="Portfolio URL" value={form.portfolioUrl} onChange={(v) => update('portfolioUrl', v)} placeholder="https://your-site.com" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={verifyLinkedinUrl}
                disabled={linkedinLoading || !form.linkedinUrl.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
              >
                {linkedinLoading ? <Loader2 className="animate-spin" size={14} /> : <CheckCircle size={14} />}
                Verify public LinkedIn URL
              </button>
              <button
                type="button"
                onClick={connectLinkedin}
                disabled={linkedinLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                {linkedinLoading ? <Loader2 className="animate-spin" size={14} /> : <ShieldCheck size={14} />}
                {linkedinLoading ? 'Opening LinkedIn...' : 'Connect official LinkedIn API'}
              </button>
              {linkedinVerification?.verification_status === 'verified_url' && (
                <span className="text-xs font-semibold text-green-700">Public LinkedIn URL validated</span>
              )}
              {linkedinVerification?.verification_status === 'verified' && (
                <span className="text-xs font-semibold text-green-700">Verified on LinkedIn</span>
              )}
              {linkedinError && <span className="text-xs font-semibold text-red-600">{linkedinError}</span>}
              {linkedinHistory.length > 0 && (
                <button type="button" onClick={() => setShowLinkedinHistory((value) => !value)} className="text-xs font-bold text-slate-600 hover:text-slate-900">
                  <History size={13} className="mr-1 inline" />{showLinkedinHistory ? 'Hide' : 'View'} evidence history ({linkedinHistory.length})
                </button>
              )}
            </div>
            {linkedinVerification && linkedinVerification.verification_status !== 'not_connected' && (
              <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-5">
                {[
                  ['Identity', linkedinVerification.identity_verified ? 'Verified' : 'Not verified'],
                  ['Workplace', linkedinVerification.workplace_verified ? 'Verified' : 'Not verified'],
                  ['Education', linkedinVerification.education?.status === 'available' ? 'API evidence' : 'Plus tier required'],
                  ['Skills', 'Not provided by API'],
                  ['Certificates', 'Not provided by API'],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg bg-white p-2">
                    <p className="text-[11px] font-bold uppercase text-slate-500">{label}</p>
                    <p className={`mt-1 text-xs font-semibold ${value === 'Verified' || value === 'API evidence' ? 'text-green-700' : 'text-slate-600'}`}>{value}</p>
                  </div>
                ))}
              </div>
            )}
            {showLinkedinHistory && linkedinHistory.length > 0 && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Past LinkedIn API evidence</p>
                {linkedinHistory.map((snapshot) => (
                  <div key={snapshot.id || snapshot.verified_at} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                    <span className="font-semibold text-slate-700">{(snapshot.verified_categories || []).join(', ') || 'Connected — no verification category'}</span>
                    <span className="text-slate-500">{snapshot.verified_at ? new Date(snapshot.verified_at).toLocaleString() : 'Date unavailable'}</span>
                  </div>
                ))}
                <p className="text-[11px] text-amber-700">Cached history is previous LinkedIn API evidence; its timestamp is shown so recruiters can judge freshness.</p>
              </div>
            )}
            <p className="text-xs text-slate-500">Public URL validation needs no API credentials, but it does not prove account ownership or skill claims. Official LinkedIn verification requires API access.</p>
          </div>
        )}

        {user.role === 'candidate' && (
          <StructuredSections
            data={structured}
            token={token}
            onAdded={(section, item) =>
              setStructured((current) => ({ ...current, [section]: [...(current[section] || []).filter((old) => old.id !== item.id), item] }))
            }
            onRemoved={(section, id) =>
              setStructured((current) => ({ ...current, [section]: (current[section] || []).filter((old) => old.id !== id) }))
            }
          />
        )}

        {user.role === 'candidate' && (
          <div className="space-y-5 rounded-xl border border-slate-100 bg-slate-50/50 p-5">
            <div className="flex flex-col gap-3 border-b border-slate-200 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <h4 className="text-sm font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                <Code size={16} className="text-blue-600" /> Skills & Competencies (Parsed via Gemini AI)
              </h4>
              <Field label="Experience (years)" value={form.experience} onChange={(v) => update('experience', v)} placeholder="2" type="number" min="0" inline />
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <div>
                <label className="block text-sm font-semibold text-slate-700 flex items-center gap-1.5">
                  <Cpu size={15} className="text-indigo-600" /> Technical Skills
                </label>
                <input
                  type="text"
                  value={form.technicalSkills}
                  onChange={(e) => update('technicalSkills', e.target.value)}
                  placeholder="React, Python, Docker, SQL, AWS, FastAPI"
                  className="mt-2 w-full rounded-xl border border-slate-300 py-2.5 px-3 text-sm outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                />
                <p className="mt-1 text-xs text-slate-500">Comma-separated technologies & tools</p>
                {techBadges.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {(showAllTech ? techBadges : techBadges.slice(0, SKILL_PREVIEW)).map((skill, i) => (
                      <span key={i} className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-200/80 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:border-indigo-300">
                        {skill}
                        <button
                          type="button"
                          onClick={() => removeTechSkill(skill)}
                          className="ml-0.5 text-indigo-400 hover:text-red-600 hover:bg-red-50 rounded p-0.5 transition"
                          title={`Remove ${skill}`}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                    {techBadges.length > SKILL_PREVIEW && (
                      <button type="button" onClick={() => setShowAllTech((v) => !v)} className="rounded-lg border border-indigo-200 px-2.5 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-50">
                        {showAllTech ? 'Show less' : `+${techBadges.length - SKILL_PREVIEW} more`}
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 flex items-center gap-1.5">
                  <HeartHandshake size={15} className="text-emerald-600" /> Soft Skills
                </label>
                <input
                  type="text"
                  value={form.softSkills}
                  onChange={(e) => update('softSkills', e.target.value)}
                  placeholder="Communication, Team Leadership, Problem Solving"
                  className="mt-2 w-full rounded-xl border border-slate-300 py-2.5 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                />
                <p className="mt-1 text-xs text-slate-500">Comma-separated interpersonal & work skills</p>
                {softBadges.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {(showAllSoft ? softBadges : softBadges.slice(0, SKILL_PREVIEW)).map((skill, i) => (
                      <span key={i} className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200/80 px-2.5 py-1 text-xs font-semibold text-emerald-700 transition hover:border-emerald-300">
                        {skill}
                        <button
                          type="button"
                          onClick={() => removeSoftSkill(skill)}
                          className="ml-0.5 text-emerald-400 hover:text-red-600 hover:bg-red-50 rounded p-0.5 transition"
                          title={`Remove ${skill}`}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                    {softBadges.length > SKILL_PREVIEW && (
                      <button type="button" onClick={() => setShowAllSoft((v) => !v)} className="rounded-lg border border-emerald-200 px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-50">
                        {showAllSoft ? 'Show less' : `+${softBadges.length - SKILL_PREVIEW} more`}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <div>
          <label className="block text-sm font-semibold text-slate-700">About / Professional Summary</label>
          <textarea
            value={form.bio}
            onChange={(e) => update('bio', e.target.value)}
            rows="4"
            placeholder="Tell recruiters about your background and achievements..."
            className="mt-2 w-full rounded-xl border border-slate-300 p-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
          />
        </div>

        <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center">
          <button type="submit" className="flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 font-bold text-white shadow-sm hover:bg-blue-700 transition">
            <Save size={18} /> Save Profile
          </button>
          {user.role === 'candidate' && (
            <button type="button" onClick={resetProfile} disabled={resettingProfile} className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-6 py-3 font-bold text-red-700 shadow-sm hover:bg-red-100 disabled:opacity-60 transition">
              <XCircle size={18} /> {resettingProfile ? 'Resetting...' : 'Reset profile'}
            </button>
          )}
          {saved && <span className="text-sm font-semibold text-emerald-600">Profile saved successfully.</span>}
        </div>
      </form>

      {onDeleteAccount && <DeleteAccount role={user.role} onDelete={onDeleteAccount} />}

      {/* Evidence Drill-Down Modal */}
      {selectedSkillDrillDown && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in duration-150">
            <div className="flex items-start justify-between border-b pb-4">
              <div>
                <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 uppercase tracking-wide">
                  Verified Skill Evidence
                </span>
                <h3 className="text-xl font-extrabold text-slate-900 mt-1 flex items-center gap-2">
                  <Cpu className="text-indigo-600" size={22} />
                  {selectedSkillDrillDown.skill}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSkillDrillDown(null)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
              >
                <X size={20} />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <p className="text-xs font-bold uppercase text-slate-500">Repository</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5 flex items-center gap-1.5">
                  <FolderGit2 size={16} className="text-blue-600" />
                  {selectedSkillDrillDown.repository || (selectedSkillDrillDown.repositories || []).join(', ') || 'Public Repositories'}
                </p>
              </div>

              <div>
                <p className="text-xs font-bold uppercase text-slate-500 mb-2">Verified Findings</p>
                <div className="space-y-2">
                  {(selectedSkillDrillDown.evidence || []).map((finding, idx) => (
                    <div key={idx} className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                      <CheckCircle2 size={16} className="text-green-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold text-slate-900 uppercase tracking-wider text-[10px] block">
                          {finding.type || 'Finding'}
                        </span>
                        <span>{finding.finding || finding.value || String(finding)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t">
                <div className="rounded-lg bg-slate-50 p-2.5">
                  <p className="text-[10px] font-bold uppercase text-slate-500">Verification Source</p>
                  <p className="text-xs font-bold text-slate-800 mt-0.5">GitHub REST API</p>
                </div>
                <div className="rounded-lg bg-slate-50 p-2.5">
                  <p className="text-[10px] font-bold uppercase text-slate-500">Confidence</p>
                  <p className="text-xs font-bold text-indigo-700 mt-0.5">
                    {Math.round((selectedSkillDrillDown.confidence || 0.95) * 100)}%
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedSkillDrillDown(null)}
                className="rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Snapshot History Modal */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <History className="text-blue-600" size={20} /> GitHub Evidence Snapshots Timeline
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Every scan is immutable and preserved to track skill progression over time.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
              >
                <X size={20} />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {snapshots.map((snap, i) => (
                <div key={snap.id || i} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 text-sm">
                      {snap.scanned_at ? new Date(snap.scanned_at).toLocaleString() : 'Recent Snapshot'}
                    </span>
                    <span className="rounded-full bg-blue-100 text-blue-800 px-2.5 py-0.5 text-[11px] font-bold">
                      Snapshot ID: {(snap.id || '').slice(0, 8)}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs text-slate-600">
                    <div>
                      <span className="font-semibold">Repositories:</span> {snap.repositories?.length || snap.analysis?.repository_count || 0}
                    </div>
                    <div>
                      <span className="font-semibold">Quality:</span> {snap.analysis?.code_quality_score ?? snap.raw_analysis?.code_quality_score ?? 0}/100
                    </div>
                    <div>
                      <span className="font-semibold">Skills Detected:</span> {snap.detected_skills?.length || 0}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <MoreList items={snap.detected_skills || []} limit={10} render={(sk) => (
                      <span key={sk} className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        {sk}
                      </span>
                    )} />
                  </div>
                </div>
              ))}

              {!snapshots.length && (
                <p className="text-center py-6 text-sm text-slate-500">No snapshots recorded yet. Run a GitHub verification scan.</p>
              )}
            </div>

            {snapshots.length >= 2 && (
              <div className="mt-6 border-t pt-4 flex items-center justify-between">
                <p className="text-xs text-slate-500">Compare progression across snapshots:</p>
                <button
                  type="button"
                  onClick={() => {
                    setShowHistoryModal(false);
                    setShowCompareModal(true);
                    runComparison();
                  }}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 transition flex items-center gap-1.5"
                >
                  <GitPullRequest size={14} /> Compare Snapshots
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Snapshot Compare Modal */}
      {showCompareModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <GitPullRequest className="text-indigo-600" size={20} /> Historical Snapshot Comparison
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Observe repository, technology, and test evidence changes over time.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowCompareModal(false)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
              >
                <X size={20} />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-600">Base / Earlier Snapshot</label>
                <select
                  value={compareFromId}
                  onChange={(e) => setCompareFromId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 p-2 text-xs bg-white"
                >
                  {snapshots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.scanned_at ? new Date(s.scanned_at).toLocaleDateString() : s.id} (ID: {s.id.slice(0, 6)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600">Target / Later Snapshot</label>
                <select
                  value={compareToId}
                  onChange={(e) => setCompareToId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 p-2 text-xs bg-white"
                >
                  {snapshots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.scanned_at ? new Date(s.scanned_at).toLocaleDateString() : s.id} (ID: {s.id.slice(0, 6)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={runComparison}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 transition"
              >
                Re-Compare
              </button>
            </div>

            {compareData && (
              <div className="mt-4 space-y-3">
                <div className="rounded-xl border border-green-200 bg-green-50 p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-green-800">Newly Detected Skills</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {(compareData.changes?.new_skills_detected || []).length > 0 ? (
                      compareData.changes.new_skills_detected.map((sk) => (
                        <span key={sk} className="rounded-md bg-white border border-green-300 px-2 py-0.5 text-xs font-bold text-green-800">
                          + {sk}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-green-700">No new skills detected between these dates</span>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-blue-800">New Evidence & Capabilities Added</p>
                  <ul className="mt-1 list-disc list-inside text-xs text-blue-900 space-y-1">
                    {(compareData.changes?.new_evidence || []).length > 0 ? (
                      compareData.changes.new_evidence.map((ev, i) => <li key={i}>{ev}</li>)
                    ) : (
                      <li>No new file/test markers added</li>
                    )}
                  </ul>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-700">New Repositories</p>
                  <p className="text-xs text-slate-600 mt-1">
                    {(compareData.changes?.new_repositories || []).join(', ') || 'No new repositories created.'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function EvidenceMetric({ label, value, icon }) {
  return (
    <div className="rounded-2xl bg-white p-4 ring-1 ring-blue-100 shadow-sm transition hover:-translate-y-0.5 hover:shadow-soft">
      <p className="text-xs text-slate-500 flex items-center justify-between">
        {label}
        {icon}
      </p>
      <p className="mt-1 text-base font-extrabold text-slate-900">{value}</p>
    </div>
  );
}

function StructuredSections({ data, token, onAdded, onRemoved }) {
  const empty = {
    languages: { language: '', speaking_level: '', reading_level: '', writing_level: '' },
    projects: { name: '', description: '', technologies: '', soft_skills: '' },
    certifications: {
      name: '',
      issuer: '',
      description: '',
      issue_date: '',
      expiry_date: '',
      credential_id: '',
      credential_url: '',
      relevant_skills: '',
    },
    education: { qualification: '', institution: '', field: '', start_year: '', end_year: '', grade: '' },
  };
  const [forms, setForms] = useState(empty);
  const [open, setOpen] = useState('');
  const [error, setError] = useState('');
  const [expandedLists, setExpandedLists] = useState({});
  const remove = async (section, item) => {
    if (!item?.id || !window.confirm('Remove this item from your profile?')) return;
    setError('');
    try {
      await apiRequest(`/api/candidates/me/${section}/${encodeURIComponent(item.id)}?token=${encodeURIComponent(token)}`, { method: 'DELETE' });
      onRemoved?.(section, item.id);
    } catch (err) { setError(friendlyError(err)); }
  };
  const add = async (section) => {
    setError('');
    try {
      const raw = forms[section];
      const payload = { ...raw };
      if (section === 'projects') {
        payload.technologies = raw.technologies.split(',').map((item) => item.trim()).filter(Boolean);
        payload.soft_skills = raw.soft_skills ? raw.soft_skills.split(',').map((item) => item.trim()).filter(Boolean) : [];
      }
      if (section === 'certifications') payload.relevant_skills = raw.relevant_skills.split(',').map((item) => item.trim()).filter(Boolean);
      if (section === 'education') {
        payload.start_year = raw.start_year ? Number(raw.start_year) : null;
        payload.end_year = raw.end_year ? Number(raw.end_year) : null;
      }
      const item = await apiRequest(`/api/candidates/me/${section}?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onAdded(section, item);
      setForms((current) => ({ ...current, [section]: empty[section] }));
      setOpen('');
    } catch (err) {
      setError(friendlyError(err));
    }
  };
  const sections = [
    {
      key: 'languages',
      title: 'Languages',
      icon: <Languages size={18} />,
      empty: 'No languages extracted yet.',
      render: (item) => (
        <>
          <b>{item.language}</b>
          <span>
            {[item.speaking_level && `Speaking: ${item.speaking_level}`, item.reading_level && `Reading: ${item.reading_level}`, item.writing_level && `Writing: ${item.writing_level}`]
                .filter(Boolean)
                .join(' · ') ||
              'Level not provided'}
          </span>
        </>
      ),
    },
    {
      key: 'projects',
      title: 'Projects',
      icon: <FolderGit2 size={18} />,
      empty: 'No projects extracted yet.',
      render: (item) => (
        <>
          <b className="break-words [overflow-wrap:anywhere]">{item.name}</b>
          <span className="break-words [overflow-wrap:anywhere]">{item.description || item.candidate_contribution || 'No description provided'}</span>
          {Array.isArray(item.soft_skills) && item.soft_skills.length > 0 && (
            <small className="break-words [overflow-wrap:anywhere]">Soft skills: {item.soft_skills.join(', ')}</small>
          )}
          <small className="break-words [overflow-wrap:anywhere]">{(item.technologies || []).join(', ')}</small>
        </>
      ),
    },
    {
      key: 'certifications',
      title: 'Certifications',
      icon: <Award size={18} />,
      empty: 'No certifications extracted yet.',
      render: (item) => (
        <>
          <b className="break-words [overflow-wrap:anywhere]">{item.name}</b>
          <span className="break-words [overflow-wrap:anywhere]">
            {[
              item.issuer,
              item.issue_date && `Issued: ${item.issue_date}`,
              item.expiry_date && `Expires: ${item.expiry_date}`,
            ].filter(Boolean).join(' | ') || 'Issuer not provided'}
          </span>
          {item.description && <span className="break-words [overflow-wrap:anywhere]">{item.description}</span>}
          {Array.isArray(item.relevant_skills) && item.relevant_skills.length > 0 && (
            <small className="break-words [overflow-wrap:anywhere]">Skills: {item.relevant_skills.join(', ')}</small>
          )}
          {item.credential_id && <small className="break-words [overflow-wrap:anywhere]">Credential ID: {item.credential_id}</small>}
          {item.credential_url && (() => {
            const rawUrl = item.credential_url.trim();
            const href = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
            return (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 self-start break-all font-semibold text-blue-700 hover:underline"
              >
                <ExternalLink size={13} /> View credential
              </a>
            );
          })()}

        </>
      ),
    },
    {
      key: 'education',
      title: 'Education details',
      icon: <GraduationCap size={18} />,
      empty: 'No education details extracted yet.',
      render: (item) => (
        <>
          <b>{item.degree || item.qualification}</b>
          <span>{[item.field, item.institution].filter(Boolean).join(' · ') || 'Institution not provided'}</span>
          <small>
            {[item.start_year, item.end_year].filter(Boolean).join(' – ')} {item.grade ? ` · ${item.grade}` : ''}
          </small>
        </>
      ),
    },
  ];
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {sections.map((section) => (
        <section key={section.key} className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h4 className="flex items-center gap-2 font-bold text-slate-900">
              {section.icon}
              {section.title}
            </h4>
            <button
              type="button"
              onClick={() => {
                setError('');
                setOpen(open === section.key ? '' : section.key);
              }}
              className="rounded-lg border border-blue-200 px-3 py-1 text-xs font-bold text-blue-700"
            >
              {open === section.key ? 'Cancel' : '+ Add manually'}
            </button>
          </div>
          {open === section.key && (
            <ManualRecordForm
              section={section.key}
              value={forms[section.key]}
              setValue={(value) => setForms((current) => ({ ...current, [section.key]: value }))}
              onSave={() => add(section.key)}
              error={error}
            />
          )}
          <div className="mt-3 space-y-2">
            {(data?.[section.key] || []).length ? (
              (expandedLists[section.key] ? data[section.key] : data[section.key].slice(0, RECORD_PREVIEW)).map((item, index) => (
                <div key={item.id || index} className="group/rec relative flex min-w-0 flex-col gap-0.5 rounded-xl border-l-4 border-blue-400 bg-slate-50/80 py-3 pl-4 pr-10 text-sm text-slate-600 ring-1 ring-slate-100 [&_b]:text-slate-900">
                  {item.id && (
                    <button type="button" onClick={() => remove(section.key, item)} aria-label="Remove" title="Remove"
                      className="absolute right-2 top-2 rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600">
                      <X size={15} />
                    </button>
                  )}
                  {section.render(item)}
                  <small className="mt-1 break-words text-blue-600 [overflow-wrap:anywhere]">
                    {(item.sources || [item.source])
                      .filter(Boolean)
                      .map((source) => (source === 'cv_gemini' ? 'CV · Gemini' : source === 'candidate_manual' ? 'Manual' : source))
                      .join(' + ')}
                  </small>
                </div>
              ))
            ) : (
              <p className="text-sm text-slate-400">{section.empty}</p>
            )}
            {(data?.[section.key] || []).length > RECORD_PREVIEW && (
              <button type="button" onClick={() => setExpandedLists((current) => ({ ...current, [section.key]: !current[section.key] }))} className="w-full rounded-lg border border-blue-200 py-2 text-sm font-bold text-blue-700 hover:bg-blue-50">
                {expandedLists[section.key] ? 'Show less' : `See more (${data[section.key].length - RECORD_PREVIEW})`}
              </button>
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

function ManualRecordForm({ section, value, setValue, onSave, error }) {
  const LANGUAGE_OPTIONS = ['English', 'Sinhala', 'Tamil'];
  const PROFICIENCY_OPTIONS = ['Basic', 'Moderate', 'Fluent'];
  const field = (name, placeholder, type = 'text') => (
    <input
      type={type}
      value={value[name] ?? ''}
      onChange={(e) => setValue({ ...value, [name]: e.target.value })}
      placeholder={placeholder}
      className="min-w-0 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm"
    />
  );
  const select = (name, label, options) => (
    <label className="text-xs font-semibold text-slate-600">
      {label}
      <select
        required
        value={value[name] ?? ''}
        onChange={(e) => setValue({ ...value, [name]: e.target.value })}
        className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-800"
      >
        <option value="" disabled>Select {label.toLowerCase()}</option>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );
  return (
    <div className="mt-3 grid gap-2 rounded-lg bg-blue-50 p-3">
      {section === 'languages' && (
        <>
          {select('language', 'Language', LANGUAGE_OPTIONS)}
          <div className="grid gap-2 sm:grid-cols-3">
            {select('speaking_level', 'Speaking', PROFICIENCY_OPTIONS)}
            {select('reading_level', 'Reading', PROFICIENCY_OPTIONS)}
            {select('writing_level', 'Writing', PROFICIENCY_OPTIONS)}
          </div>
        </>
      )}
      {section === 'projects' && (
        <>
          {field('name', 'Project name')}
          {field('description', 'Description')}
          {field('technologies', 'Technologies, comma separated')}
          {field('soft_skills', 'Soft skills, comma separated')}
        </>
      )}
      {section === 'certifications' && (
        <>
          {field('name', 'Certification name')}
          {field('issuer', 'Issuing organization')}
          {field('description', 'Description')}
          <div className="grid grid-cols-2 gap-2">
            {field('issue_date', 'Issue date')}
            {field('expiry_date', 'Expiry date')}
          </div>
          {field('credential_id', 'Credential ID')}
          {field('credential_url', 'Credential URL', 'url')}
          {field('relevant_skills', 'Relevant skills, comma separated')}
        </>
      )}
      {section === 'education' && (
        <>
          {field('qualification', 'Qualification / degree')}
          {field('institution', 'Institution')}
          {field('field', 'Field of study')}
          <div className="grid grid-cols-2 gap-2">
            {field('start_year', 'Start year', 'number')}
            {field('end_year', 'End year', 'number')}
          </div>
          {field('grade', 'GPA / grade / class')}
        </>
      )}
      {error && <p className="text-xs font-semibold text-red-700">{error}</p>}
      <button type="button" onClick={onSave} className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-bold text-white">
        Save structured record
      </button>
    </div>
  );
}

function Field({ label, value, onChange, placeholder, required, icon, type = 'text', min, inline = false }) {
  if (inline) {
    return (
      <div className="flex items-center gap-2">
        <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">{label}</label>
        <input
          type={type}
          min={min}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-20 rounded-lg border border-slate-300 py-1 px-2 text-sm outline-none focus:border-blue-500"
        />
      </div>
    );
  }
  return (
    <div>
      <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">{label}</label>
      <div className="relative mt-1.5">
        {icon && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">{icon}</span>}
        <input
          type={type}
          min={min}
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`w-full rounded-xl border border-slate-200 bg-slate-50/70 py-3 pr-3 text-sm outline-none transition hover:border-blue-200 focus:bg-white ${
            icon ? 'pl-10' : 'pl-3'
          }`}
        />
      </div>
    </div>
  );
}


/** Resize an image in the browser (longest side 800 px, JPEG 0.85) so uploads are small and fast. */
function shrinkImage(file, maxSide = 800) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      if (scale === 1 && file.size <= 2 * 1024 * 1024) { resolve(file); return; }
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => resolve(blob ? new File([blob], 'photo.jpg', { type: 'image/jpeg' }) : file), 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}
