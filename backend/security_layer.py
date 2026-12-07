"""Application firewall (WAF), per-route rate limits, automatic IP blocking and access logging.

Every HTTP request passes through `SecurityMiddleware` before it reaches any route:

1. Blocked IPs are rejected immediately (403). IPs are blocked automatically for
   BLOCK_MINUTES after repeated attacks or rate-limit abuse, or manually by an admin.
2. Firewall rules reject requests that are clearly not legitimate:
   - unsupported HTTP methods, oversized bodies, path traversal / null bytes;
   - vulnerability-scanner paths (/.env, /.git, wp-admin, *.php …) and scanner user agents;
   - SQL / NoSQL injection and script injection in the URL;
   - MongoDB operator keys ("$where", "$ne" …) anywhere in JSON bodies;
   - API calls without the app's `X-Requested-With: Talquev` header (scripts and bots
     that are not our browser app), and state-changing calls from foreign Origins (CSRF).
3. Rate limits per IP: a strict limit for each sensitive route group (login, OTP, AI, uploads,
   admin…) plus an overall limit. Exceeding limits repeatedly blocks the IP.
4. After the response, authenticated requests are written to `access_logs` (who, what, when,
   from where, result), and every blocked request to `security_events`.

Counters live in memory (fast, no database round trip). With several server instances each one
counts separately; the database-backed limits on login/OTP still apply across instances.
"""
import asyncio
import contextvars
import json
import os
import re
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from urllib.parse import unquote_plus

# The user making the current request, for access logging. The middleware puts a fresh dict in
# this variable; require_session fills it in. A shared dict is used because sync routes run in a
# worker thread with a copy of the context, so setting the variable there would not be visible here.
current_user = contextvars.ContextVar("current_user", default=None)


def remember_user(user):
    holder = current_user.get()
    if isinstance(holder, dict):
        holder["user"] = user

APP_HEADERS = {"talquev", "talentverifyai"}   # new name; the old one stays accepted for cached pages
MAX_BODY_BYTES = 12 * 1024 * 1024
BLOCK_MINUTES = int(os.getenv("WAF_BLOCK_MINUTES", "30") or 30)
WAF_ENABLED = os.getenv("WAF_ENABLED", "true").strip().lower() != "false"
ALLOWED_METHODS = {"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"}

# Paths that browsers reach by redirect/navigation (no custom header possible)
HEADER_EXEMPT = ("/api/health", "/api/linkedin/oauth/callback", "/uploads/")

# (name, method or None, path regex, max requests, window seconds) — first match wins.
ROUTE_LIMITS = [
    ("auth", "POST", re.compile(r"^/api/auth(/|$)"), 30, 300),
    ("auth-google", "POST", re.compile(r"^/api/auth/google"), 20, 300),
    ("admin", None, re.compile(r"^/api/admin/"), 120, 60),
    ("ai-cv", "POST", re.compile(r"^/api/(import-cv|analyze-cv|extract-skills)"), 12, 600),
    ("ai-chat", "POST", re.compile(r"^/api/chat"), 20, 60),
    ("evaluation", "POST", re.compile(r"^/api/(jobs/[^/]+/candidate-evaluation|applications)$"), 30, 600),
    ("upload", "POST", re.compile(r"^/api/(profile/photo|jobs/image)"), 20, 600),
    ("feedback", "POST", re.compile(r"^/api/public/feedback"), 5, 600),
    ("account-delete", "POST", re.compile(r"^/api/account/delete"), 5, 600),
    ("public", "GET", re.compile(r"^/api/public/"), 120, 60),
    ("write", "POST", re.compile(r"^/api/"), 90, 60),
    ("write", "PATCH", re.compile(r"^/api/"), 90, 60),
    ("write", "PUT", re.compile(r"^/api/"), 90, 60),
    ("write", "DELETE", re.compile(r"^/api/"), 40, 60),
    ("read", "GET", re.compile(r"^/api/"), 300, 60),
]
GLOBAL_LIMIT = (600, 60)          # all requests from one IP
STRIKES_TO_BLOCK = 8              # firewall/rate-limit violations within STRIKE_WINDOW
STRIKE_WINDOW = 600

_SCANNER_PATH = re.compile(
    r"(\.env|\.git|\.svn|\.ht|wp-admin|wp-login|wp-content|xmlrpc|\.php|\.asp|\.jsp|cgi-bin|phpmyadmin|"
    r"/actuator|/server-status|/etc/passwd|/proc/self|\.sql$|\.bak$|\.zip$|\.tar|/vendor/|/admin\.)",
    re.IGNORECASE)
_SCANNER_AGENT = re.compile(
    r"sqlmap|nikto|nmap|masscan|zgrab|acunetix|nessus|openvas|wpscan|dirbuster|gobuster|ffuf|wfuzz|"
    r"hydra|nuclei|jaeles|arachni|w3af|havij|commix|xsstrike|burp|metasploit", re.IGNORECASE)
_INJECTION = re.compile(
    r"(<\s*script|javascript\s*:|on(error|load)\s*=|union\s+(all\s+)?select|select\s+.+\s+from\s|"
    r"insert\s+into|drop\s+table|;\s*shutdown|'\s*or\s+'?\d+'?\s*=\s*'?\d|--\s*$|/\*.*\*/|"
    r"\$(where|ne|gt|gte|lt|lte|in|nin|regex|expr|or|and|function)\b|\{\s*\"?\$|\.\./|\.\.\\|%00|\x00)",
    re.IGNORECASE)

_hits = defaultdict(deque)        # (bucket, ip) -> timestamps
_strikes = defaultdict(deque)     # ip -> violation timestamps
_blocked = {}                     # ip -> unblock epoch seconds
_db = None
_allowed_origins = set()


def configure(db, allowed_origins):
    """Connect the layer to MongoDB (for logs and persisted blocks) and set trusted Origins."""
    global _db, _allowed_origins
    _db = db
    _allowed_origins = {o.rstrip("/").lower() for o in allowed_origins if o}
    try:
        db.security_events.create_index("created_at", expireAfterSeconds=90 * 24 * 3600)
        db.access_logs.create_index("created_at", expireAfterSeconds=90 * 24 * 3600)
        db.access_logs.create_index([("user_id", 1), ("created_at", -1)])
        db.blocked_ips.create_index("ip", unique=True)
        db.blocked_ips.create_index("until", expireAfterSeconds=0)
        now = datetime.now(timezone.utc)
        for item in db.blocked_ips.find({"until": {"$gt": now}}):
            _blocked[item["ip"]] = item["until"].replace(tzinfo=timezone.utc).timestamp() if item["until"].tzinfo is None else item["until"].timestamp()
    except Exception:
        pass


def client_ip(scope):
    headers = dict(scope.get("headers") or [])
    forwarded = headers.get(b"x-forwarded-for", b"").decode("latin-1")
    if forwarded:
        return forwarded.split(",")[0].strip()
    client = scope.get("client")
    return client[0] if client else "unknown"


def _over_limit(bucket, ip, limit, window, now):
    q = _hits[(bucket, ip)]
    while q and q[0] <= now - window:
        q.popleft()
    if len(q) >= limit:
        return True
    q.append(now)
    return False


def _write(collection, doc):
    if _db is None:
        return
    try:
        _db[collection].insert_one(doc)
    except Exception:
        pass


def log_event(kind, ip, scope, reason, user_id=None):
    _write("security_events", {
        "type": kind, "ip": ip, "method": scope.get("method"), "path": scope.get("path", "")[:300],
        "reason": reason[:300], "user_id": user_id,
        "user_agent": dict(scope.get("headers") or []).get(b"user-agent", b"").decode("latin-1")[:300],
        "created_at": datetime.now(timezone.utc),
    })


def block_ip(ip, minutes=BLOCK_MINUTES, reason="automatic", by=None):
    until = datetime.now(timezone.utc) + timedelta(minutes=minutes)
    _blocked[ip] = until.timestamp()
    if _db is not None:
        try:
            _db.blocked_ips.update_one({"ip": ip}, {"$set": {"ip": ip, "until": until, "reason": reason, "by": by,
                                                              "created_at": datetime.now(timezone.utc)}}, upsert=True)
        except Exception:
            pass


def unblock_ip(ip):
    _blocked.pop(ip, None)
    _strikes.pop(ip, None)
    if _db is not None:
        try:
            _db.blocked_ips.delete_one({"ip": ip})
        except Exception:
            pass


def _strike(ip, now):
    q = _strikes[ip]
    while q and q[0] <= now - STRIKE_WINDOW:
        q.popleft()
    q.append(now)
    if len(q) >= STRIKES_TO_BLOCK:
        block_ip(ip, reason=f"{len(q)} violations in {STRIKE_WINDOW // 60} minutes")
        return True
    return False


def _has_operator_keys(value, depth=0):
    if depth > 20:
        return True
    if isinstance(value, dict):
        return any(str(k).startswith("$") or _has_operator_keys(v, depth + 1) for k, v in value.items())
    if isinstance(value, list):
        return any(_has_operator_keys(v, depth + 1) for v in value)
    return False


def inspect_request(scope, body=None):
    """Return a reason string when the request must be rejected, else None. Pure function."""
    method = scope.get("method", "GET").upper()
    path = scope.get("path", "")
    raw_path = scope.get("raw_path", b"").decode("latin-1", "ignore") if isinstance(scope.get("raw_path"), bytes) else path
    query = scope.get("query_string", b"").decode("latin-1", "ignore")
    headers = dict(scope.get("headers") or [])
    agent = headers.get(b"user-agent", b"").decode("latin-1")

    if method not in ALLOWED_METHODS:
        return "method not allowed"
    if _SCANNER_PATH.search(path):
        return "scanner path"
    if ".." in path or "\\" in path or "\x00" in path or "%2e%2e" in raw_path.lower() or "%00" in raw_path.lower():
        return "path traversal"
    if _SCANNER_AGENT.search(agent):
        return "scanner user agent"
    decoded_query = unquote_plus(unquote_plus(query))
    # Tokens/ids may contain any URL-safe characters; only check the readable part of the query
    if _INJECTION.search(re.sub(r"(^|&)token=[^&]*", "", decoded_query)):
        return "injection pattern in URL"
    length = headers.get(b"content-length", b"0").decode("latin-1") or "0"
    if length.isdigit() and int(length) > MAX_BODY_BYTES:
        return "body too large"
    if method == "OPTIONS" or not path.startswith("/api/"):
        return None
    if not path.startswith(HEADER_EXEMPT):
        if headers.get(b"x-requested-with", b"").decode("latin-1").strip().lower() not in APP_HEADERS:
            return "missing application header"
        origin = headers.get(b"origin", b"").decode("latin-1").rstrip("/").lower()
        if method in {"POST", "PUT", "PATCH", "DELETE"} and origin and _allowed_origins and origin not in _allowed_origins:
            return "foreign origin"
    if body is not None and body[:1] in (b"{", b"["):
        try:
            if _has_operator_keys(json.loads(body)):
                return "NoSQL operator in body"
        except (ValueError, RecursionError):
            pass
    return None


def rate_limited(scope, ip, now):
    """Return the name of the limit that was exceeded, else None."""
    if _over_limit("global", ip, GLOBAL_LIMIT[0], GLOBAL_LIMIT[1], now):
        return "global"
    method, path = scope.get("method", "GET").upper(), scope.get("path", "")
    for name, m, pattern, limit, window in ROUTE_LIMITS:
        if (m is None or m == method) and pattern.search(path):
            return name if _over_limit(name, ip, limit, window, now) else None
    return None


async def _json_error(send, status, message, extra_headers=()):
    body = json.dumps({"detail": message}).encode()
    headers = [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode()),
               (b"cache-control", b"no-store"), *extra_headers]
    await send({"type": "http.response.start", "status": status, "headers": headers})
    await send({"type": "http.response.body", "body": body})


class SecurityMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope.get("type") != "http" or not WAF_ENABLED:
            await self.app(scope, receive, send)
            return
        ip, now = client_ip(scope), time.time()

        until = _blocked.get(ip)
        if until and until > now:
            await _json_error(send, 403, "Access from your network is temporarily blocked because of unusual activity. Please try again later.")
            return
        if until:
            _blocked.pop(ip, None)

        # Read small JSON bodies so they can be inspected, then replay them to the app
        body = None
        content_type = dict(scope.get("headers") or []).get(b"content-type", b"").decode("latin-1").lower()
        if scope.get("method") in {"POST", "PUT", "PATCH"} and "application/json" in content_type:
            chunks, size = [], 0
            while True:
                message = await receive()
                chunk = message.get("body", b"")
                size += len(chunk)
                if size > 2 * 1024 * 1024:
                    await _json_error(send, 413, "The request is too large.")
                    return
                chunks.append(chunk)
                if not message.get("more_body"):
                    break
            body = b"".join(chunks)
            sent = False

            async def replay():
                nonlocal sent
                if not sent:
                    sent = True
                    return {"type": "http.request", "body": body, "more_body": False}
                return await receive()
            receive_for_app = replay
        else:
            receive_for_app = receive

        reason = inspect_request(scope, body)
        if reason:
            log_event("firewall_block", ip, scope, reason)
            _strike(ip, now)
            status = 413 if reason == "body too large" else 403
            await _json_error(send, status, "This request was blocked for security reasons." if status == 403 else "The request is too large.")
            return

        limit_name = rate_limited(scope, ip, now)
        if limit_name:
            log_event("rate_limited", ip, scope, f"limit: {limit_name}")
            _strike(ip, now)
            await _json_error(send, 429, "Too many requests. Please wait a moment and try again.", [(b"retry-after", b"60")])
            return

        status_holder = {"status": 0}

        async def send_wrapper(message):
            if message["type"] == "http.response.start":
                status_holder["status"] = message["status"]
            await send(message)

        token = current_user.set({})
        started = time.time()
        try:
            await self.app(scope, receive_for_app, send_wrapper)
        finally:
            user = (current_user.get() or {}).get("user")
            current_user.reset(token)
            path = scope.get("path", "")
            if user and path.startswith("/api/") and scope.get("method") != "OPTIONS":
                doc = {
                    "user_id": user.get("id"), "email": user.get("email"), "role": user.get("role"),
                    "is_admin": bool(user.get("isAdmin")), "method": scope.get("method"), "path": path[:300],
                    "status": status_holder["status"], "ip": ip, "duration_ms": int((time.time() - started) * 1000),
                    "created_at": datetime.now(timezone.utc),
                }
                # Logging must never slow the response down
                asyncio.get_running_loop().run_in_executor(None, _write, "access_logs", doc)
            # Failed sign-ins count towards blocking (brute force). Other 401s (an expired session
            # polling notifications) do not, so normal users are never blocked by accident.
            if status_holder["status"] in (400, 401, 429) and path.startswith("/api/auth"):
                _strike(ip, now)
