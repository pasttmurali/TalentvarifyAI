import React, { useState } from 'react';
import { apiRequest, friendlyError } from '../services/api';
import {
  Building2, CheckCircle2, Clock, Loader2, Mail, MessageCircle, Phone, Send, ShieldCheck, Sparkles, Star, Target, UserCheck, Users,
} from 'lucide-react';

// Public contact details shown on the landing page
export const CONTACT = {
  phoneDisplay: '+94 76 353 0225',
  whatsappNumber: '94763530225',
  email: 'talentvarifiai@gmail.com',
};

const whatsappLink = (text = '') => `https://wa.me/${CONTACT.whatsappNumber}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
const mailLink = (subject = '', body = '') => `mailto:${CONTACT.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

function SectionTag({ icon: Icon, children }) {
  return (
    <p className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-bold uppercase tracking-widest text-blue-700 ring-1 ring-blue-100">
      <Icon size={14} /> {children}
    </p>
  );
}

/* ------------------------------------------------------------------------------------- */
/* ABOUT US                                                                               */
/* ------------------------------------------------------------------------------------- */
export function AboutSection({ onCreateAccount }) {
  const audiences = [
    {
      icon: UserCheck,
      title: 'For candidates',
      text: 'Upload your CV once and see how your real skills match each role. Get a clear match score, know your strengths and gaps, and apply with confidence.',
      points: ['AI CV analysis', 'Skill-to-job match score', 'Track every application'],
    },
    {
      icon: Building2,
      title: 'For recruiters & companies',
      text: 'Post jobs and receive candidates already ranked by verified skills, GitHub, LinkedIn and portfolio evidence — so your team spends time only on the right people.',
      points: ['Verified skill evidence', 'Ranked shortlists', 'Faster hiring decisions'],
    },
  ];
  const steps = [
    { icon: Users, title: 'Create a profile', text: 'Candidates add their CV; recruiters add company details.' },
    { icon: Sparkles, title: 'AI verifies skills', text: 'We check CVs against real evidence like projects and code.' },
    { icon: Target, title: 'Smart matching', text: 'Each candidate is scored against every job requirement.' },
    { icon: CheckCircle2, title: 'Hire with confidence', text: 'Recruiters shortlist faster; candidates get clear feedback.' },
  ];

  return (
    <section id="about" className="relative scroll-mt-[90px] overflow-hidden bg-white/60 py-16 sm:py-24">
      <div className="pointer-events-none absolute inset-0 bg-[url('/landing-network-bg.png')] bg-cover bg-center opacity-40" />
      <div className="relative mx-auto max-w-7xl px-5 sm:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <SectionTag icon={Users}>About us</SectionTag>
          <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-5xl">
            Connecting the right <span className="bg-gradient-to-r from-blue-500 to-indigo-500 bg-clip-text text-transparent">talent</span> with the right <span className="bg-gradient-to-r from-indigo-500 to-blue-700 bg-clip-text text-transparent">company</span>
          </h2>
          <p className="mt-5 text-lg leading-8 text-slate-600">
            Talquev helps candidates prove what they can really do, and helps recruiters find the people their company truly needs — using AI-verified skills instead of guesswork.
          </p>
        </div>

        <div className="mt-12 grid gap-6 lg:grid-cols-2">
          {audiences.map(({ icon: Icon, title, text, points }) => (
            <article key={title} className="group rounded-3xl border border-blue-100 bg-white p-7 shadow-soft transition duration-300 hover:-translate-y-1 sm:p-9">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-blue-800 text-white shadow-glow transition group-hover:rotate-3 group-hover:scale-110">
                <Icon size={26} />
              </span>
              <h3 className="mt-6 text-2xl font-extrabold text-slate-950">{title}</h3>
              <p className="mt-3 leading-7 text-slate-600">{text}</p>
              <ul className="mt-6 flex flex-wrap gap-2">
                {points.map((point) => (
                  <li key={point} className="flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1.5 text-sm font-semibold text-blue-800">
                    <CheckCircle2 size={15} className="text-indigo-500" /> {point}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        <div className="mt-14">
          <h3 className="text-center text-sm font-bold uppercase tracking-widest text-blue-700">How it works</h3>
          <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ icon: Icon, title, text }, index) => (
              <li key={title} className="group relative rounded-2xl border border-blue-100 bg-white/90 p-6 transition duration-300 hover:-translate-y-1 hover:border-blue-300 hover:shadow-soft">
                <span className="absolute right-5 top-4 text-4xl font-extrabold text-blue-100 transition group-hover:text-blue-200">0{index + 1}</span>
                <Icon size={26} className="text-blue-500 transition group-hover:scale-110" />
                <p className="mt-4 font-extrabold text-slate-900">{title}</p>
                <p className="mt-1.5 text-sm leading-6 text-slate-500">{text}</p>
              </li>
            ))}
          </ol>
        </div>

        <div className="mt-12 flex justify-center">
          <button onClick={onCreateAccount} className="rounded-full bg-blue-600 px-7 py-3.5 font-bold text-white">Join Talquev today</button>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------------- */
/* FEEDBACK                                                                               */
/* ------------------------------------------------------------------------------------- */
export function FeedbackSection() {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [role, setRole] = useState('Candidate');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);

  const buildText = () => [
    'Talquev Feedback',
    `Name: ${name.trim() || 'Anonymous'}`,
    `I am a: ${role}`,
    `Rating: ${rating}/5`,
    ...(email.trim() ? [`Email: ${email.trim()}`] : []),
    '',
    message.trim(),
  ].join('\n');

  const validate = () => {
    if (!rating) return 'Please choose a star rating.';
    if (message.trim().length < 5) return 'Please write a short message.';
    return '';
  };

  // Save feedback to the database
  const save = async (event) => {
    event.preventDefault();
    const problem = validate();
    if (problem) return setError(problem);
    setError(''); setSent(''); setSaving(true);
    try {
      const result = await apiRequest('/api/public/feedback', {
        method: 'POST',
        body: JSON.stringify({ rating, role, name: name.trim(), email: email.trim(), message: message.trim() }),
      });
      setSent(result.message || 'Thank you! Your feedback has been saved.');
      setSavedOnce(true);
      setRating(0); setName(''); setEmail(''); setMessage('');
    } catch (err) {
      setError(friendlyError(err) || 'Could not save feedback. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  // Optional: also send the same text straight to the team on WhatsApp / email
  const share = (channel) => {
    const problem = validate();
    if (problem) return setError(problem);
    setError('');
    const url = channel === 'whatsapp' ? whatsappLink(buildText()) : mailLink('Talquev Feedback', buildText());
    window.open(url, channel === 'whatsapp' ? '_blank' : '_self', 'noopener');
  };

  const labels = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

  return (
    <section id="feedback" className="scroll-mt-[90px] py-16 sm:py-24">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 sm:px-8 lg:grid-cols-[.9fr_1.1fr] lg:items-center">
        <div>
          <SectionTag icon={Star}>Feedback</SectionTag>
          <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">Help us make hiring better</h2>
          <p className="mt-4 text-lg leading-8 text-slate-600">
            Tell us what you love and what we should improve. Every message is read by our team.
          </p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            {[['Quick reply', 'Usually within 24 hours', Clock], ['Private', 'We never share your details', ShieldCheck]].map(([title, text, Icon]) => (
              <div key={title} className="flex items-start gap-3 rounded-2xl border border-blue-100 bg-white/80 p-4">
                <Icon size={20} className="mt-0.5 text-blue-500" />
                <div><p className="font-bold text-slate-900">{title}</p><p className="text-sm text-slate-500">{text}</p></div>
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={save} className="rounded-3xl border border-blue-100 bg-white p-6 shadow-[0_30px_60px_-30px_rgb(20_92_130/0.4)] sm:p-8">
          <p className="text-sm font-bold text-slate-700">How was your experience?</p>
          <div className="mt-2 flex items-center gap-1" onMouseLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                aria-label={`${value} star${value > 1 ? 's' : ''}`}
                onMouseEnter={() => setHover(value)}
                onClick={() => setRating(value)}
                className="rounded-lg p-1 hover:scale-110"
              >
                <Star size={30} className={`transition ${(hover || rating) >= value ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
              </button>
            ))}
            <span className="ml-2 text-sm font-semibold text-blue-700">{labels[hover || rating]}</span>
          </div>

          <p className="mt-6 text-sm font-bold text-slate-700">I am a</p>
          <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-2xl bg-blue-50 p-1.5 ring-1 ring-blue-100">
            {['Candidate', 'Recruiter'].map((option) => (
              <button key={option} type="button" onClick={() => setRole(option)}
                className={`rounded-xl px-3 py-2.5 text-sm font-bold ${role === option ? 'bg-white text-blue-800 shadow-soft ring-1 ring-blue-100' : 'text-slate-500 hover:text-blue-800'}`}>
                {option}
              </button>
            ))}
          </div>

          <label className="mt-6 block text-sm font-bold text-slate-700" htmlFor="fb-name">Name <span className="font-normal text-slate-400">(optional)</span></label>
          <input id="fb-name" value={name} onChange={(e) => setName(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm" placeholder="Your name" />

          <label className="mt-5 block text-sm font-bold text-slate-700" htmlFor="fb-email">Email <span className="font-normal text-slate-400">(optional, if you'd like a reply)</span></label>
          <input id="fb-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm" placeholder="you@example.com" />

          <label className="mt-5 block text-sm font-bold text-slate-700" htmlFor="fb-msg">Your feedback</label>
          <textarea id="fb-msg" value={message} onChange={(e) => setMessage(e.target.value)} rows={4} maxLength={1000}
            className="mt-2 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm" placeholder="Tell us what you think..." />
          <p className="mt-1 text-right text-xs text-slate-400">{message.length}/1000</p>

          {error && <p className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
          {sent && !error && <p className="mt-2 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700 animate-fade-up" role="status"><CheckCircle2 size={17}/> {sent}</p>}

          <button type="submit" disabled={saving} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3.5 font-bold text-white disabled:opacity-60">
            {saving ? <><Loader2 size={18} className="animate-spin" /> Saving...</> : <><Send size={18} /> {savedOnce ? 'Submit another feedback' : 'Submit feedback'}</>}
          </button>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm text-slate-500">
            <span>Prefer to message us directly?</span>
            <button type="button" onClick={() => share('whatsapp')} className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 font-bold text-emerald-700 hover:bg-emerald-50"><MessageCircle size={15} /> WhatsApp</button>
            <button type="button" onClick={() => share('email')} className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 font-bold text-blue-700 hover:bg-blue-50"><Mail size={15} /> Email</button>
          </div>
        </form>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------------- */
/* CONTACT US                                                                             */
/* ------------------------------------------------------------------------------------- */
export function ContactSection() {
  const [copied, setCopied] = useState('');
  const copy = async (value, key) => {
    try { await navigator.clipboard.writeText(value); setCopied(key); setTimeout(() => setCopied(''), 1800); } catch { /* clipboard blocked */ }
  };

  const cards = [
    {
      key: 'whatsapp', icon: MessageCircle, title: 'WhatsApp', value: CONTACT.phoneDisplay, note: 'Chat with us instantly',
      href: whatsappLink('Hi Talquev, I would like to know more.'), action: 'Chat on WhatsApp', accent: 'from-emerald-400 to-emerald-600',
    },
    {
      key: 'phone', icon: Phone, title: 'Call us', value: CONTACT.phoneDisplay, note: 'Mon – Fri, 9:00 AM – 6:00 PM',
      href: `tel:+${CONTACT.whatsappNumber}`, action: 'Call now', accent: 'from-blue-400 to-blue-700',
    },
    {
      key: 'email', icon: Mail, title: 'Email', value: CONTACT.email, note: 'We reply within 24 hours',
      href: mailLink('Enquiry from Talquev website'), action: 'Send an email', accent: 'from-indigo-400 to-blue-800',
    },
  ];

  return (
    <section id="contact" className="relative scroll-mt-[90px] overflow-hidden bg-slate-950 py-12 text-white sm:py-20">
      <div className="pointer-events-none absolute inset-0 bg-[url('/landing-network-bg.png')] bg-cover bg-center opacity-[0.08] invert" />
      <div className="pointer-events-none absolute -left-24 top-0 h-80 w-80 rounded-full bg-blue-500/25 blur-3xl animate-float-blob" />
      <div className="pointer-events-none absolute -right-24 bottom-0 h-80 w-80 rounded-full bg-indigo-500/20 blur-3xl animate-float-blob [animation-delay:-8s]" />
      <div className="relative mx-auto max-w-7xl px-5 sm:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-widest text-blue-200 ring-1 ring-white/15">
            <Phone size={14} /> Contact us
          </p>
          <h2 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-5xl">We&apos;re here to help</h2>
          <p className="mt-4 text-lg text-blue-100/80">Questions about hiring, your profile, or partnering with us? Reach out any way you like.</p>
        </div>

        <div className="mt-8 grid gap-3 sm:mt-12 md:grid-cols-3 md:gap-4">
          {cards.map(({ key, icon: Icon, title, value, note, href, action, accent }) => (
            <div key={key} className="group flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-3.5 backdrop-blur transition duration-300 hover:border-blue-300/40 hover:bg-white/[0.1] sm:gap-4 sm:p-4">
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${accent} shadow-lg transition group-hover:scale-110`}>
                <Icon size={20} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-widest text-blue-200">{title}</p>
                <button type="button" onClick={() => copy(value, key)} title="Click to copy"
                  className="block max-w-full truncate text-left text-sm font-extrabold hover:text-blue-200 sm:text-base">
                  {value}
                </button>
                <p className="truncate text-xs text-blue-100/70">{copied === key ? '✓ Copied' : note}</p>
              </div>
              <a href={href} target={key === 'whatsapp' ? '_blank' : undefined} rel="noopener noreferrer" aria-label={action} title={action}
                className="shrink-0 rounded-full bg-white px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-blue-100">
                {key === 'whatsapp' ? 'Chat' : key === 'phone' ? 'Call' : 'Email'}
              </a>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* Floating WhatsApp quick-chat button */
export function WhatsAppFab() {
  return (
    <a
      href={whatsappLink('Hi Talquev!')}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with us on WhatsApp"
      className="group fixed bottom-[82px] right-[21px] z-40 flex h-[46px] w-[46px] items-center justify-center rounded-full bg-emerald-500 text-white shadow-[0_12px_26px_-8px_rgb(16_185_129/0.7)] hover:scale-110"
    >
      <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400 opacity-30" />
      <MessageCircle size={22} className="relative" />
      <span className="pointer-events-none absolute right-14 whitespace-nowrap rounded-full bg-slate-950 px-3 py-1.5 text-xs font-bold opacity-0 transition group-hover:opacity-100">Chat with us</span>
    </a>
  );
}
