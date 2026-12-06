import React, { Suspense, lazy, useEffect, useState } from 'react';
import { LayoutDashboard, Loader2, LogOut, ShieldCheck, User } from 'lucide-react';
const CandidateDashboard = lazy(() => import('./components/CandidateDashboard'));   // loaded only when needed
const RecruiterDashboard = lazy(() => import('./components/RecruiterDashboard'));   // loaded only when needed
import LoginPage from './components/LoginPage';
const ProfilePage = lazy(() => import('./components/ProfilePage'));   // loaded only when needed
import BrandLogo from './components/BrandLogo';
import LandingPage from './components/LandingPage';
import ChatAssistant from './components/ChatAssistant';
import NotificationBell from './components/NotificationBell';
const AdminPanel = lazy(() => import('./components/AdminPanel'));   // loaded only when needed
import { apiRequest, setAuthToken, friendlyError } from './services/api';

// Key name used to persist authentication session token in browser LocalStorage
const TOKEN_KEY = 'tv_session_token';

// Job a visitor clicked "Apply now" on before signing in (so we can return them to it)
const PENDING_JOB_KEY = 'tv_pending_job';
function readPendingJob() {
  try { return window.sessionStorage.getItem(PENDING_JOB_KEY) || ''; } catch { return ''; }
}
function storePendingJob(jobId) {
  try {
    if (jobId) window.sessionStorage.setItem(PENDING_JOB_KEY, jobId);
    else window.sessionStorage.removeItem(PENDING_JOB_KEY);
  } catch { /* storage restricted */ }
}

// Share links: /jobs/<jobId> opens one job, /careers/<recruiterId> lists one company's jobs
function readShareLink() {
  const match = window.location.pathname.match(/^\/(jobs|careers)\/([A-Za-z0-9-]{1,64})\/?$/);
  return match ? { kind: match[1], id: match[2] } : null;
}
function clearShareLink() {
  try { window.history.replaceState(null, '', '/'); } catch { /* old browser */ }
}

// Helper function to safely read authentication token from browser LocalStorage
function readToken() {
  try { return window.localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}

// Helper function to store or remove authentication token in browser LocalStorage
function storeToken(token) {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch { /* Keeps app working even if browser cookies/storage are restricted */ }
}

/**
 * Root React Application Component
 * 
 * Manages central application state:
 * 1. User session & authentication token
 * 2. Active view page ('dashboard' or 'profile')
 * 3. Shared state for jobs list and candidate applications list
 */
export default function App() {
  // Central Application React States
  const [token, setToken] = useState(readToken); // Auth session token
  setAuthToken(token); // every API call sends it as an Authorization header
  const [user, setUser] = useState(null);       // Current logged-in user object ({ id, name, role, email, ... })
  const [jobs, setJobs] = useState([]);         // List of job postings
  const [applications, setApplications] = useState([]); // List of job applications
  const [focusApplication, setFocusApplication] = useState(null); // { id, at } from a clicked notification
  const [page, setPage] = useState('dashboard'); // Navigation view state ('dashboard' | 'profile')
  const [loading, setLoading] = useState(Boolean(token)); // Spinner loading state
  const [startupError, setStartupError] = useState(''); // Global startup error message
  const [reloadKey, setReloadKey] = useState(0);         // bump to retry loading after a temporary error
  const [authMode, setAuthMode] = useState(null); // Auth modal mode ('login' | 'register' | null)
  const [share, setShare] = useState(readShareLink);    // shared job / careers link the visitor arrived on
  const [pendingJobId, setPendingJobId] = useState(() => {
    // A signed-in candidate opening a shared job link goes straight to that job
    const link = readShareLink();
    if (link?.kind === 'jobs') { storePendingJob(link.id); return link.id; }
    return readPendingJob();
  });
  const rememberJob = (jobId) => { storePendingJob(jobId); setPendingJobId(jobId || ''); };
  const leaveShare = () => { clearShareLink(); setShare(null); };
  // Once signed in, the address bar goes back to the app's home address
  useEffect(() => { if (user && share) leaveShare(); }, [user, share]);

  // STEP 1: Fetch initial application data on component mount or token state change
  useEffect(() => {
    // If not logged in, fetch public job listings for landing page view
    if (!token) {
      setLoading(true);
      apiRequest('/api/public/jobs')
        .then((data) => setJobs(data || []))
        .catch(() => setJobs([]))
        .finally(() => setLoading(false));
      return;
    }

    // If logged in, fetch complete app data (user account, jobs, applications).
    // Only a rejected session (401) signs the user out. Temporary problems (server waking up,
    // network hiccup, rate limit) are retried, so a page refresh never logs anyone out by accident.
    let cancelled = false;
    const loadAppData = async () => {
      const waits = [0, 3000, 8000, 15000];
      for (let attempt = 0; attempt < waits.length; attempt += 1) {
        if (waits[attempt]) await new Promise((resolve) => setTimeout(resolve, waits[attempt]));
        if (cancelled) return;
        try {
          const data = await apiRequest(`/api/app-data?token=${encodeURIComponent(token)}`);
          if (cancelled) return;
          setUser(data.user);
          setJobs(data.jobs || []);
          setApplications(data.applications || []);
          setStartupError('');
          setLoading(false);
          return;
        } catch (error) {
          if (cancelled) return;
          if (error.status === 401) {          // session really expired or revoked
            storeToken('');
            setToken('');
            setUser(null);
            setStartupError(friendlyError(error));
            setLoading(false);
            return;
          }
          if (attempt === waits.length - 1) {  // keep the session; let the user try again
            setStartupError(friendlyError(error));
            setLoading(false);
          }
        }
      }
    };
    loadAppData();
    return () => { cancelled = true; };
  }, [token, reloadKey]);

  // STEP 2: Handle user Login and Registration requests
  const handleAuth = async (credentials) => {
    try {
      const result = await apiRequest('/api/auth', {
        method: 'POST',
        body: JSON.stringify(credentials),
      });
      storeToken(result.token);
      setStartupError('');
      setToken(result.token);
      setUser(result.user);
      return {};
    } catch (error) {
      return { error: friendlyError(error) };
    }
  };

  const acceptAuthentication = (result) => {
    storeToken(result.token);
    setStartupError('');
    setToken(result.token);
    setUser(result.user);
  };

  // STEP 3: API helper functions for mutating state (Profile, Jobs, Applications)
  const saveProfile = async (profile) => {
    const updated = await apiRequest(`/api/profile?token=${encodeURIComponent(token)}`, {
      method: 'PATCH',
      body: JSON.stringify({ data: profile }),
    });
    setUser(updated);
    return updated;
  };

  const addJob = async (job) => {
    const created = await apiRequest(`/api/jobs?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      body: JSON.stringify({ data: job }),
    });
    setJobs((current) => [created, ...current]);
  };

  const updateJob = async (jobId, changes) => {
    const updated = await apiRequest(`/api/jobs/${jobId}?token=${encodeURIComponent(token)}`, {
      method: 'PATCH',
      body: JSON.stringify({ data: changes }),
    });
    setJobs((current) => current.map((job) => (job.id === jobId ? updated : job)));
  };

  // Deleting a job also removes its applications on the server
  const deleteJob = async (jobId) => {
    await apiRequest(`/api/jobs/${jobId}`, { method: 'DELETE' });
    setJobs((current) => current.filter((job) => job.id !== jobId));
    setApplications((current) => current.filter((item) => item.jobId !== jobId));
  };

  const addApplication = async (application) => {
    const created = await apiRequest(`/api/applications?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      body: JSON.stringify({ data: application }),
    });
    setApplications((current) => [created, ...current]);
    return created;
  };

  const withdrawApplication = async (applicationId) => {
    await apiRequest(`/api/applications/${applicationId}?token=${encodeURIComponent(token)}`, {
      method: 'DELETE',
    });
    setApplications((current) => current.filter((item) => item.id !== applicationId));
  };

  // Replace one application in state after a selection-step change (stage + status come from the server)
  const replaceApplication = (updated) => {
    if (!updated?.id) return;
    setApplications((current) => current.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)));
  };

  // Recruiter: permanently remove an application, allowed only once it has been rejected
  const deleteRejectedApplication = async (applicationId) => {
    await apiRequest(`/api/recruiter/applications/${applicationId}?token=${encodeURIComponent(token)}`, { method: 'DELETE' });
    setApplications((current) => current.filter((item) => item.id !== applicationId));
  };

  const updateApplicationStatus = async (applicationId, status) => {
    const updated = await apiRequest(`/api/applications/${applicationId}/status?token=${encodeURIComponent(token)}`, {
      method: 'PATCH',
      body: JSON.stringify({ data: { status } }),
    });
    setApplications((current) => current.map((item) => (item.id === applicationId ? updated : item)));
  };

  // STEP 4: Handle User Logout
  const logout = async () => {
    try {
      await apiRequest(`/api/session?token=${encodeURIComponent(token)}`, { method: 'DELETE' });
    } catch { /* Always clear local state even if network request fails */ }
    storeToken('');
    setToken('');
    setUser(null);
    setJobs([]);
    setApplications([]);
    setPage('dashboard');
  };

  // Permanently delete the account and all its data, then return to the public site
  const deleteAccount = async (confirm) => {
    await apiRequest('/api/account/delete', { method: 'POST', body: JSON.stringify({ confirm }) });
    storeToken('');
    try { window.sessionStorage.clear(); } catch { /* storage restricted */ }
    setToken('');
    setUser(null);
    setJobs([]);
    setApplications([]);
    setPage('dashboard');
  };

  // STEP 5: Render Views based on Auth State
  // View 0: a saved session is being restored (page refresh). Show a loader, never the landing
  // page, so a refresh doesn't look like a logout. On a temporary error, offer Retry / Sign out.
  if (token && !user) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center gap-4 overflow-hidden px-6 text-center text-slate-800">
        {startupError && !loading ? (
          <>
            <p className="max-w-md text-sm font-semibold text-slate-700">{startupError}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => { setStartupError(''); setLoading(true); setReloadKey((k) => k + 1); }} className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700">Try again</button>
              <button type="button" onClick={() => { storeToken(''); setToken(''); setStartupError(''); }} className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">Sign out</button>
            </div>
          </>
        ) : (
          <>
            <Loader2 className="relative animate-spin text-blue-600" size={36} />
            <p className="relative text-sm font-medium text-slate-600">Loading your workspace...</p>
          </>
        )}
      </div>
    );
  }

  // View 1: Auth Login/Register Screen
  if (!user && authMode) {
    return (
      <LoginPage
        onLogin={handleAuth}
        onAuthenticated={acceptAuthentication}
        initialError={startupError}
        initialMode={authMode}
        candidateOnly={Boolean(share || pendingJobId)}
        onBack={() => { setAuthMode(null); setStartupError(''); }}
      />
    );
  }

  // View 2: Public Landing Page for unauthenticated visitors
  if (!user) {
    return (
      <>
        <LandingPage
          jobs={jobs}
          loading={loading}
          onSignIn={() => setAuthMode('login')}
          onCreateAccount={() => setAuthMode('register')}
          onApply={(job) => rememberJob(job?.id)}
          sharedJobId={share?.kind === 'jobs' ? share.id : ''}
          companyId={share?.kind === 'careers' ? share.id : ''}
          onClearShare={leaveShare}
        />
        <ChatAssistant />
      </>
    );
  }

  // Recruiters can't apply, so drop any pending job after they sign in
  if (user && user.role === 'recruiter' && pendingJobId) storePendingJob('');

  // View 3: App Loading Spinner while fetching initial profile
  if (loading) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center gap-4 overflow-hidden text-slate-800">
        <div className="pointer-events-none absolute -left-24 top-1/4 h-80 w-80 rounded-full bg-blue-300/30 blur-3xl animate-float-blob" />
        <div className="pointer-events-none absolute -right-24 bottom-1/4 h-80 w-80 rounded-full bg-indigo-200/30 blur-3xl animate-float-blob [animation-delay:-6s]" />
        <Loader2 className="relative animate-spin text-blue-600" size={36} />
        <p className="relative text-sm font-medium text-slate-600">Loading your workspace...</p>
      </div>
    );
  }

  const navButton = (active) => `group relative flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold ${
    active
      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-glow'
      : 'text-slate-600 hover:bg-blue-50 hover:text-blue-700'
  }`;
  const initials = String(user.name || user.email || '?').trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase();

  // View 4: Main Authenticated Dashboard Shell (Header + Navigation + Active Page View)
  return (
    <div className="min-h-screen text-slate-800 font-sans flex flex-col">
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/80 shadow-[0_1px_0_rgb(255_255_255/0.6),0_8px_30px_-20px_rgb(25_26_53/0.35)] backdrop-blur-xl">
        <div className="h-0.5 w-full bg-gradient-to-r from-blue-500 via-indigo-500 to-cyan-400 bg-[length:200%_100%] animate-gradient-pan" />
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6 lg:px-8">
          <div className="min-w-0"><BrandLogo textFromSm /></div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <nav className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50/80 p-1" aria-label="Primary">
              <button onClick={() => setPage('dashboard')} className={navButton(page === 'dashboard')} aria-current={page === 'dashboard' ? 'page' : undefined}>
                <LayoutDashboard size={17} className="transition-transform group-hover:-rotate-6" />
                <span className="hidden md:inline">Home</span>
              </button>
              <button onClick={() => setPage('profile')} className={navButton(page === 'profile')} aria-current={page === 'profile' ? 'page' : undefined}>
                <User size={17} className="transition-transform group-hover:scale-110" />
                <span className="hidden md:inline">Profile</span>
              </button>
              {user.isAdmin && (
                <button onClick={() => setPage('admin')} className={navButton(page === 'admin')} aria-current={page === 'admin' ? 'page' : undefined}>
                  <ShieldCheck size={17} className="transition-transform group-hover:scale-110" />
                  <span className="hidden md:inline">Admin</span>
                </button>
              )}
            </nav>
            <div className="hidden items-center gap-2.5 border-l border-slate-200 pl-3 lg:flex">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-500 text-xs font-bold text-white ring-2 ring-white shadow-glow">{initials}</span>
              <div className="leading-tight">
                <p className="max-w-[160px] truncate text-sm font-semibold text-slate-900">{user.name || user.email}</p>
                <p className="text-xs capitalize text-slate-500">{user.role}</p>
              </div>
            </div>
            <NotificationBell onOpenApplication={user.role === 'candidate' ? (id) => { setPage('dashboard'); setFocusApplication({ id, at: Date.now() }); } : undefined} />
            <button
              type="button"
              onClick={logout}
              title="Sign out"
              aria-label="Sign out"
              className="group flex items-center gap-2 whitespace-nowrap rounded-full border border-red-200 bg-white px-3 py-2 text-sm font-bold text-red-600 hover:border-red-300 hover:bg-red-50"
            >
              <LogOut size={17} className="transition-transform group-hover:translate-x-0.5" />
              <span className="hidden min-[400px]:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>
      <main key={page} className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
        <Suspense fallback={<div className="flex justify-center py-24"><Loader2 className="animate-spin text-blue-600" size={32} /></div>}>
        {page === 'admin' && user.isAdmin ? (
          <AdminPanel />
        ) : page === 'profile' ? (
          <ProfilePage user={user} token={token} onSave={saveProfile} onDeleteAccount={deleteAccount} onPhotoChange={(url) => setUser((current) => ({ ...current, profilePhotoUrl: url }))} />
        ) : user.role === 'recruiter' ? (
          <RecruiterDashboard
            user={user}
            token={token}
            jobs={jobs.filter((job) => job.recruiterId === user.id)}
            applications={applications}
            onAddJob={addJob}
            onUpdateJob={updateJob}
            onDeleteJob={deleteJob}
            onUpdateApplicationStatus={updateApplicationStatus}
            onDeleteApplication={deleteRejectedApplication}
            onApplicationUpdated={replaceApplication}
          />
        ) : (
          <CandidateDashboard
            jobs={jobs}
            user={user}
            token={token}
            applications={applications.filter((item) => !['Withdrawn', 'Application Withdrawn'].includes(item.status))}
            onSaveProfile={saveProfile}
            onApply={addApplication}
            onWithdraw={withdrawApplication}
            onNavigateProfile={() => setPage('profile')}
            initialJobId={pendingJobId}
            onInitialJobOpened={() => rememberJob('')}
            focusApplication={focusApplication}
          />
        )}
              </Suspense>
      </main>
      <ChatAssistant token={token} user={user} />
    </div>
  );
}
