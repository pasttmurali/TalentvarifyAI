// STEP 1: Import React hooks and icons from Lucide
// - useMemo: Performance hook that memoizes the filtered jobs array so it only re-computes when query or jobs change
// - useState: Local component state hook for the search query input
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Briefcase, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Home, LogIn, Mail, MapPin, Menu, MessageCircle, Phone, Search, ShieldCheck, Sparkles, Star, UserPlus, Users, X } from 'lucide-react';
import BrandLogo from './BrandLogo';
import JobImage from './JobImage';
import { AboutSection, ContactSection, FeedbackSection, WhatsAppFab, CONTACT } from './AboutContactSections';
import MoreList from './MoreList';

/**
 * Public Landing Page Component
 * 
 * Displayed to unauthenticated visitors. Allows anyone to explore available job postings
 * and search roles by title, skill, or location before deciding to create an account.
 * 
 * @param {Array} jobs - List of public job postings from /api/public/jobs
 * @param {boolean} loading - True while jobs are being fetched from the server
 * @param {Function} onSignIn - Handler to open the Login modal
 * @param {Function} onCreateAccount - Handler to open the Registration modal
 * @param {Function} onApply - Handler triggered when visitor clicks "Sign in to apply"
 */
export default function LandingPage({ jobs: allJobs = [], loading = false, onSignIn, onCreateAccount, onApply, sharedJobId = '', companyId = '', onClearShare }) {
  // A company's careers link (/careers/<id>) shows only that company's jobs
  const jobs = useMemo(() => (companyId ? allJobs.filter((job) => job.recruiterId === companyId) : allJobs), [allJobs, companyId]);
  const companyName = companyId ? jobs[0]?.company || '' : '';
  // STEP 2: State for user search input
  const [query, setQuery] = useState('');
  const [detailsJob, setDetailsJob] = useState(null);   // job shown in the details popup
  // A shared job link (/jobs/<id>) opens that job's details as soon as the jobs load
  const [missingJob, setMissingJob] = useState(false);
  useEffect(() => {
    if (!sharedJobId || loading) return;
    const job = allJobs.find((item) => item.id === sharedJobId);
    if (job) { setDetailsJob(job); setMissingJob(false); } else setMissingJob(true);
    setTimeout(() => document.getElementById('jobs')?.scrollIntoView({ behavior: 'smooth' }), 150);
  }, [sharedJobId, loading, allJobs]);
  useEffect(() => {
    if (companyId && !loading) setTimeout(() => document.getElementById('jobs')?.scrollIntoView({ behavior: 'smooth' }), 150);
  }, [companyId, loading]);
  const [applyJob, setApplyJob] = useState(null);       // job waiting for sign-in
  const startApply = (job) => { setDetailsJob(null); setApplyJob(job); onApply(job); };
  // Show jobs in pages of 12; "Show more" reveals the next 12
  const PAGE_SIZE = 12;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  useEffect(() => { setVisibleCount(PAGE_SIZE); }, [query]);

  // STEP 3: Memoized Job Search Filter
  // WHY THIS STEP: Filters the jobs list across title, company, location, type, and skills.
  // Using useMemo prevents expensive array filtering on every unrelated re-render.
  const filteredJobs = useMemo(() => {
    const value = query.trim().toLowerCase();
    return jobs.filter((job) => !value || [job.title, job.company, job.location, job.type, job.skills]
      .some((field) => String(field || '').toLowerCase().includes(value)));
  }, [jobs, query]);

  // Navigation bar UI state (visual only)
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('top');
  const navLinks = [
    { id: 'top', label: 'Home', Icon: Home },
    { id: 'jobs', label: 'Find jobs', Icon: Briefcase },
    { id: 'about', label: 'About us', Icon: Users },
    { id: 'feedback', label: 'Feedback', Icon: Star },
    { id: 'contact', label: 'Contact', Icon: Phone },
  ];

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 12);
      // Last section whose top has passed 40% of the viewport is the active one
      const ids = ['top', 'jobs', 'about', 'feedback', 'contact'];
      let current = 'top';
      ids.forEach((id) => {
        const element = document.getElementById(id);
        if (element && element.getBoundingClientRect().top < window.innerHeight * 0.4) current = id;
      });
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = 'contact';
      setActiveSection(current);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Scrollable link bar: mouse wheel, drag and arrow buttons move it sideways on medium screens
  const navScroller = useRef(null);
  const drag = useRef(null);
  const [canScroll, setCanScroll] = useState({ left: false, right: false });
  const updateArrows = () => {
    const el = navScroller.current;
    if (!el) return;
    setCanScroll({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  };
  const scrollNav = (direction) => navScroller.current?.scrollBy({ left: direction * 160, behavior: 'smooth' });
  useEffect(() => {
    const el = navScroller.current;
    if (!el) return undefined;
    const onWheel = (event) => {
      if (el.scrollWidth <= el.clientWidth) return;               // nothing hidden: let the page scroll
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      event.preventDefault();
      el.scrollLeft += delta;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('scroll', updateArrows, { passive: true });
    window.addEventListener('resize', updateArrows);
    updateArrows();
    return () => { el.removeEventListener('wheel', onWheel); el.removeEventListener('scroll', updateArrows); window.removeEventListener('resize', updateArrows); };
  }, []);
  // Keep the highlighted section's link visible
  useEffect(() => {
    navScroller.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [activeSection]);
  const onNavPointerDown = (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    drag.current = { x: event.clientX, left: navScroller.current.scrollLeft, moved: false };
  };
  const onNavPointerMove = (event) => {
    if (!drag.current) return;
    const dx = event.clientX - drag.current.x;
    if (Math.abs(dx) > 5) drag.current.moved = true;
    if (drag.current.moved) navScroller.current.scrollLeft = drag.current.left - dx;
  };
  const endNavDrag = () => { window.setTimeout(() => { drag.current = null; }, 0); };
  // A drag should not also click the link under the mouse
  const onNavClickCapture = (event) => { if (drag.current?.moved) { event.preventDefault(); event.stopPropagation(); } };

  const skillChips = (job) => (Array.isArray(job.skills) ? job.skills : String(job.skills || '').split(','))
    .map((item) => String(item).trim()).filter(Boolean).slice(0, 3);

  return (
    <main className="min-h-screen text-slate-900">
      {/* SECTION 1: Floating Navigation Bar */}
      <header className="sticky top-0 z-30 min-h-[73px] px-3 pt-3 sm:px-6">
        <div className={`mx-auto flex max-w-7xl items-center justify-between gap-2 rounded-full border px-2 py-2 transition-all duration-300 sm:gap-3 sm:px-4 ${
          scrolled
            ? 'border-blue-100 bg-white/85 shadow-[0_12px_40px_-18px_rgb(20_92_130/0.45)] backdrop-blur-xl'
            : 'border-white/70 bg-white/50 backdrop-blur-md'
        }`}>
          <a href="#top" className="shrink-0 rounded-full" aria-label="Talquev home">
            <div className="origin-left scale-90"><BrandLogo textFromSm /></div>
          </a>

          {/* One row on every device: logo, then the swipeable link bar in the middle, then actions */}
          <div className="relative flex min-w-0 flex-1 justify-center">
          {canScroll.left && <button type="button" onClick={() => scrollNav(-1)} aria-label="Scroll menu left" className="absolute left-0 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white text-blue-700 shadow-soft ring-1 ring-blue-100 hover:bg-blue-50"><ChevronLeft size={16} /></button>}
          {canScroll.right && <button type="button" onClick={() => scrollNav(1)} aria-label="Scroll menu right" className="absolute right-0 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white text-blue-700 shadow-soft ring-1 ring-blue-100 hover:bg-blue-50"><ChevronRight size={16} /></button>}
          <nav
            ref={navScroller}
            onPointerDown={onNavPointerDown}
            onPointerMove={onNavPointerMove}
            onPointerUp={endNavDrag}
            onPointerLeave={endNavDrag}
            onClickCapture={onNavClickCapture}
            className={`no-scrollbar flex min-w-0 max-w-full cursor-grab select-none items-center gap-1 overflow-x-auto rounded-full bg-blue-50/80 p-1 ring-1 ring-blue-100 active:cursor-grabbing ${canScroll.left ? 'pl-9' : ''} ${canScroll.right ? 'pr-9' : ''}`}
            aria-label="Main navigation"
          >
            {navLinks.map(({ id, label, Icon }) => (
              <a
                key={id}
                href={`#${id}`}
                aria-current={activeSection === id ? 'true' : undefined}
                draggable={false}
                className={`group flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3 py-2 text-sm font-bold 2xl:px-4 ${
                  activeSection === id
                    ? 'bg-white text-blue-800 shadow-soft ring-1 ring-blue-100'
                    : 'text-slate-600 hover:bg-white/70 hover:text-blue-800'
                }`}
              >
                <Icon size={16} className={`hidden transition 2xl:block group-hover:-rotate-6 ${activeSection === id ? 'text-blue-500' : 'text-slate-400'}`} />
                {label}
                {id === 'jobs' && !loading && jobs.length > 0 && (
                  <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-white">{jobs.length}</span>
                )}
              </a>
            ))}
          </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button onClick={onSignIn} className="group hidden items-center gap-2 whitespace-nowrap rounded-full px-3 py-2.5 text-sm font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-800 sm:flex md:px-4">
              <LogIn size={16} className="text-blue-500 transition group-hover:translate-x-0.5" /> Sign in
            </button>
            <button onClick={onCreateAccount} className="hidden items-center gap-2 whitespace-nowrap rounded-full bg-blue-600 px-4 py-2.5 text-sm font-bold text-white sm:flex md:px-5">
              <UserPlus size={16} /> <span className="md:hidden">Sign up</span><span className="hidden md:inline">Create account</span>
            </button>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-800 ring-1 ring-blue-100 hover:bg-blue-100 sm:hidden"
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          </div>
        </div>

        {/* Mobile dropdown menu */}
        {menuOpen && (
          <div className="mx-auto mt-2 max-w-7xl animate-fade-up rounded-3xl border border-blue-100 bg-white/95 p-3 shadow-[0_20px_50px_-20px_rgb(20_92_130/0.5)] backdrop-blur-xl sm:hidden">
            {navLinks.map(({ id, label, Icon }) => (
              <a
                key={id}
                href={`#${id}`}
                onClick={() => setMenuOpen(false)}
                className={`flex items-center gap-3 rounded-2xl px-4 py-3 font-bold ${activeSection === id ? 'bg-blue-50 text-blue-800' : 'text-slate-700 hover:bg-blue-50'}`}
              >
                <Icon size={18} className="text-blue-500" /> {label}
              </a>
            ))}
            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-blue-100 pt-3 sm:hidden">
              <button onClick={() => { setMenuOpen(false); onSignIn(); }} className="rounded-2xl border border-blue-200 px-4 py-3 text-sm font-bold text-blue-800 hover:bg-blue-50">Sign in</button>
              <button onClick={() => { setMenuOpen(false); onCreateAccount(); }} className="rounded-2xl bg-blue-600 px-4 py-3 text-sm font-bold text-white">Create account</button>
            </div>
          </div>
        )}
      </header>

      {/* SECTION 2: Hero Header with Value Proposition */}
      <section id="top" className="relative -mt-[73px] flex min-h-[100svh] overflow-hidden bg-blue-50 bg-[url('/landing-network-bg.png')] bg-cover bg-center pt-[73px]">
        <div className="pointer-events-none absolute -left-32 top-10 h-[28rem] w-[28rem] rounded-full bg-blue-300/25 blur-3xl animate-float-blob" />
        <div className="pointer-events-none absolute right-[-8rem] top-1/3 h-[26rem] w-[26rem] rounded-full bg-indigo-200/30 blur-3xl animate-float-blob [animation-delay:-6s]" />
        <div className="pointer-events-none absolute bottom-[-10rem] left-1/3 h-[24rem] w-[24rem] rounded-full bg-blue-200/30 blur-3xl animate-float-blob [animation-delay:-12s]" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-white/70 via-white/20 to-transparent" />
        <div className="relative mx-auto grid w-full max-w-7xl flex-1 content-center gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[1.08fr_.92fr] lg:items-center lg:gap-14 lg:py-20">
          <div className="max-w-3xl animate-fade-up">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white/80 px-3 py-1.5 text-sm font-semibold text-blue-800 shadow-soft backdrop-blur lg:px-4 lg:py-2 lg:text-base">
              <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-400 opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-blue-500" /></span>
              <Sparkles size={18} className="text-indigo-500"/> AI-powered career matching
            </div>
            <h1 className="mt-6 text-4xl font-extrabold leading-[1.06] tracking-[-0.035em] text-slate-950 sm:text-6xl lg:text-7xl">
              Find work that fits <span className="bg-gradient-to-r from-blue-500 via-blue-800 to-indigo-500 bg-[length:200%_100%] bg-clip-text text-transparent animate-gradient-pan">your skills</span>, not just your CV.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-600 lg:text-xl lg:leading-9">
              Explore open roles before creating an account. When you find the right opportunity, sign in to analyze your match and apply.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <a href="#jobs" className="inline-flex items-center gap-2 rounded-full bg-blue-600 px-6 py-3.5 font-bold text-white">
                Browse {jobs.length ? `${jobs.length} ` : ''}open roles <ArrowRight size={18}/>
              </a>
              <button onClick={onCreateAccount} className="rounded-full border border-blue-200 bg-white/80 px-6 py-3.5 font-bold text-blue-800 shadow-soft backdrop-blur hover:border-blue-400 hover:bg-white">
                Get started free
              </button>
            </div>
          </div>
          <div className="w-full justify-self-end rounded-3xl border border-white bg-white/60 p-6 shadow-[0_30px_60px_-30px_rgb(20_92_130/0.45)] backdrop-blur-md animate-fade-up [animation-delay:120ms] lg:max-w-xl lg:p-8">
            <p className="text-sm font-bold uppercase tracking-widest text-blue-700 lg:text-base">A clearer way to apply</p>
            <div className="mt-6 space-y-3 lg:mt-8 lg:space-y-4">
              {['Discover verified opportunities', 'Compare your skills with each role', 'Apply with a stronger, focused profile'].map((item, index) => (
                <div key={item} className="group flex items-center gap-4 rounded-2xl border border-blue-100 bg-white/80 p-4 text-slate-900 transition duration-300 hover:translate-x-1 hover:border-blue-300 hover:bg-white hover:shadow-soft lg:p-5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-500 text-sm font-extrabold shadow-glow transition group-hover:scale-110">{index + 1}</span>
                  <span className="font-semibold lg:text-lg">{item}</span>
                  <CheckCircle2 className="ml-auto shrink-0 text-indigo-500 opacity-60 transition group-hover:opacity-100" size={22}/>
                </div>
              ))}
            </div>
            <div className="mt-6 flex items-center gap-3 border-t border-blue-100 pt-5 text-sm text-slate-600 lg:mt-8 lg:pt-7 lg:text-base">
              <ShieldCheck size={21} className="text-emerald-600"/> Your information stays protected.
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: Open Job Opportunities Grid with Live Search */}
      <section id="jobs" className="mx-auto min-h-screen max-w-7xl scroll-mt-[73px] px-5 py-16 sm:px-8 sm:py-20">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-bold uppercase tracking-widest text-blue-700">
              <Briefcase size={14}/> Open opportunities
            </p>
            <h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">{companyName ? `Careers at ${companyName}` : 'Available jobs'}</h2>
            <p className="mt-3 text-slate-500">{companyId ? 'Open roles at this company. ' : ''}Search by role, company, location, or skill.</p>
            {(companyId || sharedJobId) && onClearShare && (
              <button type="button" onClick={onClearShare} className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-blue-700 hover:underline">
                <ChevronLeft size={16}/> See all jobs on Talquev
              </button>
            )}
            {missingJob && (
              <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">This job is no longer open. Here are other open roles.</p>
            )}
          </div>
          <div className="group relative w-full lg:max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 transition group-focus-within:text-blue-600" size={20}/>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search available jobs"
              className="h-14 w-full rounded-2xl border border-slate-200 bg-white pl-12 pr-24 text-sm shadow-soft outline-none"
            />
            {!loading && <span className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-500">{filteredJobs.length} found</span>}
          </div>
        </div>

        {/* Job Cards Grid */}
        <div className="mt-9 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {/* Skeleton placeholders while jobs are loading */}
          {loading && [1,2,3].map((item) => <div key={item} className="h-72 animate-pulse rounded-3xl bg-gradient-to-br from-slate-200 to-slate-100" />)}

          {/* Render filtered jobs */}
          {!loading && filteredJobs.slice(0, visibleCount).map((job, index) => (
            <article
              key={job.id}
              style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
              className="group relative flex animate-fade-up flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-soft transition duration-300 hover:-translate-y-1.5 hover:border-blue-200 hover:shadow-[0_24px_50px_-24px_rgb(20_92_130/0.45)]"
            >
              <div className="absolute inset-x-0 top-0 h-1 origin-left scale-x-0 bg-gradient-to-r from-blue-500 via-indigo-500 to-cyan-400 transition-transform duration-500 group-hover:scale-x-100" />
              <div className="mb-5 overflow-hidden rounded-2xl">
                <JobImage src={job.imageUrl} title={job.title} className="h-44 w-full" imgClassName="transition duration-500 group-hover:scale-105" />
              </div>
              <div className="flex items-start justify-between gap-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-indigo-50 text-blue-600 ring-1 ring-blue-100 transition group-hover:from-blue-600 group-hover:to-indigo-600 group-hover:text-white">
                  <Briefcase size={23}/>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-100">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Open
                </span>
              </div>
              <h3 className="mt-5 text-xl font-extrabold transition group-hover:text-blue-700">{job.title}</h3>
              <p className="mt-1 font-semibold text-slate-500">{job.company}</p>
              <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold text-slate-600">
                <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1.5"><MapPin size={13}/>{job.location}</span>
                <span className="rounded-full bg-cyan-50 px-2.5 py-1.5 text-cyan-700">{job.type}</span>
                <span className="rounded-full bg-amber-50 px-2.5 py-1.5 text-amber-700">{Number(job.experience || 0)}+ years</span>
              </div>
              <p className="mt-4 line-clamp-2 text-sm leading-6 text-slate-500">
                {job.description || 'Explore this opportunity and see how your experience matches the role.'}
              </p>
              {skillChips(job).length > 0 && (
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {skillChips(job).map((skill) => <span key={skill} className="rounded-md bg-blue-50 px-2 py-1 text-[11px] font-bold text-blue-700">{skill}</span>)}
                </div>
              )}
              <div className="mt-auto grid grid-cols-[auto_1fr] gap-2 pt-6">
                <button
                  onClick={() => setDetailsJob(job)}
                  className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
                >
                  View details
                </button>
                <button
                  onClick={() => startApply(job)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-950 px-4 py-3 font-bold text-white group-hover:bg-blue-600"
                >
                  Apply now <ArrowRight size={17} className="transition-transform group-hover:translate-x-1"/>
                </button>
              </div>
            </article>
          ))}
        </div>

        {/* Show more / show less */}
        {!loading && filteredJobs.length > PAGE_SIZE && (
          <div className="mt-10 flex flex-col items-center gap-3">
            <p className="text-sm font-semibold text-slate-500">
              Showing <span className="text-blue-700">{Math.min(visibleCount, filteredJobs.length)}</span> of {filteredJobs.length} jobs
            </p>
            <div className="h-1.5 w-56 overflow-hidden rounded-full bg-blue-100">
              <div className="h-full rounded-full bg-gradient-to-r from-blue-400 to-blue-700" style={{ width: `${Math.min(100, (visibleCount / filteredJobs.length) * 100)}%` }} />
            </div>
            {visibleCount < filteredJobs.length ? (
              <button
                onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                className="group mt-2 inline-flex items-center gap-2 rounded-full bg-blue-600 px-7 py-3.5 font-bold text-white"
              >
                Show more jobs ({filteredJobs.length - visibleCount} more)
                <ChevronDown size={18} className="transition-transform group-hover:translate-y-0.5" />
              </button>
            ) : (
              <button
                onClick={() => { setVisibleCount(PAGE_SIZE); document.getElementById('jobs')?.scrollIntoView({ behavior: 'smooth' }); }}
                className="group mt-2 inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white px-7 py-3.5 font-bold text-blue-800 hover:border-blue-400 hover:bg-blue-50"
              >
                Show less <ChevronUp size={18} className="transition-transform group-hover:-translate-y-0.5" />
              </button>
            )}
          </div>
        )}

        {/* Empty state when search returns no matching roles */}
        {!loading && !filteredJobs.length && (
          <div className="mt-9 flex flex-col items-center rounded-3xl border border-dashed border-blue-200 bg-white/70 p-12 text-center text-slate-500">
            <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600"><Search size={26}/></span>
            No jobs match your search. Try another title, skill, or location.
          </div>
        )}
      </section>

      {/* SECTION 4: About / Feedback / Contact */}
      <AboutSection onCreateAccount={onCreateAccount} />
      <FeedbackSection />
      <ContactSection />

      {/* SECTION 5: Footer */}
      <footer className="border-t border-white/10 bg-slate-950 text-slate-400">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-10 text-sm sm:grid-cols-2 sm:px-8 lg:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <BrandLogo inverse />
            <p className="mt-4 max-w-sm leading-6">Smarter, AI-verified matching for candidates and recruiters.</p>
          </div>
          <div>
            <p className="font-bold text-white">Quick links</p>
            <ul className="mt-3 space-y-2">
              {navLinks.map(({ id, label }) => <li key={id}><a href={`#${id}`} className="hover:text-blue-300">{label}</a></li>)}
            </ul>
          </div>
          <div>
            <p className="font-bold text-white">Get in touch</p>
            <ul className="mt-3 space-y-2">
              <li><a href={`https://wa.me/${CONTACT.whatsappNumber}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 hover:text-emerald-300"><MessageCircle size={15}/> {CONTACT.phoneDisplay}</a></li>
              <li><a href={`mailto:${CONTACT.email}`} className="inline-flex items-center gap-2 [overflow-wrap:anywhere] hover:text-blue-300"><Mail size={15}/> {CONTACT.email}</a></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10 py-5 text-center text-xs">© {new Date().getFullYear()} Talquev. All rights reserved.</div>
      </footer>
      <WhatsAppFab />

      {/* Job details popup (no login needed) */}
      {detailsJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label={`${detailsJob.title} details`} onClick={() => setDetailsJob(null)}>
          <div className="relative max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <JobImage src={detailsJob.imageUrl} title={detailsJob.title} className="h-48 w-full" />
            <button onClick={() => setDetailsJob(null)} aria-label="Close" className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-slate-700 shadow hover:bg-white"><X size={20}/></button>
            <div className="p-6 sm:p-8">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-100"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Open</span>
              <h3 className="mt-3 text-2xl font-extrabold text-slate-950 sm:text-3xl">{detailsJob.title}</h3>
              <p className="mt-1 font-semibold text-slate-500">{detailsJob.company}</p>
              <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold text-slate-600">
                <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1.5"><MapPin size={13}/>{detailsJob.location}</span>
                <span className="rounded-full bg-cyan-50 px-2.5 py-1.5 text-cyan-700">{detailsJob.type}</span>
                <span className="rounded-full bg-amber-50 px-2.5 py-1.5 text-amber-700">{Number(detailsJob.experience || 0)}+ years</span>
              </div>
              <h4 className="mt-6 text-sm font-bold uppercase tracking-widest text-blue-700">About the role</h4>
              <p className="mt-2 whitespace-pre-line leading-7 text-slate-600">{detailsJob.description || 'Explore this opportunity and see how your experience matches the role.'}</p>
              {String(detailsJob.skills || '').trim() && (
                <>
                  <h4 className="mt-6 text-sm font-bold uppercase tracking-widest text-blue-700">Required skills</h4>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <MoreList items={String(detailsJob.skills || '').split(',').map((item) => item.trim()).filter(Boolean)} limit={12} render={(skill) => <span key={skill} className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-blue-700">{skill}</span>} />
                  </div>
                </>
              )}
              <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button onClick={() => setDetailsJob(null)} className="rounded-2xl border border-slate-200 px-5 py-3 font-bold text-slate-700 hover:bg-slate-50">Close</button>
                <button onClick={() => startApply(detailsJob)} className="flex items-center justify-center gap-2 rounded-2xl bg-blue-600 px-6 py-3 font-bold text-white">Apply now <ArrowRight size={17}/></button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sign-in required popup (only when a visitor clicks Apply) */}
      {applyJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Sign in to apply" onClick={() => setApplyJob(null)}>
          <div className="relative w-full max-w-md overflow-hidden rounded-3xl bg-white p-7 text-center shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-blue-400 via-blue-600 to-indigo-500" />
            <button onClick={() => setApplyJob(null)} aria-label="Close" className="absolute right-4 top-4 rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={18}/></button>
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-blue-800 text-white shadow-glow"><Briefcase size={28}/></span>
            <h3 className="mt-5 text-xl font-extrabold text-slate-950">Sign in to apply</h3>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              You&apos;re applying for <strong className="text-slate-900">{applyJob.title}</strong>{applyJob.company ? <> at <strong className="text-slate-900">{applyJob.company}</strong></> : null}. Sign in or create a free candidate account and we&apos;ll take you straight back to this job.
            </p>
            <div className="mt-6 grid gap-2.5">
              <button onClick={() => { setApplyJob(null); onSignIn(); }} className="flex items-center justify-center gap-2 rounded-2xl bg-blue-600 px-5 py-3 font-bold text-white"><LogIn size={18}/> Sign in</button>
              <button onClick={() => { setApplyJob(null); onCreateAccount(); }} className="flex items-center justify-center gap-2 rounded-2xl border border-blue-200 px-5 py-3 font-bold text-blue-800 hover:bg-blue-50"><UserPlus size={18}/> Create free account</button>
            </div>
            <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-slate-400"><ShieldCheck size={14}/> Takes less than a minute</p>
          </div>
        </div>
      )}
    </main>
  );
}
