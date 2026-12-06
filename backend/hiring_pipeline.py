"""Hiring pipeline: stages, online MCQ assessments, interview scheduling, AI interview
questions, offers, rejection feedback and in-app/email notifications.

Builds on the existing collections used by assessment_routes.py:
  technical_assessments  <- online test results are written here (Technical Assessment weight)
  interviews             <- interview scorecards (Structured Interview weight) stay unchanged

New data:
  jobs.pipeline             {"stages": [...], "auto_advance_score": int|None}
  jobs.assessment           {"questions": [...], "duration_minutes": int, "pass_mark": int}
  applications.pipelineStage / stageHistory / offer / rejectionFeedback
  assessment_attempts, interview_schedules, notifications (collections)
"""

import os
import random
import mailer
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from database import db
from validation import clean_text, looks_like_spam
from domain import DEFAULT_WEIGHTS, ScoreWeights, audit, identifier, utcnow
from enterprise_evaluation import normalized_stage

REJECTED = "Rejected"
WITHDRAWN = "Withdrawn"
DEFAULT_STAGES = ["Applied", "Screening", "Online Assessment", "Technical Interview", "HR Interview", "Offer", "Hired"]
INTERNSHIP_STAGES = ["Applied", "Screening", "Online Assessment", "Interview", "Offer", "Hired"]
MAX_STAGES = 10
MAX_QUESTIONS = 40

# Fallback MCQ bank (used when AI generation is unavailable)
QUESTION_BANK = [
    ("What is the time complexity of binary search on a sorted array?", ["O(n)", "O(log n)", "O(n log n)", "O(1)"], 1, "DSA"),
    ("Which data structure works on a First-In-First-Out basis?", ["Stack", "Queue", "Tree", "Graph"], 1, "DSA"),
    ("Which data structure is best for checking if an item exists in O(1) average time?", ["Linked list", "Hash table", "Binary tree", "Array (unsorted)"], 1, "DSA"),
    ("What is the worst-case time complexity of quicksort?", ["O(n log n)", "O(n)", "O(n^2)", "O(log n)"], 2, "DSA"),
    ("Which traversal visits a binary search tree's nodes in sorted order?", ["Pre-order", "In-order", "Post-order", "Level-order"], 1, "DSA"),
    ("In OOP, what does encapsulation mean?", ["Inheriting behaviour from a parent", "Hiding internal state behind a public interface", "Having many forms of one method", "Creating objects at runtime"], 1, "OOP"),
    ("Which OOP principle lets one interface have many implementations?", ["Encapsulation", "Abstraction", "Polymorphism", "Composition"], 2, "OOP"),
    ("Which SOLID principle says a class should have only one reason to change?", ["Open/Closed", "Single Responsibility", "Liskov Substitution", "Dependency Inversion"], 1, "OOP"),
    ("Which HTTP method is idempotent and used to fully replace a resource?", ["POST", "PUT", "PATCH", "CONNECT"], 1, "Web"),
    ("Which HTTP status code means 'Not Found'?", ["200", "301", "404", "500"], 2, "Web"),
    ("What does SQL JOIN do?", ["Deletes duplicate rows", "Combines rows from two tables on a related column", "Creates an index", "Sorts results"], 1, "Databases"),
    ("Which property of ACID ensures a transaction is all-or-nothing?", ["Atomicity", "Consistency", "Isolation", "Durability"], 0, "Databases"),
    ("What is a deadlock?", ["A crashed process", "Two or more processes waiting on each other forever", "A memory leak", "An infinite loop"], 1, "OS"),
    ("What does Git 'merge' do?", ["Deletes a branch", "Combines changes from different branches", "Uploads to a remote", "Reverts a commit"], 1, "Tools"),
    ("Which is a benefit of horizontal scaling?", ["Uses one bigger machine", "Adds more machines to share load", "Removes the need for a load balancer", "Reduces network calls"], 1, "System design"),
    ("What is the main purpose of a cache?", ["Encrypt data", "Store frequently used data for faster access", "Back up the database", "Compress files"], 1, "System design"),
    ("What does an API gateway typically provide?", ["Database storage", "A single entry point with routing, auth and rate limiting", "Front-end rendering", "Source control"], 1, "System design"),
    ("In Agile/Scrum, what is a sprint?", ["A bug report", "A fixed time-box to deliver a usable increment", "A release to production", "A design document"], 1, "Process"),
]


INTEGRITY_EVENTS = {"tab_hidden", "window_blur", "copy_attempt", "paste_attempt", "fullscreen_exit",
                    # camera proctoring (checked in the candidate's browser)
                    "no_face", "multiple_faces", "looking_away", "camera_off", "devtools_attempt", "second_screen",
                    "phone_detected"}
MAX_PROCTOR_SNAPSHOTS = 80          # evidence photos stored per test attempt
PROCTOR_RETENTION_DAYS = int(os.getenv("PROCTOR_RETENTION_DAYS", "90") or 90)   # photos are deleted automatically


def integrity_summary(attempt):
    """Counts of suspicious events during a test attempt, for the recruiter."""
    if not attempt:
        return None
    events = attempt.get("integrity") or {}
    away_seconds = round(float(events.get("away_ms", 0)) / 1000)
    left = int(events.get("tab_hidden", 0)) + int(events.get("window_blur", 0))
    copies = int(events.get("copy_attempt", 0)) + int(events.get("paste_attempt", 0))
    no_face = int(events.get("no_face", 0))
    looking_away = int(events.get("looking_away", 0))
    others = int(events.get("multiple_faces", 0))
    camera_off = int(events.get("camera_off", 0))
    tools = int(events.get("devtools_attempt", 0)) + int(events.get("second_screen", 0))
    phone = int(events.get("phone_detected", 0))
    flagged = (phone >= 1 or left >= 3 or away_seconds >= 60 or copies >= 3 or no_face >= 3 or others >= 1 or looking_away >= 5
               or camera_off >= 1 or tools >= 1 or int(events.get("fullscreen_exit", 0)) >= 3)
    return {"left_test": left, "away_seconds": away_seconds, "copy_paste_attempts": copies,
            "fullscreen_exits": int(events.get("fullscreen_exit", 0)), "no_face": no_face, "looking_away": looking_away,
            "multiple_faces": others, "camera_off": camera_off, "phone_detected": phone,
            "questions_replaced": len(attempt.get("retired_question_ids") or []), "devtools_or_second_screen": tools,
            "camera_proctored": bool(attempt.get("camera_consent")), "snapshots": int(attempt.get("snapshot_count", 0)),
            "flagged": flagged}


# Times in emails are shown in the company's local time zone (default Sri Lanka).
APP_TIMEZONE = os.getenv("APP_TIMEZONE", "Asia/Colombo").strip() or "Asia/Colombo"
_FIXED_ZONES = {"Asia/Colombo": (timedelta(hours=5, minutes=30), "Sri Lanka time")}


def local_time_text(value):
    """'05 Dec 2026, 10:30 AM (Sri Lanka time)' for an ISO string or datetime stored in UTC."""
    when = datetime.fromisoformat(str(value).replace("Z", "+00:00")) if not isinstance(value, datetime) else value
    if when.tzinfo is None:
        when = when.replace(tzinfo=timezone.utc)
    try:
        from zoneinfo import ZoneInfo
        local, label = when.astimezone(ZoneInfo(APP_TIMEZONE)), APP_TIMEZONE.split("/")[-1].replace("_", " ") + " time"
        if APP_TIMEZONE in _FIXED_ZONES:
            label = _FIXED_ZONES[APP_TIMEZONE][1]
    except Exception:          # no time-zone database installed (e.g. Windows without tzdata)
        offset, label = _FIXED_ZONES.get(APP_TIMEZONE, (timedelta(0), "UTC"))
        local = when.astimezone(timezone(offset))
    return f"{local.strftime('%d %b %Y, %I:%M %p')} ({label})"


def _now():
    return datetime.now(timezone.utc)


def _clean(document):
    if isinstance(document, dict):
        return {k: _clean(v) for k, v in document.items() if k not in {"_id", "passwordHash"}}
    if isinstance(document, list):
        return [_clean(v) for v in document]
    if isinstance(document, datetime):
        return document.isoformat()
    return document


def default_stages(job):
    return list(INTERNSHIP_STAGES if str((job or {}).get("type", "")).lower() == "internship" else DEFAULT_STAGES)


def job_pipeline(job):
    pipeline = (job or {}).get("pipeline") or {}
    stages = [s for s in pipeline.get("stages") or [] if isinstance(s, str) and s.strip()] or default_stages(job)
    return {"stages": stages, "auto_advance_score": pipeline.get("auto_advance_score")}


def stage_kind(stage):
    name = str(stage or "").lower()
    if "assessment" in name or "test" in name:
        return "assessment"
    if "interview" in name:
        return "interview"
    if "offer" in name:
        return "offer"
    if "hired" in name:
        return "hired"
    if "screen" in name:
        return "screening"
    if stage == REJECTED:
        return "rejected"
    return "applied"


def current_stage(application, job):
    stage = application.get("pipelineStage")
    if stage:
        return stage
    status = str(application.get("status") or "")
    stages = job_pipeline(job)["stages"]
    if status in stages or status == REJECTED:
        return status
    # Statuses from the older Select / Shortlist / Reject buttons, mapped onto the pipeline
    legacy = status.casefold()
    if legacy in {"shortlisted", "shortlist"}:
        screen = next((i for i, s in enumerate(stages) if stage_kind(s) == "screening"), 0)
        return stages[min(screen + 1, len(stages) - 1)]
    if legacy in {"selected", "hired"}:
        return next((s for s in stages if stage_kind(s) == "hired"), stages[-1])
    if legacy in {"reject", "rejected", "not selected"}:
        return REJECTED
    return stages[0]


# ------------------------------------------------------------------------------------------
# Notifications (in-app + best-effort email)
# ------------------------------------------------------------------------------------------
def send_email(to, subject, body):
    """Best effort, never raises. Delivered over HTTPS (Brevo) or SMTP by mailer.py."""
    return mailer.send_email(to, subject, body + "\n\n— Talquev")


def notify(user_id, title, body, application_id=None, email=True):
    item = {"id": identifier(), "user_id": user_id, "title": title, "body": body,
            "application_id": application_id, "read": False, "created_at": _now()}
    db.notifications.insert_one(item)
    if email:
        user = db.users.find_one({"id": user_id}, {"email": 1}) or {}
        # Sent on a background thread: the recruiter/candidate never waits for email delivery
        mailer.send_email_background(user.get("email"), f"Talquev: {title}", body + "\n\n— Talquev")
    return item


# ------------------------------------------------------------------------------------------
# Stage changes
# ------------------------------------------------------------------------------------------
def rejection_feedback(application):
    evaluation = application.get("enterpriseEvaluation") or application.get("analysis") or {}
    gaps = list(evaluation.get("skill_gaps") or [])[:4]
    tips = []
    if gaps:
        tips.append(f"Build practical evidence in {', '.join(gaps)} (projects, GitHub repositories or certifications).")
    if not (application.get("githubEvidence")):
        tips.append("Verify your GitHub profile so recruiters can see real code evidence.")
    tips.append("Tailor your profile headline and summary to the roles you apply for.")
    return {"message": "Thank you for applying. We won't be moving forward this time, but here is how to strengthen future applications.",
            "suggestions": tips, "created_at": _now().isoformat()}


def move_to_stage(application, job, stage, actor_id, note="", notify_candidate=True):
    stages = job_pipeline(job)["stages"]
    if stage not in stages and stage != REJECTED:
        raise HTTPException(422, "Unknown pipeline stage.")
    entry = {"stage": stage, "at": _now().isoformat(), "by": actor_id, "note": str(note or "")[:500]}
    changes = {"pipelineStage": stage, "status": stage, "pipelineUpdatedAt": entry["at"]}
    if stage == REJECTED:
        changes["rejectionFeedback"] = rejection_feedback(application)
    db.applications.update_one({"id": application["id"]}, {"$set": changes, "$push": {"stageHistory": entry}})
    audit(db, "pipeline_stage_changed", actor_id, "application", application["id"], {"stage": stage})
    if notify_candidate:
        title = f"{job.get('title', 'Your application')}: {stage}"
        if stage == REJECTED:
            body = f"Your application for {job.get('title')} at {job.get('company')} was not selected this time. Open Talquev to see personalised feedback."
        elif stage_kind(stage) == "assessment":
            body = f"Good news! You moved to the online assessment for {job.get('title')}. Open Talquev to start the test."
        elif stage_kind(stage) == "interview":
            body = f"Good news! You moved to the {stage} stage for {job.get('title')}. Watch for your interview schedule."
        elif stage_kind(stage) == "offer":
            body = f"Congratulations! You reached the offer stage for {job.get('title')}."
        else:
            body = (f"Congratulations! You have been hired as {job.get('title')} at {job.get('company')}. "
                    "Welcome to the team! The company will contact you about your start date and onboarding."
                    if stage_kind(stage) == "hired" else f"Your application for {job.get('title')} moved to: {stage}.")
        notify(application["userId"], title, body, application["id"])
    return db.applications.find_one({"id": application["id"]})


def on_application_created(application_id):
    """Called after an application is stored: set first stage and apply the auto-shortlist rule."""
    application = db.applications.find_one({"id": application_id})
    if not application:
        return
    job = db.jobs.find_one({"id": application["jobId"]}) or {}
    pipeline = job_pipeline(job)
    first = pipeline["stages"][0]
    db.applications.update_one({"id": application_id}, {"$set": {"pipelineStage": first, "status": first},
        "$push": {"stageHistory": {"stage": first, "at": _now().isoformat(), "by": application["userId"], "note": "Application submitted"}}})
    threshold = pipeline.get("auto_advance_score")
    score = float(application.get("score") or 0)
    if threshold not in (None, "") and score >= float(threshold):
        stages = pipeline["stages"]
        # Auto-shortlist: skip manual screening and go to the stage after it
        target_index = stages.index("Screening") + 1 if "Screening" in stages else 1
        if target_index < len(stages):
            move_to_stage(db.applications.find_one({"id": application_id}), job, stages[target_index], "system",
                          f"Auto-shortlisted: match score {score:g} ≥ {float(threshold):g}")
    if job.get("recruiterId"):
        notify(job["recruiterId"], f"New applicant for {job.get('title')}",
               f"{(application.get('candidateSnapshot') or {}).get('name') or 'A candidate'} applied with a {score:g}% match.", application_id, email=False)


# ------------------------------------------------------------------------------------------
# Meeting reminders: 15 minutes before and at the start time, to candidate and recruiter
# ------------------------------------------------------------------------------------------
REMINDERS = (("reminder_15_sent", timedelta(minutes=15), "starts in 15 minutes"),
             ("reminder_start_sent", timedelta(0), "is starting now"))
REMINDER_GRACE = timedelta(minutes=10)   # don't send reminders for meetings that started long ago


def send_due_reminders(now=None):
    """Send reminders that are due. Each reminder is claimed atomically (flag set before sending),
    so it is sent once even if several server processes run this at the same time."""
    now = now or _now()
    sent = 0
    for item in db.interview_schedules.find({"status": "scheduled", "reminder_start_sent": {"$ne": True}}):
        try:
            start = datetime.fromisoformat(str(item["scheduled_at"]).replace("Z", "+00:00"))
        except (KeyError, ValueError):
            continue
        if start.tzinfo is None:
            start = start.replace(tzinfo=timezone.utc)
        for flag, before, phrase in REMINDERS:
            due_at = start - before
            if item.get(flag) or now < due_at or now > start + REMINDER_GRACE:
                continue
            claimed = db.interview_schedules.find_one_and_update({"id": item["id"], flag: {"$ne": True}}, {"$set": {flag: True}})
            if not claimed:
                continue                         # another process sent it
            job = db.jobs.find_one({"id": item.get("job_id")}, {"title": 1, "company": 1}) or {}
            where = item.get("meeting_link") or item.get("location") or "see your dashboard"
            time_text = local_time_text(start)
            candidate = db.users.find_one({"id": item.get("candidate_id")}, {"name": 1}) or {}
            notify(item.get("candidate_id"), f"Interview {phrase}: {job.get('title', '')}",
                   f"Your {item.get('stage', 'interview')} for {job.get('title')} at {job.get('company')} {phrase} ({time_text}). Join: {where}",
                   item.get("application_id"))
            if item.get("created_by"):
                notify(item["created_by"], f"Interview {phrase}: {candidate.get('name') or 'candidate'}",
                       f"{item.get('stage', 'Interview')} with {candidate.get('name') or 'the candidate'} for {job.get('title')} {phrase} ({time_text}). Join: {where}",
                       item.get("application_id"))
            sent += 1
    return sent


async def reminder_loop(interval_seconds=60):
    """Background task started with the app: checks for due reminders every minute."""
    import asyncio
    while True:
        try:
            await asyncio.to_thread(send_due_reminders)
        except Exception:
            pass                                 # a failed check must never stop the loop
        await asyncio.sleep(interval_seconds)


# ------------------------------------------------------------------------------------------
# Router
# ------------------------------------------------------------------------------------------
def build_pipeline_router(require_session, generate_json=None):
    router = APIRouter(prefix="/api")

    def owned_job(user, job_id):
        if user.get("role") != "recruiter":
            raise HTTPException(403, "Only recruiters can manage hiring pipelines.")
        job = db.jobs.find_one({"id": job_id, "recruiterId": user["id"]})
        if not job:
            raise HTTPException(404, "Job not found.")
        return job

    def get_application(user, application_id):
        application = db.applications.find_one({"id": application_id})
        if not application:
            raise HTTPException(404, "Application not found.")
        job = db.jobs.find_one({"id": application["jobId"]}) or {}
        if user["role"] == "candidate" and application.get("userId") != user["id"]:
            raise HTTPException(404, "Application not found.")
        if user["role"] == "recruiter" and job.get("recruiterId") != user["id"]:
            raise HTTPException(404, "Application not found.")
        return application, job

    def recruiter_application(user, application_id):
        if user.get("role") != "recruiter":
            raise HTTPException(403, "Only recruiters can do this.")
        return get_application(user, application_id)

    def latest_attempt(application_id):
        return db.assessment_attempts.find_one({"application_id": application_id}, sort=[("started_at", -1)])

    def upcoming_schedule(application_id):
        return db.interview_schedules.find_one({"application_id": application_id, "status": "scheduled"}, sort=[("scheduled_at", 1)])

    # -------------------------- Recruiter: pipeline board ---------------------------------
    @router.get("/jobs/{job_id}/pipeline")
    def get_pipeline(job_id: str, token: str):
        user = require_session(token)
        job = owned_job(user, job_id)
        pipeline = job_pipeline(job)
        cards = []
        for application in db.applications.find({"jobId": job_id, "status": {"$nin": [WITHDRAWN, "Application Withdrawn"]}}).sort("score", -1):
            attempt = latest_attempt(application["id"])
            schedule = upcoming_schedule(application["id"])
            snapshot = application.get("candidateSnapshot") or {}
            candidate = db.users.find_one({"id": application["userId"]}, {"name": 1, "email": 1, "headline": 1}) or {}
            cards.append({
                "id": application["id"], "candidateId": application["userId"],
                "name": snapshot.get("name") or candidate.get("name") or "Candidate",
                "headline": snapshot.get("headline") or candidate.get("headline") or "",
                "score": application.get("score"), "stage": current_stage(application, job),
                "appliedAt": application.get("appliedAt"),
                "assessment": {"status": "submitted", "score": attempt.get("score_percentage"), "passed": attempt.get("passed"),
                               "integrity": integrity_summary(attempt)} if attempt and attempt.get("submitted_at")
                              else ({"status": "in_progress"} if attempt else None),
                "nextInterview": _clean(schedule),
                "offer": application.get("offer"),
                "interviewFocus": application.get("interviewFocus"),
                "unverifiedClaims": application.get("unverifiedClaims") or [],
            })
        assessment = job.get("assessment") or {"questions": [], "duration_minutes": 30, "pass_mark": 60}
        return {"job": {"id": job["id"], "title": job.get("title"), "company": job.get("company"), "type": job.get("type")},
                "stages": pipeline["stages"], "auto_advance_score": pipeline["auto_advance_score"],
                "assessment": _clean(assessment), "cards": cards}

    @router.put("/jobs/{job_id}/pipeline")
    def save_pipeline(job_id: str, payload: dict, token: str):
        user = require_session(token)
        job = owned_job(user, job_id)
        stages = []
        for stage in payload.get("stages") or []:
            name = " ".join(str(stage).split())[:40]
            if name and name != REJECTED and name not in stages:
                stages.append(name)
        if len(stages) < 2 or len(stages) > MAX_STAGES:
            raise HTTPException(422, f"Use between 2 and {MAX_STAGES} stages.")
        threshold = payload.get("auto_advance_score")
        if threshold in ("", None):
            threshold = None
        else:
            try:
                threshold = float(threshold)
            except (TypeError, ValueError):
                raise HTTPException(422, "Auto-shortlist score must be a number from 0 to 100.")
            if not 0 <= threshold <= 100:
                raise HTTPException(422, "Auto-shortlist score must be a number from 0 to 100.")
        db.jobs.update_one({"id": job["id"]}, {"$set": {"pipeline": {"stages": stages, "auto_advance_score": threshold}}})
        audit(db, "pipeline_saved", user["id"], "job", job["id"], {"stages": stages, "auto_advance_score": threshold})
        return {"stages": stages, "auto_advance_score": threshold}

    @router.post("/applications/{application_id}/stage")
    def change_stage(application_id: str, payload: dict, token: str):
        user = require_session(token)
        application, job = recruiter_application(user, application_id)
        updated = move_to_stage(application, job, str(payload.get("stage") or ""), user["id"], payload.get("note", ""))
        return _clean(updated)

    # -------------------------- Recruiter: online assessment ------------------------------
    def clean_questions(raw_questions):
        questions = []
        for raw in (raw_questions or [])[:MAX_QUESTIONS]:
            text = clean_text(raw.get("question"), "Question", 500)
            options = [" ".join(str(o).split())[:200] for o in (raw.get("options") or [])][:6]
            try:
                answer = int(raw.get("answer_index"))
            except (TypeError, ValueError):
                answer = -1
            if text and len(options) >= 2 and all(options) and 0 <= answer < len(options):
                questions.append({"id": raw.get("id") or identifier(), "question": text, "options": options,
                                  "answer_index": answer, "topic": str(raw.get("topic") or "General")[:40]})
        return questions

    @router.put("/jobs/{job_id}/assessment")
    def save_assessment(job_id: str, payload: dict, token: str):
        user = require_session(token)
        job = owned_job(user, job_id)
        questions = clean_questions(payload.get("questions"))
        if not questions:
            raise HTTPException(422, "Add at least one complete question with a correct answer.")
        try:
            duration = int(payload.get("duration_minutes") or 30)
            pass_mark = int(payload.get("pass_mark") or 60)
        except (TypeError, ValueError):
            raise HTTPException(422, "Duration and pass mark must be numbers.")
        try:
            per_candidate = int(payload.get("questions_per_candidate") or 0)
        except (TypeError, ValueError):
            raise HTTPException(422, "Questions per candidate must be a number.")
        per_candidate = per_candidate if 0 < per_candidate < len(questions) else 0   # 0 = everyone gets all questions
        assessment = {"questions": questions, "duration_minutes": max(5, min(180, duration)),
                      "pass_mark": max(0, min(100, pass_mark)), "questions_per_candidate": per_candidate,
                      "updated_at": _now().isoformat()}
        db.jobs.update_one({"id": job["id"]}, {"$set": {"assessment": assessment}})
        audit(db, "assessment_saved", user["id"], "job", job["id"], {"questions": len(questions)})
        return assessment

    @router.post("/jobs/{job_id}/assessment/generate")
    def generate_assessment(job_id: str, payload: dict, token: str):
        user = require_session(token)
        job = owned_job(user, job_id)
        count = max(1, min(20, int(payload.get("count") or 10)))
        if generate_json:
            prompt = (f"Create {count} multiple-choice questions to screen candidates for this job.\n"
                      f"Title: {job.get('title')}\nSkills: {job.get('skills')}\nExperience: {job.get('experience')} years\n"
                      f"Description: {str(job.get('description') or '')[:1500]}\n"
                      "Mix data structures & algorithms, OOP/CS fundamentals and the job's own skills. Each question has exactly 4 options and one correct answer. "
                      'Return JSON: {"questions": [{"question": str, "options": [str,str,str,str], "answer_index": 0-3, "topic": str}]}')
            try:
                result = generate_json(os.environ.get("GEMINI_API_KEY", ""), os.getenv("GEMINI_MODEL", ""), prompt, max_output_tokens=4000, timeout=45)
                questions = clean_questions(result.get("questions") if isinstance(result, dict) else [])
                if questions:
                    return {"questions": questions[:count], "source": "ai"}
            except Exception:
                pass
        picked = random.sample(QUESTION_BANK, min(count, len(QUESTION_BANK)))
        questions = [{"id": identifier(), "question": q, "options": o, "answer_index": a, "topic": t} for q, o, a, t in picked]
        return {"questions": questions, "source": "question_bank"}

    # -------------------------- Recruiter: interviews -------------------------------------
    @router.post("/applications/{application_id}/schedule")
    def schedule_interview(application_id: str, payload: dict, token: str):
        user = require_session(token)
        application, job = recruiter_application(user, application_id)
        try:
            when = datetime.fromisoformat(str(payload.get("scheduled_at")).replace("Z", "+00:00"))
        except ValueError:
            raise HTTPException(422, "Choose a valid interview date and time.")
        if when.tzinfo is None:
            when = when.replace(tzinfo=timezone.utc)
        link = str(payload.get("meeting_link") or "").strip()[:500]
        if link and not link.startswith(("https://", "http://")):
            raise HTTPException(422, "Meeting link must start with https://")
        stage = str(payload.get("stage") or current_stage(application, job))
        item = {"id": identifier(), "application_id": application_id, "job_id": job["id"], "candidate_id": application["userId"],
                "stage": stage, "scheduled_at": when.isoformat(),
                "duration_minutes": max(15, min(240, int(payload.get("duration_minutes") or 45))),
                "meeting_link": link, "location": str(payload.get("location") or "")[:200],
                "interviewer": clean_text(payload.get("interviewer"), "Interviewer", 120), "notes": clean_text(payload.get("notes"), "Notes", 1000, multiline=True),
                "status": "scheduled", "created_by": user["id"], "created_at": _now()}
        db.interview_schedules.insert_one(item)
        audit(db, "interview_scheduled", user["id"], "application", application_id, {"schedule_id": item["id"]})
        place = link or item["location"] or "details to follow"
        notify(application["userId"], f"Interview scheduled: {job.get('title')}",
               f"Your {stage} for {job.get('title')} at {job.get('company')} is on {local_time_text(when)} ({item['duration_minutes']} min). Join: {place}.",
               application_id)
        return _clean(item)

    @router.post("/schedules/{schedule_id}/cancel")
    def cancel_schedule(schedule_id: str, token: str):
        user = require_session(token)
        item = db.interview_schedules.find_one({"id": schedule_id})
        if not item:
            raise HTTPException(404, "Schedule not found.")
        application, job = recruiter_application(user, item["application_id"])
        db.interview_schedules.update_one({"id": schedule_id}, {"$set": {"status": "cancelled"}})
        notify(application["userId"], f"Interview cancelled: {job.get('title')}",
               f"Your interview on {local_time_text(item['scheduled_at'])} was cancelled. The recruiter will share a new time.", application["id"])
        return {"cancelled": True}

    @router.post("/applications/{application_id}/interview-questions")
    def interview_questions(application_id: str, token: str):
        user = require_session(token)
        application, job = recruiter_application(user, application_id)
        evaluation = application.get("enterpriseEvaluation") or {}
        unverified = application.get("unverifiedClaims") or []
        gaps = evaluation.get("skill_gaps") or []
        projects = [p.get("name") for p in db.candidate_projects.find({"candidate_id": application["userId"]}, {"name": 1}).limit(3) if p.get("name")]
        if generate_json:
            prompt = (f"You are helping a recruiter interview a candidate for: {job.get('title')} (skills: {job.get('skills')}).\n"
                      f"Skills the candidate claims without strong evidence: {', '.join(unverified) or 'none'}\n"
                      f"Skill gaps: {', '.join(gaps) or 'none'}\nCandidate projects: {', '.join(projects) or 'none listed'}\n"
                      "Write 8 interview questions: verify unverified claims, probe gaps, one project deep-dive/system design question, and two behavioural questions. "
                      'Return JSON: {"questions": [{"question": str, "purpose": str, "category": "Technical|Project|Behavioural"}]}')
            try:
                result = generate_json(os.environ.get("GEMINI_API_KEY", ""), os.getenv("GEMINI_MODEL", ""), prompt, max_output_tokens=2000, timeout=40)
                items = [q for q in (result.get("questions") or []) if isinstance(q, dict) and q.get("question")] if isinstance(result, dict) else []
                if items:
                    return {"questions": items[:10], "source": "ai"}
            except Exception:
                pass
        items = [{"question": f"Walk me through a real task where you used {s}. What problem did you solve and what would you do differently?",
                  "purpose": f"Verify the claim '{s}' (no strong evidence found).", "category": "Technical"} for s in unverified[:3]]
        items += [{"question": f"This role needs {g}. How would you get productive with it in your first month?",
                   "purpose": f"Probe the gap in {g}.", "category": "Technical"} for g in gaps[:2]]
        if projects:
            items.append({"question": f"Explain the architecture of '{projects[0]}'. How would you scale it to 10x users?",
                          "purpose": "Project deep-dive and system design.", "category": "Project"})
        items += [{"question": "Tell me about a time you disagreed with a teammate. How did you resolve it?", "purpose": "Teamwork and communication.", "category": "Behavioural"},
                  {"question": "Describe something you learned quickly under pressure. How did you approach it?", "purpose": "Learning ability and curiosity.", "category": "Behavioural"}]
        return {"questions": items, "source": "rules"}

    # -------------------------- Recruiter: offers -----------------------------------------
    @router.post("/applications/{application_id}/offer")
    def make_offer(application_id: str, payload: dict, token: str):
        user = require_session(token)
        application, job = recruiter_application(user, application_id)
        position = str(payload.get("position") or job.get("title") or "")[:120]
        salary = str(payload.get("salary") or "").strip()[:60]
        start_date = str(payload.get("start_date") or "").strip()[:20]
        if not salary or not start_date:
            raise HTTPException(422, "Salary and start date are required.")
        position = clean_text(position, "Position", 120, required=True)
        salary = clean_text(salary, "Salary", 60, required=True)
        offer = {"id": identifier(), "position": position, "company": job.get("company"), "salary": salary,
                 "currency": str(payload.get("currency") or "LKR")[:5], "start_date": start_date,
                 "expires_on": str(payload.get("expires_on") or "")[:20], "notes": clean_text(payload.get("notes"), "Notes", 2000, multiline=True),
                 "status": "pending", "sent_at": _now().isoformat(), "sent_by": user["id"]}
        db.applications.update_one({"id": application_id}, {"$set": {"offer": offer}})
        stages = job_pipeline(job)["stages"]
        offer_stage = next((s for s in stages if stage_kind(s) == "offer"), None)
        if offer_stage and current_stage(application, job) != offer_stage:
            move_to_stage(db.applications.find_one({"id": application_id}), job, offer_stage, user["id"], "Offer sent", notify_candidate=False)
        notify(application["userId"], f"Job offer: {position}",
               f"Congratulations! {job.get('company')} has sent you an offer for {position}. Open Talquev to review and accept it.", application_id)
        audit(db, "offer_sent", user["id"], "application", application_id, {"offer_id": offer["id"]})
        return offer

    # -------------------------- Candidate: journey ----------------------------------------
    @router.get("/applications/{application_id}/journey")
    def journey(application_id: str, token: str):
        user = require_session(token)
        application, job = get_application(user, application_id)
        pipeline = job_pipeline(job)
        stage = current_stage(application, job)
        attempt = latest_attempt(application_id)
        assessment = job.get("assessment") or {}
        schedules = [_clean(s) for s in db.interview_schedules.find({"application_id": application_id}).sort("scheduled_at", 1)]
        test = None
        if assessment.get("questions"):
            test = {"available": stage_kind(stage) == "assessment" and not (attempt and attempt.get("submitted_at")),
                    "question_count": len(assessment["questions"]), "duration_minutes": assessment.get("duration_minutes", 30),
                    "pass_mark": assessment.get("pass_mark", 60),
                    "attempt": {"started_at": attempt.get("started_at").isoformat() if isinstance(attempt.get("started_at"), datetime) else attempt.get("started_at"),
                                "submitted": bool(attempt.get("submitted_at")), "score": attempt.get("score_percentage"),
                                "passed": attempt.get("passed"),
                                "integrity": integrity_summary(attempt) if user["role"] == "recruiter" else None} if attempt else None,
                    "questions_per_candidate": assessment.get("questions_per_candidate") or 0}
        return {"application_id": application_id, "job": {"title": job.get("title"), "company": job.get("company")},
                "stages": pipeline["stages"], "current_stage": stage, "current_kind": stage_kind(stage),
                "history": application.get("stageHistory") or [], "schedules": schedules, "assessment": test,
                "offer": application.get("offer"), "feedback": application.get("rejectionFeedback") if stage == REJECTED else None}

    @router.post("/applications/{application_id}/assessment/start")
    def start_assessment(application_id: str, token: str, payload: dict | None = None):
        user = require_session(token)
        if user["role"] != "candidate":
            raise HTTPException(403, "Only the candidate can take this test.")
        application, job = get_application(user, application_id)
        assessment = job.get("assessment") or {}
        if not assessment.get("questions"):
            raise HTTPException(404, "This job has no online test.")
        if stage_kind(current_stage(application, job)) != "assessment":
            raise HTTPException(409, "The test opens when your application reaches the assessment stage.")
        attempt = latest_attempt(application_id)
        if attempt and attempt.get("submitted_at"):
            raise HTTPException(409, "You have already submitted this test.")
        if not attempt:
            started = _now()
            # Every candidate gets their own random selection and order of questions, and shuffled
            # answer options, so answers cannot simply be shared between candidates.
            pool = list(assessment["questions"])
            count = int(assessment.get("questions_per_candidate") or 0)
            chosen = random.sample(pool, count) if 0 < count < len(pool) else random.sample(pool, len(pool))
            option_order = {q["id"]: random.sample(range(len(q["options"])), len(q["options"])) for q in chosen}
            attempt = {"id": identifier(), "application_id": application_id, "candidate_id": user["id"], "job_id": job["id"],
                       "started_at": started, "deadline": started + timedelta(minutes=int(assessment.get("duration_minutes", 30))),
                       "question_ids": [q["id"] for q in chosen], "option_order": option_order,
                       "integrity": {"tab_hidden": 0, "window_blur": 0, "copy_attempt": 0, "paste_attempt": 0, "fullscreen_exit": 0, "away_ms": 0},
                       # The candidate agreed to camera monitoring before the timer started
                       "camera_consent": bool((payload or {}).get("camera_consent")), "snapshot_count": 0}
            db.assessment_attempts.insert_one(attempt)
        deadline = attempt["deadline"] if attempt["deadline"].tzinfo else attempt["deadline"].replace(tzinfo=timezone.utc)
        by_id = {q["id"]: q for q in assessment["questions"]}
        order = attempt.get("option_order") or {}
        questions = []
        for qid in attempt["question_ids"]:          # attempt order = this candidate's shuffled order
            q = by_id.get(qid)
            if not q:
                continue
            perm = order.get(qid) or list(range(len(q["options"])))
            questions.append({"id": qid, "question": q["question"], "options": [q["options"][i] for i in perm],
                              "topic": q.get("topic")})            # never send answers
        return {"attempt_id": attempt["id"], "deadline": deadline.isoformat(),
                "seconds_left": max(0, int((deadline - _now()).total_seconds())), "questions": questions}

    @router.post("/applications/{application_id}/assessment/replace")
    def replace_question(application_id: str, payload: dict, token: str):
        """The candidate left the test and came back: swap the question they were on for an unused one."""
        user = require_session(token)
        if user["role"] != "candidate":
            raise HTTPException(403, "Only the candidate's test can change questions.")
        application, job = get_application(user, application_id)
        attempt = latest_attempt(application_id)
        if not attempt or attempt.get("submitted_at"):
            raise HTTPException(409, "There is no test in progress.")
        old_id = str(payload.get("question_id") or "")
        ids = list(attempt.get("question_ids") or [])
        if old_id not in ids:
            raise HTTPException(404, "Question not found in this test.")
        pool = {q["id"]: q for q in (job.get("assessment") or {}).get("questions", [])}
        retired = list(attempt.get("retired_question_ids") or [])
        spares = [qid for qid in pool if qid not in ids and qid not in retired]
        order = dict(attempt.get("option_order") or {})
        if spares:
            new_id = random.choice(spares)
            ids[ids.index(old_id)] = new_id
            retired.append(old_id)
            replaced = True
        else:
            new_id = old_id                      # no spare question: at least reshuffle its answer options
            replaced = False
        q = pool[new_id]
        order[new_id] = random.sample(range(len(q["options"])), len(q["options"]))
        db.assessment_attempts.update_one({"id": attempt["id"]}, {"$set": {
            "question_ids": ids, "retired_question_ids": retired, "option_order": order}})
        perm = order[new_id]
        return {"replaced": replaced, "old_id": old_id,
                "question": {"id": new_id, "question": q["question"], "options": [q["options"][i] for i in perm], "topic": q.get("topic")}}

    @router.post("/applications/{application_id}/assessment/submit")
    def submit_assessment(application_id: str, payload: dict, token: str):
        user = require_session(token)
        if user["role"] != "candidate":
            raise HTTPException(403, "Only the candidate can submit this test.")
        application, job = get_application(user, application_id)
        attempt = latest_attempt(application_id)
        if not attempt:
            raise HTTPException(409, "Start the test first.")
        if attempt.get("submitted_at"):
            raise HTTPException(409, "You have already submitted this test.")
        assessment = job.get("assessment") or {}
        answers = payload.get("answers") or {}
        deadline = attempt["deadline"] if attempt["deadline"].tzinfo else attempt["deadline"].replace(tzinfo=timezone.utc)
        late = _now() > deadline + timedelta(seconds=30)   # small grace for network delay
        key = {q["id"]: q["answer_index"] for q in assessment.get("questions", []) if q["id"] in attempt["question_ids"]}
        order = attempt.get("option_order") or {}

        def original_option(qid, shown_index):
            """The candidate answers by the position they saw; convert it back to the original option."""
            try:
                shown_index = int(shown_index)
            except (TypeError, ValueError):
                return None
            perm = order.get(qid)
            if not perm:
                return shown_index
            return perm[shown_index] if 0 <= shown_index < len(perm) else None

        correct = 0 if late else sum(1 for qid, answer in key.items() if original_option(qid, answers.get(qid)) == answer)
        percentage = round(correct / len(key) * 100, 1) if key else 0
        passed = percentage >= float(assessment.get("pass_mark", 60))
        db.assessment_attempts.update_one({"id": attempt["id"]}, {"$set": {"submitted_at": _now(), "answers": {k: answers.get(k) for k in key},
            "correct": correct, "total": len(key), "score_percentage": percentage, "passed": passed, "late": late}})
        # Feed the official Technical Assessment weight used by the assessment/scoring screens
        maximum = ScoreWeights.model_validate(job.get("scoring_weights", DEFAULT_WEIGHTS)).technical_assessment
        version = db.technical_assessments.count_documents({"application_id": application_id}) + 1
        db.technical_assessments.insert_one({**normalized_stage(percentage, maximum), "id": identifier(), "application_id": application_id,
            "assessment_version": version, "source": "online_mcq_test", "recorded_by": "system", "created_at": utcnow()})
        audit(db, "online_assessment_submitted", user["id"], "application", application_id, {"score": percentage, "late": late})
        if job.get("recruiterId"):
            notify(job["recruiterId"], f"Test submitted: {job.get('title')}",
                   f"A candidate scored {percentage:g}% ({'passed' if passed else 'below pass mark'}).", application_id, email=False)
        return {"score": percentage, "correct": correct, "total": len(key), "passed": passed, "late": late}

    @router.post("/applications/{application_id}/assessment/event")
    def assessment_event(application_id: str, payload: dict, token: str):
        """Record a test-integrity event (left the tab, copy attempt, ...) while the test is in progress."""
        user = require_session(token)
        if user["role"] != "candidate":
            raise HTTPException(403, "Only the candidate's test can report events.")
        get_application(user, application_id)
        event = str(payload.get("type") or "")
        if event not in INTEGRITY_EVENTS:
            raise HTTPException(422, "Unknown event.")
        attempt = latest_attempt(application_id)
        if not attempt or attempt.get("submitted_at"):
            return {"recorded": False}
        try:
            away_ms = max(0, min(int(payload.get("duration_ms") or 0), 30 * 60 * 1000))
        except (TypeError, ValueError):
            away_ms = 0
        db.assessment_attempts.update_one({"id": attempt["id"]}, {"$inc": {f"integrity.{event}": 1, "integrity.away_ms": away_ms}})
        return {"recorded": True}

    @router.post("/applications/{application_id}/assessment/snapshot")
    async def assessment_snapshot(application_id: str, token: str, file: UploadFile = File(...), reason: str = Form("periodic")):
        """Store a small camera photo taken during the test (periodic, or when a check fails)."""
        user = require_session(token)
        if user["role"] != "candidate":
            raise HTTPException(403, "Only the candidate's test can send photos.")
        get_application(user, application_id)
        attempt = latest_attempt(application_id)
        if not attempt or attempt.get("submitted_at"):
            return {"stored": False}
        if int(attempt.get("snapshot_count", 0)) >= MAX_PROCTOR_SNAPSHOTS:
            return {"stored": False}
        content = await file.read(400 * 1024 + 1)
        if not content or len(content) > 400 * 1024:
            raise HTTPException(413, "The photo is too large.")
        from validation import verify_image_bytes
        verify_image_bytes(content, "image/jpeg")
        # Privacy: photos are encrypted (AES-256-GCM) and kept in the database, never on a public
        # URL; only the recruiter who owns the job can view them, and they expire automatically.
        from crypto_fields import encrypt_bytes
        reason = reason if reason in INTEGRITY_EVENTS | {"periodic", "start"} else "periodic"
        db.proctor_snapshots.insert_one({"id": identifier(), "application_id": application_id, "attempt_id": attempt["id"],
                                         "candidate_id": user["id"], "image": encrypt_bytes(content), "reason": reason,
                                         "created_at": _now(), "expires_at": _now() + timedelta(days=PROCTOR_RETENTION_DAYS)})
        db.assessment_attempts.update_one({"id": attempt["id"]}, {"$inc": {"snapshot_count": 1}})
        return {"stored": True}

    @router.get("/applications/{application_id}/assessment/snapshots")
    def assessment_snapshots(application_id: str, token: str):
        """Evidence photos for the recruiter who owns the job (newest first)."""
        user = require_session(token)
        if user["role"] != "recruiter":
            raise HTTPException(403, "Only the recruiter can view test photos.")
        get_application(user, application_id)
        import base64
        from crypto_fields import decrypt_bytes
        photos = []
        for item in db.proctor_snapshots.find({"application_id": application_id}).sort("created_at", -1).limit(MAX_PROCTOR_SNAPSHOTS):
            data = decrypt_bytes(item.get("image") or b"")
            if data:
                photos.append({"id": item["id"], "reason": item["reason"], "created_at": item["created_at"],
                               "image": "data:image/jpeg;base64," + base64.b64encode(bytes(data)).decode()})
        audit(db, "proctor_photos_viewed", user["id"], "application", application_id, {"count": len(photos)})
        return photos

    @router.post("/applications/{application_id}/offer/respond")
    def respond_offer(application_id: str, payload: dict, token: str):
        user = require_session(token)
        if user["role"] != "candidate":
            raise HTTPException(403, "Only the candidate can respond to an offer.")
        application, job = get_application(user, application_id)
        offer = application.get("offer")
        if not offer or offer.get("status") != "pending":
            raise HTTPException(409, "There is no pending offer.")
        accepted = bool(payload.get("accept"))
        offer = {**offer, "status": "accepted" if accepted else "declined", "responded_at": _now().isoformat()}
        db.applications.update_one({"id": application_id}, {"$set": {"offer": offer}})
        if accepted:
            hired = next((s for s in job_pipeline(job)["stages"] if stage_kind(s) == "hired"), None)
            if hired:
                move_to_stage(db.applications.find_one({"id": application_id}), job, hired, user["id"], "Offer accepted", notify_candidate=False)
        if job.get("recruiterId"):
            notify(job["recruiterId"], f"Offer {offer['status']}: {job.get('title')}",
                   f"The candidate has {offer['status']} your offer for {offer.get('position')}.", application_id)
        audit(db, "offer_responded", user["id"], "application", application_id, {"status": offer["status"]})
        return offer

    # -------------------------- Notifications ---------------------------------------------
    @router.get("/notifications")
    def list_notifications(token: str):
        user = require_session(token)
        items = [_clean(n) for n in db.notifications.find({"user_id": user["id"]}).sort("created_at", -1).limit(30)]
        return {"items": items, "unread": sum(1 for n in items if not n.get("read"))}

    @router.post("/notifications/read")
    def read_notifications(token: str):
        user = require_session(token)
        db.notifications.update_many({"user_id": user["id"], "read": False}, {"$set": {"read": True}})
        return {"ok": True}

    return router
