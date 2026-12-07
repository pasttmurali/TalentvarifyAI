import React, { useEffect, useRef, useState } from 'react';
import { Bot, GripHorizontal, Loader2, MessageCircle, RotateCcw, Send, Sparkles, X } from 'lucide-react';
import { apiRequest, friendlyError } from '../services/api';

const STORAGE_KEY = 'tv_chat_history';
const POSITION_KEY = 'tv_chat_position';

function readPosition() {
  try { const value = JSON.parse(window.localStorage.getItem(POSITION_KEY) || 'null'); return value && Number.isFinite(value.x) && Number.isFinite(value.y) ? value : null; } catch { return null; }
}

const STARTERS = {
  visitor: ['How does Talquev work?', 'How do I create an account?', 'Which jobs are open now?', 'Give me CV writing tips'],
  candidate: ['Start a mock interview for my target role', 'How do I improve my match score?', 'Which jobs suit my skills?', 'Make me a learning roadmap'],
  recruiter: ['How do I set up a hiring pipeline?', 'How are applicants ranked?', 'Write a job description', 'Good interview questions?'],
};

function readHistory() {
  try { return JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || '[]'); } catch { return []; }
}
function writeHistory(messages) {
  try { window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-30))); } catch { /* storage blocked */ }
}

// Minimal, safe Markdown: **bold**, "- " bullets, "1. " numbered lists, paragraphs
function inline(text, keyPrefix) {
  return String(text).split(/(\*\*[^*]+\*\*)/g).map((part, index) => (
    part.startsWith('**') && part.endsWith('**')
      ? <strong key={`${keyPrefix}-${index}`} className="font-bold">{part.slice(2, -2)}</strong>
      : <React.Fragment key={`${keyPrefix}-${index}`}>{part}</React.Fragment>
  ));
}
function RichText({ text }) {
  const blocks = [];
  let list = null;
  String(text || '').split('\n').forEach((raw, index) => {
    const line = raw.trim();
    const bullet = line.match(/^[-*•]\s+(.*)/);
    const numbered = line.match(/^(\d+)[.)]\s+(.*)/);
    if (bullet || numbered) {
      const type = numbered ? 'ol' : 'ul';
      if (!list || list.type !== type) { list = { type, items: [] }; blocks.push(list); }
      list.items.push(numbered ? numbered[2] : bullet[1]);
    } else {
      list = null;
      if (line) blocks.push({ type: 'p', text: line, key: index });
    }
  });
  return (
    <div className="space-y-2">
      {blocks.map((block, index) => {
        if (block.type === 'p') return <p key={index}>{inline(block.text, index)}</p>;
        const Tag = block.type;
        return (
          <Tag key={index} className={`space-y-1 pl-5 ${Tag === 'ol' ? 'list-decimal' : 'list-disc'} marker:text-blue-500`}>
            {block.items.map((item, i) => <li key={i}>{inline(item, `${index}-${i}`)}</li>)}
          </Tag>
        );
      })}
    </div>
  );
}

/**
 * Talquev AI — floating AI help & career-guidance assistant.
 * @param {string} token - session token (optional; enables personalised answers)
 * @param {object} user  - current user (optional)
 */
export default function ChatAssistant({ token = '', user = null }) {
  const [open, setOpen] = useState(false);
  // Launcher can be dragged anywhere on screen (mouse or touch); its place is remembered
  const [dock, setDock] = useState(() => {
    try { return JSON.parse(localStorage.getItem('tv-chat-dock')) || { right: 18, bottom: 18 }; } catch { return { right: 18, bottom: 18 }; }
  });
  const drag = useRef(null);
  const clampDock = (right, bottom) => ({
    right: Math.max(8, Math.min(window.innerWidth - 64, right)),
    bottom: Math.max(8, Math.min(window.innerHeight - 64, bottom)),
  });
  useEffect(() => {
    const fit = () => setDock((d) => clampDock(d.right, d.bottom));
    fit(); window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  const onLauncherDown = (event) => {
    drag.current = { x: event.clientX, y: event.clientY, start: dock, moved: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onLauncherMove = (event) => {
    const d = drag.current;
    if (!d) return;
    const dx = event.clientX - d.x; const dy = event.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;     // small wobble still counts as a tap
    d.moved = true;
    setDock(clampDock(d.start.right - dx, d.start.bottom - dy));
  };
  const onLauncherUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved) { setDock((cur) => { try { localStorage.setItem('tv-chat-dock', JSON.stringify(cur)); } catch { /* ignore */ } return cur; }); return; }
    setOpen((value) => !value);
  };
  const [messages, setMessages] = useState(readHistory);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [unread, setUnread] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const panelRef = useRef(null);
  const dragRef = useRef(null);
  const [position, setPosition] = useState(readPosition); // null = default bottom-right spot
  const [dragging, setDragging] = useState(false);
  // Hide the launcher while a popup is open, so it never sits on top of the popup's buttons
  const [modalOpen, setModalOpen] = useState(false);
  useEffect(() => {
    const check = () => setModalOpen(Boolean(document.querySelector('[aria-modal="true"]')));
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  // Keep the panel fully on screen
  const clamp = (x, y) => {
    const rect = panelRef.current?.getBoundingClientRect();
    const width = rect?.width || 400;
    const height = rect?.height || 560;
    return {
      x: Math.min(Math.max(8, x), Math.max(8, window.innerWidth - width - 8)),
      y: Math.min(Math.max(8, y), Math.max(8, window.innerHeight - height - 8)),
    };
  };

  const startDrag = (event) => {
    if (event.button !== 0 || event.target.closest('button')) return;
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDragging(true);
  };
  const onDrag = (event) => {
    if (!dragRef.current) return;
    setPosition(clamp(event.clientX - dragRef.current.dx, event.clientY - dragRef.current.dy));
  };
  const endDrag = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
    setPosition((current) => {
      try { if (current) window.localStorage.setItem(POSITION_KEY, JSON.stringify(current)); } catch { /* storage blocked */ }
      return current;
    });
  };
  const resetPosition = () => {
    setPosition(null);
    try { window.localStorage.removeItem(POSITION_KEY); } catch { /* storage blocked */ }
  };

  // Move the panel back inside the window when it is resized
  useEffect(() => {
    const onResize = () => setPosition((current) => (current ? clamp(current.x, current.y) : current));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  useEffect(() => { if (open && position) setPosition((current) => (current ? clamp(current.x, current.y) : current)); }, [open]);

  const audience = user?.role === 'recruiter' ? 'recruiter' : user ? 'candidate' : 'visitor';
  const firstName = String(user?.name || '').split(' ')[0];

  useEffect(() => { writeHistory(messages); }, [messages]);
  useEffect(() => {
    if (open) {
      setUnread(false);
      window.setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [open]);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, sending, open]);
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const send = async (text) => {
    const content = String(text ?? input).trim();
    if (!content || sending) return;
    const next = [...messages, { role: 'user', content }];
    setMessages(next);
    setInput('');
    setSuggestions([]);
    setSending(true);
    try {
      const result = await apiRequest('/api/chat', {
        method: 'POST',
        body: JSON.stringify({ messages: next.slice(-12), token }),
      });
      setMessages((current) => [...current, { role: 'assistant', content: result.reply }]);
      setSuggestions(result.suggestions || []);
      if (!open) setUnread(true);
    } catch (error) {
      setMessages((current) => [...current, { role: 'assistant', content: friendlyError(error) || 'Sorry, something went wrong. Please try again.', error: true }]);
    } finally {
      setSending(false);
    }
  };

  const reset = () => { setMessages([]); setSuggestions([]); };

  const chips = messages.length ? suggestions : STARTERS[audience];

  if (modalOpen && !open) return null;   // don't cover popup buttons (e.g. "Save to profile")

  return (
    <>
      {/* Launcher */}
      <button
        type="button"
        onPointerDown={onLauncherDown}
        onPointerMove={onLauncherMove}
        onPointerUp={onLauncherUp}
        onPointerCancel={() => { drag.current = null; }}
        onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setOpen((value) => !value); } }}
        style={{ right: dock.right, bottom: dock.bottom, touchAction: 'none' }}
        title="Drag to move"
        aria-label={open ? 'Close Talquev AI' : 'Open Talquev AI assistant (drag to move)'}
        aria-expanded={open}
        className="group fixed z-50 flex cursor-grab select-none active:cursor-grabbing h-[52px] items-center gap-2 rounded-full bg-gradient-to-br from-blue-500 to-blue-800 pl-3.5 pr-3.5 text-white shadow-[0_14px_30px_-10px_rgb(10_46_68/0.8)] hover:pr-5 sm:pr-5"
      >
        {!open && <span className="absolute inset-0 -z-10 animate-ping rounded-full bg-blue-400 opacity-20" />}
        {open ? <X size={24} /> : <MessageCircle size={24} />}
        <span className="hidden text-sm font-bold sm:inline">{open ? 'Close' : 'Ask Talquev AI'}</span>
        {unread && !open && <span className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-red-500" />}
      </button>

      {/* Panel */}
      {open && (
        <section
          ref={panelRef}
          style={position ? { left: position.x, top: position.y, right: 'auto', bottom: 'auto' } : undefined}
          aria-label="Talquev AI chat"
          className="fixed bottom-[82px] right-3 z-50 flex h-[min(620px,calc(100dvh-100px))] w-[calc(100vw-24px)] max-w-[400px] flex-col overflow-hidden rounded-3xl border border-blue-100 bg-white shadow-[0_30px_70px_-25px_rgb(10_46_68/0.6)] animate-fade-up sm:right-[18px]"
        >
          {/* Header */}
          <header
            onPointerDown={startDrag}
            onPointerMove={onDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onDoubleClick={(event) => { if (!event.target.closest('button')) resetPosition(); }}
            title="Drag to move · double-click to reset position"
            className={`relative touch-none select-none overflow-hidden bg-gradient-to-br from-blue-800 via-blue-700 to-indigo-600 px-5 py-4 text-white ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
          >
            <GripHorizontal size={18} className="absolute left-1/2 top-1 -translate-x-1/2 text-white/40" aria-hidden="true" />
            <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-white/10 blur-2xl" />
            <div className="relative flex items-center gap-3">
              <span className="relative flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
                <Bot size={24} />
                <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-blue-800 bg-emerald-400" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-extrabold leading-tight">Talquev AI</p>
                <p className="truncate text-xs text-blue-100">Website help & career guidance · AI</p>
              </div>
              {messages.length > 0 && (
                <button type="button" onClick={reset} title="New chat" aria-label="Start a new chat" className="rounded-full p-2 text-blue-100 hover:bg-white/15 hover:text-white">
                  <RotateCcw size={18} />
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} aria-label="Close chat" className="rounded-full p-2 text-blue-100 hover:bg-white/15 hover:text-white">
                <X size={20} />
              </button>
            </div>
          </header>

          {/* Messages */}
          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto bg-gradient-to-b from-blue-50/60 to-white px-4 py-4 text-sm leading-6">
            {!messages.length && (
              <div className="rounded-2xl border border-blue-100 bg-white p-4 text-slate-700 shadow-soft">
                <p className="flex items-center gap-2 font-extrabold text-slate-900"><Sparkles size={16} className="text-blue-500" /> Hi{firstName ? ` ${firstName}` : ''}! 👋</p>
                <p className="mt-1.5">I&apos;m Talquev AI. I can help you use Talquev step by step and guide your career — CV tips, skill roadmaps, interviews and job suggestions. Ask in English, Tamil or Sinhala.</p>
              </div>
            )}

            {messages.map((message, index) => (
              <div key={index} className={`flex animate-fade-up ${message.role === 'user' ? 'justify-end' : 'justify-start gap-2'}`}>
                {message.role !== 'user' && (
                  <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-blue-800 text-white"><Bot size={15} /></span>
                )}
                <div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 [overflow-wrap:anywhere] ${
                  message.role === 'user'
                    ? 'rounded-br-md bg-gradient-to-br from-blue-500 to-blue-700 text-white'
                    : message.error
                      ? 'rounded-bl-md border border-red-200 bg-red-50 text-red-700'
                      : 'rounded-bl-md border border-blue-100 bg-white text-slate-700 shadow-sm'
                }`}>
                  {message.role === 'user' ? message.content : <RichText text={message.content} />}
                </div>
              </div>
            ))}

            {sending && (
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-blue-800 text-white"><Bot size={15} /></span>
                <div className="flex gap-1 rounded-2xl rounded-bl-md border border-blue-100 bg-white px-4 py-3">
                  {[0, 150, 300].map((delay) => <span key={delay} className="h-2 w-2 animate-bounce rounded-full bg-blue-400" style={{ animationDelay: `${delay}ms` }} />)}
                </div>
              </div>
            )}
          </div>

          {/* Suggestion chips */}
          {!sending && chips?.length > 0 && (
            <div className="flex gap-2 overflow-x-auto border-t border-blue-50 bg-white px-4 py-2.5">
              {chips.map((chip) => (
                <button key={chip} type="button" onClick={() => send(chip)}
                  className="shrink-0 rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:border-blue-400 hover:bg-blue-100">
                  {chip}
                </button>
              ))}
            </div>
          )}

          {/* Input */}
          <form onSubmit={(event) => { event.preventDefault(); send(); }} className="flex items-end gap-2 border-t border-blue-100 bg-white p-3">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value.slice(0, 1500))}
              onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send(); } }}
              rows={1}
              placeholder="Ask anything about jobs or this site..."
              className="max-h-28 min-h-[44px] flex-1 resize-none rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm"
            />
            <button type="submit" disabled={!input.trim() || sending} aria-label="Send message"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white disabled:opacity-50">
              {sending ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
            </button>
          </form>
          <p className="bg-white px-3 pb-2.5 text-center text-[11px] font-bold text-slate-600">AI answers may be imperfect. <span className="text-red-600">Never share passwords or OTP codes.</span></p>
        </section>
      )}
    </>
  );
}
