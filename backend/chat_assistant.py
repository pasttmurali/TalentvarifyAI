"""TalentVerifyAI help & career-guidance chatbot ("TalentBot").

Uses the existing Gemini REST client. Builds a system prompt that teaches the
model how this website works, adds live open-job context and (when signed in)
the user's own profile, then asks for a short JSON reply with follow-up chips.
If Gemini is unavailable, a small rule-based fallback still answers common
"how do I use the site" questions.
"""

import os
import re

from gemini_rest import GeminiRestError, generate_json

MAX_HISTORY = 12
MAX_MESSAGE_CHARS = 1500

SITE_GUIDE = """
ABOUT TALENTVERIFYAI
TalentVerifyAI is an AI-powered recruitment platform. It helps candidates prove their real skills
and helps recruiters/companies find the right people, using AI-verified evidence instead of guesswork.

HOW THE WEBSITE WORKS
Public landing page (no login): browse/search open jobs (12 at a time, "Show more" for the rest),
read About us, send Feedback (star rating + message), and Contact us
(WhatsApp/phone +94 76 353 0225, email talentvarifiai@gmail.com).

Accounts: click "Create account", choose Candidate or Recruiter. Sign up with email + password,
email verification code (OTP), or "Continue with Google". Recruiters must enter company name and location.
"Forgot password?" on the sign-in screen sends a reset code by email.

CANDIDATES
- Profile page (top-right "Profile"): upload CV (PDF/image). AI extracts skills, experience, education
  and projects. Candidates can edit details, headline, bio, technical & soft skills, preferred roles,
  work preference, availability, notice period.
- Add GitHub, LinkedIn and portfolio links: the platform verifies them as evidence of real skills,
  which raises the trust/verification score.
- Home dashboard: browse jobs, analyse match against a job (match score, strengths, skill gaps),
  apply, track application status, withdraw an application.
- Tip: a complete profile + verified GitHub/portfolio = higher, more trustworthy match scores.

HIRING PIPELINE (rounds like WSO2: application -> screening -> online test -> interviews -> HR -> offer)
- Candidates: in "My applications" click "Track progress" to see the stage timeline, start the online MCQ test
  (timed, auto-submits; opens only when the application reaches the assessment stage), see interview date/time and
  "Join" meeting link, accept/decline an offer and download the offer letter (PDF), and read improvement feedback if not selected.
  The bell icon (top-right) shows notifications; emails are sent too when email is configured.
- Recruiters: each job card has "Hiring pipeline": a board (drag candidates between rounds or use the arrow buttons),
  "Rounds & rules" (choose rounds, presets for Full-time/Internship/Non-technical, auto-shortlist minimum score),
  "Online test" (generate or write MCQ questions, time limit, pass mark). Card buttons: schedule interview (date, time,
  meeting link), suggested interview questions (from the candidate's unverified claims and skill gaps), send offer, reject with feedback.
  Online test results count toward the Technical Assessment weight; interview scorecards count toward Structured Interview.

MOCK INTERVIEWS
- If a user asks for a mock interview: ask which role/level if unknown, then ask ONE question at a time
  (mix technical, project deep-dive and behavioural), wait for the answer, give brief feedback (what was good,
  what to improve, a stronger sample answer outline), then ask the next question. After 5 questions give a short summary.

RECRUITERS
- Home dashboard: post new jobs (title, location, type, experience, required skills, description,
  optional image), edit jobs, view applicants.
- Applicants are ranked with AI-generated scores (skills match, experience, verified evidence).
  Recruiters can review evaluations and update application status (e.g. shortlist, interview, reject, hire).

PRIVACY: information is protected; email ownership is verified before account creation.
"""

SYSTEM_RULES = """
You are "TalentBot", the friendly assistant built into the TalentVerifyAI website.
Your two jobs:
1. WEBSITE SUPPORT: explain exactly how to use TalentVerifyAI (step-by-step, naming real buttons/pages
   from the guide). Never invent features that are not in the guide; if unsure, suggest contacting
   support via WhatsApp +94 76 353 0225 or talentvarifiai@gmail.com.
2. CAREER GUIDANCE: CV tips, skill gaps, learning roadmaps, interview preparation, salary-negotiation
   basics, choosing roles, career switching, and suggesting relevant open jobs from OPEN JOBS when useful.
   For recruiters: writing job descriptions, screening and interview advice.

Style rules:
- Reply in the same language the user writes in (English, Tamil, Tanglish, Sinhala, etc.).
- Be warm, concise and practical: short paragraphs or bullet lists, max ~180 words unless asked for more.
- Use simple Markdown only: **bold**, "- " bullets, "1. " numbered steps. No tables, no headings, no code blocks.
- Personalise using USER CONTEXT when available, but never reveal raw IDs or internal data.
- Politely decline topics unrelated to careers, jobs, hiring or this website.
- Never ask for passwords, OTP codes or payment details.

Return ONLY JSON: {"reply": "<markdown answer>", "suggestions": ["<follow-up 1>", "<follow-up 2>", "<follow-up 3>"]}
Suggestions are short (max 6 words) next questions the user might tap.
"""


def _clean(text, limit=MAX_MESSAGE_CHARS):
    return re.sub(r"\s+\n", "\n", str(text or "")).strip()[:limit]


def _as_text(value):
    if isinstance(value, list):
        return ", ".join(_as_text(item) for item in value if item)
    if isinstance(value, dict):
        return ", ".join(f"{k}: {_as_text(v)}" for k, v in value.items() if v and k not in {"id", "_id"})
    return str(value or "").strip()


def _user_context(user):
    if not user:
        return "Visitor is not signed in."
    role = user.get("role", "")
    lines = [f"Signed-in {role}. First name: {str(user.get('name') or '').split(' ')[0] or 'there'}."]
    if role == "recruiter":
        if user.get("company"):
            lines.append(f"Company: {_as_text(user.get('company'))[:120]}")
    else:
        for key, label in (("headline", "Headline"), ("technicalSkills", "Technical skills"), ("softSkills", "Soft skills"),
                           ("preferredRoles", "Preferred roles"), ("workPreference", "Work preference"),
                           ("location", "Location")):
            value = _as_text(user.get(key))
            if value:
                lines.append(f"{label}: {value[:400]}")
        experience = user.get("experience")
        if experience:
            lines.append(f"Experience: {_as_text(experience)[:600]}")
        missing = [label for key, label in (("cvFileName", "CV"), ("githubUrl", "GitHub"), ("linkedinUrl", "LinkedIn"), ("portfolioUrl", "portfolio")) if not user.get(key)]
        if missing:
            lines.append(f"Profile still missing: {', '.join(missing)}.")
    return "\n".join(lines)


def _jobs_context(jobs):
    if not jobs:
        return "No open jobs listed right now."
    rows = []
    for job in jobs[:40]:
        rows.append(f"- {job.get('title')} at {job.get('company')} ({job.get('location')}, {job.get('type')}, {job.get('experience', 0)}+ yrs) skills: {_as_text(job.get('skills'))[:160]}")
    return "\n".join(rows)


def _fallback(message, user):
    text = message.lower()
    role = (user or {}).get("role")
    if any(word in text for word in ("cv", "resume", "upload")):
        reply = "To add your CV:\n1. Sign in as a **Candidate**.\n2. Open **Profile** (top-right).\n3. Upload your CV (PDF or image) — AI extracts your skills and experience.\n4. Review and save the details."
    elif any(word in text for word in ("apply", "application", "withdraw")):
        reply = "To apply for a job:\n1. Sign in as a **Candidate** and complete your profile.\n2. On **Home**, pick a job and check your match score.\n3. Click apply. You can track or withdraw it from your dashboard."
    elif any(word in text for word in ("post", "job", "recruit", "hire")) and role != "candidate":
        reply = "Recruiters can post jobs from the **Home** dashboard: add title, skills, experience and description. Applicants are ranked automatically by AI-verified skills, and you can update each application's status."
    elif any(word in text for word in ("password", "login", "sign", "account", "otp")):
        reply = "Use **Create account** to register as Candidate or Recruiter (email + password, email code, or Google). Forgot your password? Click **Forgot password?** on the sign-in screen to get a reset code."
    elif any(word in text for word in ("contact", "support", "whatsapp", "email", "phone")):
        reply = "You can reach our team on WhatsApp/phone **+94 76 353 0225** or email **talentvarifiai@gmail.com**."
    else:
        reply = "I'm having trouble reaching the AI service right now, but I can still help with the basics: creating an account, uploading a CV, applying for jobs or posting jobs. For anything else, contact us on WhatsApp **+94 76 353 0225**."
    return {
        "reply": reply,
        "suggestions": ["How do I upload my CV?", "How do I apply for a job?", "Contact support"],
        "fallback": True,
    }


def answer(messages, user=None, jobs=None):
    """messages: list of {"role": "user"|"assistant", "content": str}. Returns {"reply", "suggestions"}."""
    history = [
        {"role": "assistant" if item.get("role") == "assistant" else "user", "content": _clean(item.get("content"))}
        for item in (messages or []) if _clean(item.get("content"))
    ][-MAX_HISTORY:]
    if not history or history[-1]["role"] != "user":
        raise ValueError("Please type a message.")

    transcript = "\n".join(f"{'User' if m['role'] == 'user' else 'TalentBot'}: {m['content']}" for m in history)
    prompt = (
        f"USER CONTEXT:\n{_user_context(user)}\n\n"
        f"OPEN JOBS:\n{_jobs_context(jobs or [])}\n\n"
        f"CONVERSATION SO FAR:\n{transcript}\n\n"
        "Write TalentBot's next reply to the last User message."
    )
    try:
        result = generate_json(
            os.environ.get("GEMINI_API_KEY", ""), os.getenv("GEMINI_MODEL", ""), prompt,
            max_output_tokens=1200, timeout=30, system_instruction=SYSTEM_RULES + "\n" + SITE_GUIDE,
        )
        reply = _clean(result.get("reply"), 4000) if isinstance(result, dict) else ""
        if not reply:
            raise GeminiRestError("empty reply")
        suggestions = [_clean(s, 60) for s in (result.get("suggestions") or []) if _clean(s, 60)][:3]
        return {"reply": reply, "suggestions": suggestions}
    except Exception:  # Gemini down, quota, bad JSON, missing key ...
        return _fallback(history[-1]["content"], user)
