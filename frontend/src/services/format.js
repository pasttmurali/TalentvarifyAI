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

const ACRONYMS = new Set(['sql', 'nlp', 'aws', 'gcp', 'api', 'apis', 'rest', 'html', 'css', 'ui', 'ux', 'ml', 'ai', 'ci/cd', 'oop',
  'qa', 'hr', 'seo', 'php', 'nosql', 'jwt', 'sdk', 'crm', 'erp', 'etl', 'bi', 'llm', 'llms', 'cnn', 'rnn', 'iot', 'devops']);
const KNOWN = { fastapi: 'FastAPI', javascript: 'JavaScript', typescript: 'TypeScript', 'node.js': 'Node.js', nodejs: 'Node.js',
  mongodb: 'MongoDB', postgresql: 'PostgreSQL', mysql: 'MySQL', github: 'GitHub', gitlab: 'GitLab', tensorflow: 'TensorFlow',
  pytorch: 'PyTorch', 'scikit learn': 'Scikit-learn', 'scikit-learn': 'Scikit-learn', graphql: 'GraphQL', 'power bi': 'Power BI',
  'next.js': 'Next.js', 'vue.js': 'Vue.js', jquery: 'jQuery', ios: 'iOS', 'c#': 'C#', 'c++': 'C++', 'react native': 'React Native' };

/**
 * Display a skill name nicely. Prefers the spelling used in the job's required skills
 * ("FastAPI"), then known product names, acronyms (SQL, NLP) and finally Title Case.
 * Older applications stored lower-case names such as "fastapi" or "natural language processing".
 */
export function skillLabel(name, requiredSkills = []) {
  const text = String(name || '').trim();
  if (!text) return text;
  const lower = text.toLowerCase();
  const fromJob = (Array.isArray(requiredSkills) ? requiredSkills : String(requiredSkills).split(','))
    .map((s) => String(s).trim()).find((s) => s.toLowerCase() === lower || s.toLowerCase().replace(/-/g, ' ') === lower);
  if (fromJob) return fromJob;
  if (KNOWN[lower]) return KNOWN[lower];
  if (text !== lower) return text;                      // already has deliberate capitals
  return lower.split(' ').map((word) => (ACRONYMS.has(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1))).join(' ');
}
