/**
 * Central API Client Module
 * 
 * Provides unified helper functions for making HTTP REST calls to the FastAPI backend.
 * Handles automatic headers, JSON parsing, error extraction, and FormData uploads.
 */

// STEP 1: Determine the Backend API Base URL
// In development, Vite's proxy forwards relative paths ('/api/...'), so API_URL defaults to '' (empty string).
// In production, VITE_API_URL can specify a deployed backend domain (e.g. 'https://api.talentverify.com').
const API_URL = import.meta.env.VITE_API_URL || '';

/**
 * Primary HTTP Request Helper
 * 
 * @param {string} path - The API endpoint path (e.g. '/api/health' or '/api/auth')
 * @param {object} options - Fetch options including HTTP method, headers, and body
 * @returns {Promise<object>} - Parsed JSON response from the server
 */
// Current session token. Set by App via setAuthToken(); sent as an Authorization header
// so it never appears in URLs (URLs leak into browser history, proxy and server logs).
let authToken = '';
export function setAuthToken(token) { authToken = token || ''; }

// Moves any legacy `token=` query parameter out of the URL and returns { path, token }.
function extractToken(path) {
  const [base, query = ''] = String(path).split('?');
  if (!query) return { path, token: '' };
  const params = new URLSearchParams(query);
  const token = params.get('token') || '';
  params.delete('token');
  const rest = params.toString();
  return { path: rest ? `${base}?${rest}` : base, token };
}

const STATUS_MESSAGES = {
  400: 'This request could not be processed. Please check your input and try again.',
  401: 'Your session has ended. Please sign in again.',
  403: "You don't have permission to do this.",
  404: "We couldn't find what you were looking for.",
  408: 'The request took too long. Please try again.',
  409: 'This conflicts with existing data. Please refresh and try again.',
  413: 'The file is too large.',
  415: "This file type isn't supported.",
  422: 'Some details are missing or invalid. Please check and try again.',
  429: 'Too many attempts. Please wait a moment and try again.',
  500: 'Something went wrong on our side. Please try again in a moment.',
  502: 'A service we depend on did not respond. Please try again in a moment.',
  503: 'The service is temporarily unavailable. Please try again in a moment.',
  504: 'The request timed out. Please try again in a moment.',
};

// Words that only appear in technical/internal errors (stack traces, provider or database errors)
const TECHNICAL = /traceback|exception|errno|\w+error\b|nonetype|undefined|null|object has no attribute|pymongo|mongodb|gemini|openai|api[ _-]?key|quota|location is not supported|ssl|certificate|timed out|http \d{3}|status code|json|unexpected token|failed to fetch|networkerror|<\/?[a-z]+|\.py\b|\{["']/i;

/** The message a user should see for an HTTP status and the server's detail text. */
export function userMessage(status, detail = '') {
  const text = String(detail || '').trim();
  const fallback = STATUS_MESSAGES[status] || (status >= 500 ? STATUS_MESSAGES[500] : STATUS_MESSAGES[400]);
  if (!text || text.length > 400 || TECHNICAL.test(text)) return fallback;
  return text;
}

/**
 * Safe text for any caught error. API errors are already friendly; other errors (JavaScript
 * crashes, browser errors) are checked so internal text like "Cannot read properties of
 * undefined" is never shown.
 */
export function friendlyError(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback;
  const text = String(error.message || error || '').trim();
  if (error.status) return text || fallback;
  if (!text || text.length > 300 || TECHNICAL.test(text) || /cannot read|is not a function|is not defined|unexpected/i.test(text)) return fallback;
  return text;
}

function makeError(status, detail, errorId) {
  const error = new Error(userMessage(status, detail));
  error.status = status;
  if (errorId) error.errorId = errorId;
  return error;
}

export async function apiRequest(path, options = {}) {
  let response;

  // STEP 2: Configure Request Headers and Execute Network Fetch
  try {
    const headers = new Headers(options.headers || {});
    const extracted = extractToken(path);
    path = extracted.path;
    const bearer = extracted.token || authToken;
    if (bearer && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${bearer}`);
    headers.set("X-Requested-With", "TalentVerifyAI");   // the API firewall only accepts requests from this app

    // WHY THIS STEP: If sending a JSON payload string, we must tell the server
    // that the Content-Type is 'application/json'. We skip this if sending FormData (file uploads),
    // because the browser automatically generates the correct multipart boundary header.
    if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    // Execute fetch. The free backend sleeps when idle and can take ~50 s to wake, so network
    // failures (and 502/503/504 from the proxy on read requests) are retried a few times.
    const method = (options.method || 'GET').toUpperCase();
    const retryable = method === 'GET' || method === 'HEAD';
    const delays = [2000, 5000, 10000, 15000];
    for (let attempt = 0; ; attempt += 1) {
      try {
        response = await fetch(`${API_URL}${path}`, { ...options, headers });
        if (!(retryable && [502, 503, 504].includes(response.status) && attempt < delays.length)) break;
      } catch (error) {
        if (!retryable || attempt >= delays.length) throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  } catch {
    // WHY THIS STEP: If backend server is down or unreachable, throw a clear actionable message
    const where = API_URL || (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' ? 'http://127.0.0.1:8000' : '');
    throw new Error(where
      ? `Unable to connect to the backend at ${where}. Make sure it is running.`
      : 'The server is starting up or unreachable. Please wait a minute and try again.');
  }

  // STEP 3: Read and Parse the Response Body
  // We read as plain text first so if the server returns non-JSON or HTML, we don't crash unexpectedly
  let text = '';
  try { text = await response.text(); } catch { text = ''; }
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    // Non-JSON (e.g. an HTML error page from a proxy): never show the raw text to users
    if (!response.ok) throw makeError(response.status, '');
    throw makeError(500, '');
  }

  // STEP 4: Handle Non-OK HTTP Status Codes (4xx, 5xx)
  // The backend already sends friendly messages; userMessage() is a second safety net so raw
  // technical text can never reach the screen.
  if (!response.ok) {
    const detail = Array.isArray(data.detail) ? data.detail.map((item) => item.msg).join(', ') : data.detail;
    const error = makeError(response.status, detail || data.message || '', data.error_id);
    error.data = data;
    throw error;
  }

  // Return the parsed JSON data object
  return data;
}

/**
 * Helper to make a JSON request (POST, PUT, PATCH)
 * Automatically converts the Javascript data object into a JSON string.
 */
export function apiJson(path, method, data) {
  return apiRequest(path, { method, body: JSON.stringify(data) });
}

/**
 * Helper to upload FormData (e.g., CV files, profile photos)
 * Uses HTTP POST without manual Content-Type header so browser manages multipart boundaries.
 */
export function apiForm(path, formData) {
  return apiRequest(path, { method: 'POST', body: formData });
}

