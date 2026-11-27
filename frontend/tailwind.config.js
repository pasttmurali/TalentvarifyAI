// =========================================================================================
// FILE: tailwind.config.js
// PURPOSE: Configuration for Tailwind CSS utility framework.
// =========================================================================================

// ---------------------------------------------------------------------------------------
// "OCEAN CALM" COLOR SYSTEM
// Base palette (provided):
//   --ocean-calm-1 #E8F4F8  --ocean-calm-2 #A6D8E7  --ocean-calm-3 #3A9CC4
//   --ocean-calm-4 #145C82  --ocean-calm-5 #0A2E44
// WHY THIS STEP:
// - Components use standard Tailwind names (blue-600, indigo-600, slate-900 ...).
// - Re-mapping those scales here re-themes the entire app in one place, without
//   touching any component logic.
//   blue   -> Ocean (primary, built around the five Ocean Calm stops)
//   indigo -> Lagoon teal (secondary accent, pairs with ocean in gradients)
//   slate  -> Deep-sea neutrals (ocean-tinted greys, 950 = ocean-calm-5)
// ---------------------------------------------------------------------------------------
const ocean = {
  50: '#f3f9fc', 100: '#E8F4F8', 200: '#cde9f2', 300: '#A6D8E7', 400: '#6dbcd8',
  500: '#3A9CC4', 600: '#2a85ae', 700: '#1d6f97', 800: '#145C82', 900: '#0f4565', 950: '#0A2E44',
};
const lagoon = {
  50: '#effbfa', 100: '#d5f4f1', 200: '#ade8e3', 300: '#77d5cf', 400: '#43bab6',
  500: '#2a9e9c', 600: '#1f8080', 700: '#1d6667', 800: '#1b5253', 900: '#1a4546', 950: '#0a2829',
};
const deepSea = {
  50: '#f5f9fb', 100: '#eaf2f6', 200: '#d9e6ed', 300: '#bccfda', 400: '#8ea8b8',
  500: '#66818f', 600: '#4d6574', 700: '#3c5160', 800: '#22394a', 900: '#123047', 950: '#0A2E44',
};
const aqua = {
  50: '#ecfeff', 100: '#cffafe', 200: '#a5f3fc', 300: '#67e8f9', 400: '#22d3ee',
  500: '#06b6d4', 600: '#0891b2', 700: '#0e7490', 800: '#155e75', 900: '#164e63', 950: '#083344',
};

/** @type {import('tailwindcss').Config} */
export default {
  // ---------------------------------------------------------------------------------------
  // STEP 1: CONTENT SCANNING PATHS
  // ---------------------------------------------------------------------------------------
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],

  // ---------------------------------------------------------------------------------------
  // STEP 2: THEME EXTENSION (colors, fonts, motion)
  // ---------------------------------------------------------------------------------------
  theme: {
    extend: {
      colors: {
        blue: ocean,
        indigo: lagoon,
        slate: deepSea,
        cyan: aqua,
        ocean,
        lagoon,
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 10px 30px -10px rgb(58 156 196 / 0.6)',
        soft: '0 1px 2px rgb(10 46 68 / 0.04), 0 8px 24px -12px rgb(10 46 68 / 0.2)',
      },
      keyframes: {
        'fade-up': { from: { opacity: '0', transform: 'translateY(12px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        'float-blob': {
          '0%, 100%': { transform: 'translate(0, 0) scale(1)' },
          '33%': { transform: 'translate(30px, -40px) scale(1.08)' },
          '66%': { transform: 'translate(-25px, 20px) scale(0.94)' },
        },
        'gradient-pan': { '0%, 100%': { backgroundPosition: '0% 50%' }, '50%': { backgroundPosition: '100% 50%' } },
      },
      animation: {
        'fade-up': 'fade-up .5s cubic-bezier(.16,1,.3,1) backwards', // not 'both': see index.css
        'float-blob': 'float-blob 18s ease-in-out infinite',
        'gradient-pan': 'gradient-pan 8s ease infinite',
      },
    },
  },

  // ---------------------------------------------------------------------------------------
  // STEP 3: PLUGINS
  // ---------------------------------------------------------------------------------------
  plugins: [],
}
