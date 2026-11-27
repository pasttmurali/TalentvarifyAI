/**
 * Format a score for display with at most one decimal place.
 * Floating-point sums such as 35.099999999999994 become "35.1"; whole numbers stay "35".
 * Non-numeric values are returned unchanged.
 */
export function fmt(value, decimals = 1) {
  const number = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(number)) return value ?? '';
  const factor = 10 ** decimals;
  return String(Math.round(number * factor) / factor);
}

/**
 * Ref callback that scrolls a newly opened inline panel into view once, so content that
 * opens below a card is never hidden off-screen. Usage: <div ref={revealOnOpen}>…</div>
 */
export function revealOnOpen(element) {
  if (!element || element.dataset.revealed) return;
  element.dataset.revealed = '1';
  window.setTimeout(() => {
    const rect = element.getBoundingClientRect();
    if (rect.top < 80 || rect.top > window.innerHeight * 0.6) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, 60);
}
