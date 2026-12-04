# Security

How TalentVerifyAI protects the application and its data. Code references are under `backend/`.

## 1. Request firewall (`security_layer.py`)
Every request passes through `SecurityMiddleware` before it reaches any route.

| Check | What it blocks | Response |
|---|---|---|
| Blocked IP | IPs blocked automatically or by an admin | 403 |
| Method / size | Methods other than GET/POST/PUT/PATCH/DELETE/OPTIONS/HEAD; bodies over 12 MB (JSON over 2 MB) | 403 / 413 |
| Path | Path traversal (`..`, `%2e%2e`, `%00`, backslash); scanner paths (`/.env`, `/.git`, `wp-admin`, `*.php`, `/etc/passwd` …) | 403 |
| User agent | Attack tools (sqlmap, nikto, nmap, masscan, nuclei, hydra, burp …) | 403 |
| URL | SQL injection (`' OR '1'='1`, `UNION SELECT`), script injection (`<script`, `javascript:`), NoSQL operators (`$ne`, `$where`) | 403 |
| JSON body | MongoDB operator keys anywhere (`{"email": {"$ne": null}}`) | 403 |
| App header | API calls without `X-Requested-With: TalentVerifyAI`, which only the TalentVerifyAI frontend sends. Exempt: `/api/health`, the LinkedIn OAuth callback, `/uploads/` | 403 |
| Origin (CSRF) | POST/PUT/PATCH/DELETE from an Origin that is not ours | 403 |

## 2. Rate limits and brute-force protection
- **Per IP, per route group** (in memory):

  | Route group | Limit |
  |---|---|
  | Sign-in | 30 per 5 min |
  | Google sign-in | 20 per 5 min |
  | AI / CV | 12 per 10 min |
  | Chat | 20 per min |
  | Evaluate / apply | 30 per 10 min |
  | Uploads | 20 per 10 min |
  | Feedback | 5 per 10 min |
  | Account delete | 5 per 10 min |
  | Admin | 120 per min |
  | Public reads | 120 per min |
  | Writes | 90 per min |
  | Deletes | 40 per min |
  | Reads | 300 per min |
  | All requests | 600 per min |

- **Database-backed limits** on login, OTP and Google sign-in work across server instances.
- **Account lockout.** 5 wrong passwords lock the account for 15 minutes; even the correct
  password is refused during that time. An admin can unlock it.
- **Automatic IP block.** 8 violations in 10 minutes block the IP for 30 minutes
  (`WAF_BLOCK_MINUTES`). Violations are firewall blocks, rate-limit hits and rejected sign-ins.
  Blocks are stored in `blocked_ips` and survive restarts.
- A signed-out user whose session expired is never blocked by their own polling (only sign-in
  failures count).

## 3. Authentication and sessions
- **Passwords:** salted PBKDF2-HMAC-SHA256 with 600,000 iterations (OWASP 2023). Older hashes
  (210,000 iterations) still work and are upgraded automatically at the next sign-in. Password
  hashes are never returned by the API.
- **Session tokens:**
  - 256-bit random tokens, stored only as SHA-256 hashes, so a database leak cannot be used to sign
    in. Older sessions are converted on first use.
  - Absolute expiry `SESSION_TTL_DAYS` (7) and idle expiry `SESSION_IDLE_HOURS` (12).
  - Each session records its IP and user agent.
  - Logout deletes the session. Password reset, account disable and role changes delete all of
    the user's sessions.
- Disabled accounts cannot sign in or use existing sessions.

## 4. Role-based access control
- Roles: **candidate**, **recruiter** and **administrator**.
  - Candidates see only their own data.
  - Recruiters see only candidates who applied to their jobs.
  - Admins are users with `isAdmin`, or whose email is listed in `ADMIN_EMAILS`.
- Admin API (`admin_routes.py`, all routes require admin):

  | Endpoint | Purpose |
  |---|---|
  | `GET /api/admin/overview` | Users by role, active sessions, requests and attacks in 24 h, locked accounts, blocked IPs |
  | `GET /api/admin/access-logs` | Who did what, when, from where, with what result |
  | `GET /api/admin/security-events` | Firewall blocks, rate limits, lockouts, admin actions |
  | `GET /api/admin/users`, `POST …/disable`, `…/enable`, `…/unlock`, `…/revoke-sessions`, `…/admin` | Manage users and roles |
  | `GET`, `POST`, `DELETE /api/admin/blocked-ips` | Block or unblock IPs |

  Admins cannot change their own account through these routes. Every admin action is logged.
- Frontend: an **Admin** button appears for admins and opens the Security console
  (`AdminPanel.jsx`), with Overview, Users & roles, Access log, Security events and Blocked IPs.

## 5. Logging
- `access_logs`: every authenticated API request, with user, role, method, path, status, IP and
  duration. Kept 90 days.
- `security_events`: every blocked request, lockout and admin action. Kept 90 days.
- Errors never reveal internals to users (`error_handling.py`). The full detail is in the server log.

## 6. Encryption of sensitive data (`crypto_fields.py`)
- **AES-256-GCM**, authenticated encryption. Each value gets a fresh 96-bit nonce, and tampering
  is detected.
- Encrypted at rest:
  - phone numbers, in `users` and in the candidate/recruiter profiles;
  - uploaded CV files (`cv_documents.content`).
- Values are decrypted only when sent to authorised users. Older plain-text values remain
  readable.
- Key: `DATA_ENCRYPTION_KEY`, 32 random bytes in base64. **Use the same key locally and on Render,
  keep it secret, and never lose it**, or encrypted data can no longer be read.
- In transit: HTTPS everywhere (Vercel, Render), HSTS in production, and TLS to MongoDB Atlas.
  Atlas also encrypts its disks.

## 7. Production settings (Render)
`ENVIRONMENT=production`, `DATA_ENCRYPTION_KEY`, `ADMIN_EMAILS`, plus the existing `MONGODB_URI`,
`GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `SMTP_*` and `CLOUDINARY_URL`.

## 8. Network-level WAF (recommended): Cloudflare
The application firewall above runs inside the API. For protection before traffic reaches the
server (DDoS, bot management, managed OWASP rules):
1. Buy or connect a custom domain.
2. Add it to Cloudflare (free plan) and point the DNS records to Vercel (proxied, orange cloud).
3. Turn on Bot Fight Mode, the managed WAF rules, and a rate-limiting rule for `/api/auth*`.

A `*.vercel.app` address cannot be put behind Cloudflare.

**Known limit.** The client IP comes from `X-Forwarded-For`, which the hosting proxies (Vercel,
Render) set. With Cloudflare in front, use its `CF-Connecting-IP` header instead.

## 9. Tests
- `backend/tests/test_security_layer.py`: 15 tests covering firewall rules, rate limits, IP
  blocking, AES-256-GCM (including tamper detection) and password hashing.
- An end-to-end run against a live server, with temporary users that were deleted afterwards,
  passed 24/24 checks:
  - firewall blocks;
  - hashed sessions;
  - password upgrade;
  - encrypted phone;
  - RBAC;
  - access log;
  - account lockout and unlock;
  - automatic IP block and unblock;
  - logout.
