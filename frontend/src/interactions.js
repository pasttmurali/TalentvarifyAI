// =========================================================================================
// FILE: interactions.js
// PURPOSE: App-wide, purely visual interaction effects (no app logic, no state changes).
//   1. Click ripple on buttons and links
//   2. Cursor-following light on cards (sets --mx / --my used by index.css)
//   3. Scroll progress bar
//   4. Back-to-top button
//   5. Scroll-reveal for cards and articles as they enter the viewport
// =========================================================================================

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function initInteractions() {
  if (typeof window === 'undefined' || window.__tvInteractions) return;
  window.__tvInteractions = true;

  // 1. CLICK RIPPLE --------------------------------------------------------------------
  document.addEventListener('pointerdown', (event) => {
    if (reduceMotion() || event.button !== 0) return;
    const target = event.target.closest?.('button, a, [role="button"]');
    if (!target || target.disabled) return;
    const ripple = document.createElement('span');
    ripple.className = 'tv-ripple';
    ripple.style.left = `${event.clientX}px`;
    ripple.style.top = `${event.clientY}px`;
    document.body.appendChild(ripple);
    ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
    window.setTimeout(() => ripple.remove(), 900);
  }, { passive: true });

  // 2. CARD SPOTLIGHT ------------------------------------------------------------------
  const cardSelector = 'main .border.bg-white:is(.rounded-xl, .rounded-2xl, .rounded-3xl)';
  document.addEventListener('pointermove', (event) => {
    const card = event.target.closest?.(cardSelector);
    if (!card) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    card.style.setProperty('--my', `${event.clientY - rect.top}px`);
  }, { passive: true });

  // 3 + 4. SCROLL PROGRESS + BACK TO TOP ----------------------------------------------
  const progress = document.createElement('div');
  progress.className = 'tv-progress';
  progress.setAttribute('aria-hidden', 'true');

  const topButton = document.createElement('button');
  topButton.type = 'button';
  topButton.className = 'tv-top';
  topButton.setAttribute('aria-label', 'Back to top');
  topButton.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>';
  topButton.addEventListener('click', () => window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' }));

  document.body.append(progress, topButton);

  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(() => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? Math.min(1, window.scrollY / max) : 0;
      progress.style.setProperty('--tv-progress', ratio.toFixed(4));
      topButton.dataset.show = String(window.scrollY > 500);
      ticking = false;
    });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  onScroll();

  // 5. SCROLL REVEAL -------------------------------------------------------------------
  if (!('IntersectionObserver' in window) || reduceMotion()) return;
  const revealSelector = 'main article, main section > .grid > div.border, main section.border';
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('tv-in');
      observer.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -40px 0px', threshold: 0.05 });

  const register = (root) => {
    root.querySelectorAll?.(revealSelector).forEach((element) => {
      if (element.dataset.tvReveal) return;
      element.dataset.tvReveal = '1';
      // Only hide elements that start below the fold, so nothing visible ever flickers.
      if (element.getBoundingClientRect().top < window.innerHeight) return;
      element.classList.add('tv-reveal');
      observer.observe(element);
    });
  };

  register(document);
  new MutationObserver((mutations) => {
    for (const mutation of mutations) mutation.addedNodes.forEach((node) => node.nodeType === 1 && register(node.parentElement || node));
  }).observe(document.getElementById('root') || document.body, { childList: true, subtree: true });
}
