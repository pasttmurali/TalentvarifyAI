"""Email delivery over HTTPS (Brevo) with SMTP as fallback.

Why: Render's free plan blocks outgoing SMTP ports (25/465/587), so SMTP from production hangs
for the full timeout (~15 s) and then fails. Brevo's HTTPS API works everywhere and is free for
300 emails a day with a verified single sender (for example your Gmail address).

Settings:
  BREVO_API_KEY   - from Brevo → SMTP & API → API Keys (enables the HTTPS path)
  MAIL_FROM       - sender email verified in Brevo (falls back to SMTP_FROM / SMTP_USERNAME)
  MAIL_FROM_NAME  - sender name (default "TalentVerifyAI")
  SMTP_*          - used when BREVO_API_KEY is not set (local development)

send_email()            -> sends now, returns True/False (used for sign-in codes)
send_email_background() -> returns immediately; the email is sent on a worker thread
"""
import logging
import os
import re
import smtplib
from concurrent.futures import ThreadPoolExecutor
from email.message import EmailMessage

import requests

logger = logging.getLogger("talentverify.mail")
_pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="mail")


def _sender():
    raw = (os.getenv("MAIL_FROM") or os.getenv("SMTP_FROM") or os.getenv("SMTP_USERNAME") or "").strip()
    match = re.search(r"<([^>]+)>", raw)
    email = (match.group(1) if match else raw).strip()
    name = os.getenv("MAIL_FROM_NAME", "").strip() or (raw.split("<")[0].strip() if match else "") or "TalentVerifyAI"
    return name, email


def mail_configured():
    return bool(os.getenv("BREVO_API_KEY", "").strip() or os.getenv("SMTP_HOST", "").strip())


def _send_brevo(to, subject, body):
    name, email = _sender()
    response = requests.post(
        "https://api.brevo.com/v3/smtp/email",
        headers={"api-key": os.getenv("BREVO_API_KEY", "").strip(), "accept": "application/json", "content-type": "application/json"},
        json={"sender": {"name": name, "email": email}, "to": [{"email": to}], "subject": subject, "textContent": body},
        timeout=10,
    )
    if response.status_code >= 300:
        logger.warning("Brevo email failed (%s): %s", response.status_code, response.text[:200])
        return False
    return True


def _send_smtp(to, subject, body):
    host = os.getenv("SMTP_HOST", "").strip()
    username = os.getenv("SMTP_USERNAME", "").strip()
    name, email = _sender()
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = f"{name} <{email}>" if email else username
    message["To"] = to
    message.set_content(body)
    port = int(os.getenv("SMTP_PORT", "587"))
    if os.getenv("SMTP_USE_SSL", "false").lower() == "true":
        server = smtplib.SMTP_SSL(host, port, timeout=8)
    else:
        server = smtplib.SMTP(host, port, timeout=8)
        server.ehlo()
        if os.getenv("SMTP_STARTTLS", "true").lower() == "true":
            server.starttls()
            server.ehlo()
    with server:
        if username:
            server.login(username, os.getenv("SMTP_PASSWORD", ""))
        server.send_message(message)
    return True


def send_email(to, subject, body):
    """Send now. Never raises; returns True when the provider accepted the email."""
    if not to:
        return False
    try:
        if os.getenv("BREVO_API_KEY", "").strip():
            return _send_brevo(to, subject, body)
        if os.getenv("SMTP_HOST", "").strip():
            return _send_smtp(to, subject, body)
    except Exception as exc:   # network, auth, provider errors
        logger.warning("Email to %s failed: %s", to, type(exc).__name__)
    return False


def send_email_background(to, subject, body):
    """Queue the email and return immediately, so users never wait for email delivery."""
    if to:
        _pool.submit(send_email, to, subject, body)
