import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Briefcase, Eye, EyeOff, KeyRound, Mail, ShieldCheck, User } from 'lucide-react';
import BrandLogo from './BrandLogo';
import { apiRequest, friendlyError } from '../services/api';

const emailPattern = /^\S+@\S+\.\S+$/;

export default function LoginPage({ onLogin, onAuthenticated, initialError = '', initialMode = 'login', onBack, candidateOnly = false }) {
  // Arrived from a shared job link: the visitor is a candidate, so the recruiter option is hidden
  const defaultRole = candidateOnly ? 'candidate' : '';
  const [mode, setMode] = useState(initialMode);
  const [method, setMethod] = useState(initialMode === 'register' ? 'otp' : 'password');
  const [role, setRole] = useState(defaultRole);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [company, setCompany] = useState('');
  const [location, setLocation] = useState('');
  const [code, setCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(initialError);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  // Remembered from the last visit so the Google button appears at once instead of after the API call
  const [googleClientId, setGoogleClientId] = useState(() => { try { return localStorage.getItem('tv-google-client-id') || ''; } catch { return ''; } });
  const [pendingGoogleCredential, setPendingGoogleCredential] = useState('');
  const [googleRoleGate, setGoogleRoleGate] = useState(false);
  const googleButton = useRef(null);
  // Latest values for the Google callback. Google keeps the callback passed to initialize(),
  // so reading state through a ref avoids using stale role/mode values.
  const latest = useRef({});
  latest.current = { mode, role, company, location, onAuthenticated };

  useEffect(() => {
    apiRequest('/api/auth/config').then((config) => {
      const id = config.googleClientId || '';
      setGoogleClientId(id);
      try { if (id) localStorage.setItem('tv-google-client-id', id); else localStorage.removeItem('tv-google-client-id'); } catch { /* storage blocked */ }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!googleClientId) return undefined;
    const render = () => {
      if (!window.google?.accounts?.id || !googleButton.current) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async ({ credential }) => {
          const { mode, role, company, location, onAuthenticated } = latest.current;
          setError('');
          // Sign in: no role needed; an existing account signs in with its own role.
          // Create account: the role is chosen first.
          if (mode === 'register' && !role) {
            // Google verified the email; keep it and ask for the role to finish creating the account
            setPendingGoogleCredential(credential);
            setNotice('Google verified your email. Choose Candidate or Recruiter to finish creating your account.');
            return;
          }
          setSubmitting(true);
          try {
            const result = await apiRequest('/api/auth/google', {
              method: 'POST', body: JSON.stringify({ credential, role: mode === 'login' ? '' : role, company: company.trim(), location: location.trim() }),
            });
            onAuthenticated(result);
          } catch (requestError) {
            if (requestError.status === 400 && role === 'recruiter' && requestError.message.includes('Company name')) {
              setPendingGoogleCredential(credential);
              setCompany('');
              setLocation('');
              setNotice('Google verified your name and email. Add your company details to finish creating the recruiter account.');
            } else if (requestError.status === 409 && /already registered as/i.test(requestError.message)) {
              // Existing account, wrong role chosen: stay on sign in and explain which role to pick.
              setError(friendlyError(requestError));
              setRole(defaultRole);
            } else if (requestError.status === 409 && mode === 'login') {
              setPendingGoogleCredential(credential);
              setMode('register');
              setMethod('otp');
              setRole(defaultRole);
              setNotice('Google verified your email. Choose Candidate or Recruiter to finish creating your account.');
            } else {
              setError(friendlyError(requestError));
            }
          } finally {
            setSubmitting(false);
          }
        },
      });
      googleButton.current.innerHTML = '';
      // Google draws a fixed-width button: fit it to the container so it is never cut off on phones
      const buttonWidth = Math.max(200, Math.min(360, Math.floor(googleButton.current.getBoundingClientRect().width || 300)));
      window.google.accounts.id.renderButton(googleButton.current, { theme: 'outline', size: 'large', width: buttonWidth, text: mode === 'login' ? 'signin_with' : 'signup_with' });
    };
    let script = document.querySelector('script[data-google-identity]');
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.dataset.googleIdentity = 'true';
      document.head.appendChild(script);
    }
    script.addEventListener('load', render);
    render();
    return () => script?.removeEventListener('load', render);
  }, [googleClientId, mode, role, pendingGoogleCredential]);

  const completeGoogleRegistration = async () => {
    if (!role) return setError('Please choose Candidate or Recruiter.');
    if (role === 'recruiter' && (!company.trim() || !location.trim())) {
      return setError('Company name and location are required for recruiter accounts.');
    }
    setError(''); setSubmitting(true);
    try {
      const result = await apiRequest('/api/auth/google', {
        method: 'POST', body: JSON.stringify({ credential: pendingGoogleCredential, role, company: company.trim(), location: location.trim() }),
      });
      onAuthenticated(result);
    } catch (requestError) {
      setError(friendlyError(requestError));
      if (requestError.status === 401) setPendingGoogleCredential('');
    } finally {
      setSubmitting(false);
    }
  };

  const validateIdentityFields = () => {
    if (!emailPattern.test(email.trim())) return 'Please enter a valid email address.';
    if (mode === 'register' && !role) return 'Please choose Candidate or Recruiter.';
    if (mode === 'register' && !name.trim()) return 'Please enter your name.';
    if (mode === 'register' && role === 'recruiter' && (!company.trim() || !location.trim())) return 'Please enter your company name and location.';
    return '';
  };

  const handlePassword = async (event) => {
    event.preventDefault();
    const validation = validateIdentityFields();
    if (validation) return setError(validation);
    if (password.length < 6) return setError('Password must contain at least 6 characters.');
    setError(''); setSubmitting(true);
    const credentials = { mode, role, name: name.trim(), email: email.trim().toLowerCase(), password, company: company.trim(), location: location.trim() };
    const result = await onLogin(credentials);
    setSubmitting(false);
    if (result?.error) setError(result.error);
  };

  const requestOtp = async () => {
    const validation = validateIdentityFields();
    if (validation) return setError(validation);
    setError(''); setNotice(''); setSubmitting(true);
    try {
      const result = await apiRequest('/api/auth/otp/request', {
        method: 'POST', body: JSON.stringify({ email: email.trim().toLowerCase(), purpose: mode }),
      });
      setOtpSent(true);
      setNotice(result.developmentCode ? `${result.message} Code: ${result.developmentCode}` : result.message);
    } catch (requestError) {
      setError(friendlyError(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  const verifyOtp = async (event) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) return setError('Enter the 6-digit code from your email.');
    if (mode === 'reset' && newPassword.length < 8) return setError('New password must contain at least 8 characters.');
    setError(''); setSubmitting(true);
    try {
      const result = await apiRequest('/api/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase(), code, purpose: mode, role, name: name.trim(), company: company.trim(), location: location.trim(), new_password: newPassword }),
      });
      onAuthenticated(result);
    } catch (requestError) {
      setError(friendlyError(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  const changeMode = () => {
    const nextMode = mode === 'login' ? 'register' : 'login';
    setMode(nextMode);
    setRole(defaultRole);
    setPendingGoogleCredential('');
    setGoogleRoleGate(false);
    setMethod(nextMode === 'register' ? 'otp' : 'password');
    setOtpSent(false); setCode(''); setError(''); setNotice('');
  };

  const openForgotPassword = () => {
    setMode('reset'); setMethod('otp'); setOtpSent(false); setCode(''); setNewPassword(''); setError(''); setNotice('');
  };

  // Browsers ignore autocomplete="off" for saved logins, so the fields stay read-only until the
  // user clicks or tabs into them. This stops old emails and passwords from being filled in.
  const noAutofill = { readOnly: true, onFocus: (e) => { e.currentTarget.readOnly = false; } };
  const inputClass = 'w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm outline-none transition hover:border-slate-300 focus:bg-white';

  return (
    <main className="relative min-h-screen overflow-hidden px-4 py-12 text-slate-900">
      <div className="pointer-events-none absolute -left-32 top-0 h-[30rem] w-[30rem] rounded-full bg-blue-300/25 blur-3xl animate-float-blob" />
      <div className="pointer-events-none absolute -right-32 bottom-0 h-[28rem] w-[28rem] rounded-full bg-indigo-200/30 blur-3xl animate-float-blob [animation-delay:-7s]" />
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-cyan-400/10 blur-3xl animate-float-blob [animation-delay:-13s]" />
      <button onClick={onBack} className="group fixed left-5 top-5 z-10 inline-flex items-center gap-2 rounded-full border border-blue-100 bg-white/80 px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm backdrop-blur hover:border-blue-300 hover:bg-white hover:text-blue-800"><ArrowLeft size={18} className="transition-transform group-hover:-translate-x-0.5"/> Back</button>
      <div className="relative mx-auto flex w-full max-w-[444px] animate-fade-up flex-col items-center overflow-hidden rounded-[28px] border border-white/60 bg-white/95 px-6 py-9 shadow-[0_40px_80px_-30px_rgb(20_92_130/0.45)] backdrop-blur-xl sm:mt-4 sm:px-9">
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-blue-500 via-indigo-500 to-cyan-400 bg-[length:200%_100%] animate-gradient-pan" />
        <BrandLogo compact />
        <h1 className="mb-7 mt-5 text-center text-2xl font-extrabold tracking-tight text-slate-900">{mode === 'login' ? 'Sign in to Talquev' : mode === 'reset' ? 'Reset your password' : 'Create your Talquev account'}</h1>

        {(mode === 'register' || googleRoleGate) && <div className="mb-4 w-full">
          {googleRoleGate && mode === 'login' && <p className="mb-2 text-center text-sm font-semibold text-slate-700">Continue with Google as</p>}
          {candidateOnly ? <p className="flex items-center justify-center gap-2 rounded-2xl border border-blue-100 bg-blue-50 px-3 py-2.5 text-sm font-semibold text-blue-800"><User size={17}/> Candidate account: apply for jobs</p> :
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-slate-100/80 p-1.5">
          <button type="button" onClick={() => setRole('candidate')} className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold ${role === 'candidate' ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-glow' : 'text-slate-500 hover:bg-white hover:text-slate-800'}`}><User size={17}/> Candidate</button>
          <button type="button" onClick={() => setRole('recruiter')} className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold ${role === 'recruiter' ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-glow' : 'text-slate-500 hover:bg-white hover:text-slate-800'}`}><Briefcase size={17}/> Recruiter</button>
          </div>}
        </div>}

        {!pendingGoogleCredential && !googleRoleGate && <form onSubmit={method === 'password' ? handlePassword : verifyOtp} autoComplete="off" className="w-full space-y-4">
          {mode === 'register' && <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">Full name</label><input value={name} onChange={(e)=>setName(e.target.value)} className={inputClass} placeholder="Enter your name"/></div>}
          {mode === 'register' && role === 'recruiter' && <><div><label className="mb-1.5 block text-sm font-semibold text-slate-700">Company name</label><input value={company} onChange={(e)=>setCompany(e.target.value)} className={inputClass}/></div><div><label className="mb-1.5 block text-sm font-semibold text-slate-700">Company location</label><input value={location} onChange={(e)=>setLocation(e.target.value)} className={inputClass}/></div></>}
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700">Valid email address</label>
            <input type="email" name="tv-login-email" value={email} onChange={(e)=>{ setEmail(e.target.value); setOtpSent(false); }} className={inputClass} placeholder="Enter your email address" autoComplete="off" {...noAutofill}/>
          </div>
          {method === 'password' ? <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700">Password</label>
            <div className="relative"><input type={showPassword ? 'text' : 'password'} name="tv-login-password" value={password} onChange={(e)=>setPassword(e.target.value)} className={`${inputClass} pr-11`} placeholder="Enter your password" autoComplete="new-password" {...noAutofill}/><button type="button" onClick={()=>setShowPassword(v=>!v)} className="absolute right-3 top-2.5 text-slate-400">{showPassword ? <EyeOff size={19}/> : <Eye size={19}/>}</button></div>
            <div className="mt-2 text-right"><button type="button" onClick={openForgotPassword} className="text-sm text-blue-600 hover:underline">Forgot password?</button></div>
          </div> : otpSent && <><div><label className="mb-1.5 block text-sm font-semibold text-slate-700">Verification code</label><input value={code} onChange={(e)=>setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" className={`${inputClass} text-center text-lg font-bold tracking-[0.4em]`} placeholder="000000"/></div>{mode === 'reset' && <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">New password</label><input type={showPassword ? 'text' : 'password'} value={newPassword} onChange={(e)=>setNewPassword(e.target.value)} minLength={8} className={inputClass} placeholder="At least 8 characters" autoComplete="new-password"/></div>}</>}

          {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</p>}
          {error && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}

          {method === 'otp' && !otpSent ? <button type="button" onClick={requestOtp} disabled={submitting} className="w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60">{submitting ? 'Sending code...' : mode === 'reset' ? 'Send password reset code' : 'Send verification code'}</button> : <button type="submit" disabled={submitting} className="w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60">{submitting ? 'Please wait...' : mode === 'reset' ? 'Reset password' : method === 'otp' ? 'Verify and continue' : mode === 'login' ? 'Sign in' : 'Create account'}</button>}
          {method === 'otp' && <div className="flex justify-center gap-4 text-sm"><button type="button" onClick={()=>{ setMethod(mode === 'register' ? 'otp' : 'password'); setOtpSent(false); setCode(''); setError(''); }} className="text-blue-600 hover:underline">{mode === 'login' ? 'Use password' : 'Change email'}</button>{otpSent && <button type="button" onClick={requestOtp} disabled={submitting} className="text-blue-600 hover:underline">Send new code</button>}</div>}
        </form>}

        {googleClientId && mode !== 'reset' && !pendingGoogleCredential && <>
          <div className="my-6 flex w-full items-center gap-3 text-sm text-slate-500"><span className="h-px flex-1 bg-gradient-to-r from-transparent to-slate-300"/>or<span className="h-px flex-1 bg-gradient-to-l from-transparent to-slate-300"/></div>
          {/* Sign in: Google button shows directly (an existing account keeps its own role).
              Create account: choose Candidate or Recruiter first. */}
          {/* Google button is always visible. When creating an account without a role chosen yet,
              Google verifies the email first and the role is asked right after. */}
          <div ref={googleButton} className="flex min-h-11 w-full max-w-full justify-center overflow-hidden"/>
        </>}
        {pendingGoogleCredential && <div className="w-full space-y-4">
          {notice && <p className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-700">{notice}</p>}
          {role === 'recruiter' && <>
            <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">Company name</label><input value={company} onChange={(e)=>setCompany(e.target.value)} className={inputClass} placeholder="Enter company name" /></div>
            <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">Company location</label><input value={location} onChange={(e)=>setLocation(e.target.value)} className={inputClass} placeholder="Enter company location" /></div>
          </>}
          {error && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
          <button type="button" onClick={completeGoogleRegistration} disabled={!role || (role === 'recruiter' && (!company.trim() || !location.trim())) || submitting} className="w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
            {submitting ? 'Creating account...' : role ? `Continue as ${role === 'candidate' ? 'Candidate' : 'Recruiter'}` : 'Choose an account type above'}
          </button>
        </div>}

        {mode === 'login' && method === 'password' && (
          <button
            type="button"
            onClick={()=>setMethod('otp')}
            className="mt-4 flex min-h-11 w-full items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:-translate-y-px hover:border-blue-200 hover:bg-blue-50/40 hover:shadow-soft focus:outline-none focus:ring-2 focus:ring-blue-200"
          >
            <Mail size={18} className="text-blue-600" />
            Sign in with an email OTP
          </button>
        )}
        <div className="mt-6 flex w-full items-center justify-center gap-1.5 text-sm text-slate-600">
          <span>{mode === 'reset' ? 'Remembered your password?' : mode === 'login' ? 'New to Talquev?' : 'Already have an account?'}</span>
          <button
            type="button"
            onClick={mode === 'reset' ? () => { setMode('login'); setMethod('password'); setOtpSent(false); setError(''); setNotice(''); } : changeMode}
            className="rounded px-1.5 py-1 font-semibold text-blue-600 transition hover:bg-blue-50 hover:text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-200"
          >
            {mode === 'login' ? 'Create an account' : 'Sign in'}
          </button>
        </div>
        <p className="mt-8 flex items-center gap-2 text-xs text-slate-400"><ShieldCheck size={14}/> Email ownership is verified before account creation</p>
      </div>
    </main>
  );
}
