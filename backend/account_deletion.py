"""Permanent account deletion ("right to erasure").

Deletes the user and every record that belongs to them:
  * candidate: profile, CV documents, skills/experience/education/projects/certifications/languages,
    GitHub / LinkedIn / portfolio evidence, analysis runs, scores, all their applications and
    everything recorded for those applications (evaluations, interviews, tests, schedules,
    overrides, decisions, notifications), uploaded photo.
  * recruiter: recruiter profile, all their jobs, every application to those jobs and everything
    recorded for them, job images. Candidates who applied are told the job was closed.
  * both: sessions, notifications, OTP challenges, LinkedIn OAuth states, feedback sent with their
    email, audit-log entries about them.
"""

from pathlib import Path

from domain import reset_candidate_profile
from storage import delete_remote_images

APPLICATION_CHILD_COLLECTIONS = (
    "ai_evaluations", "interviews", "technical_assessments", "score_overrides", "final_decisions",
    "assessment_attempts", "interview_schedules", "notifications", "proctor_snapshots",
)


def _delete(db, name, query):
    return db[name].delete_many(query).deleted_count


def _delete_applications(db, application_ids, counts):
    if not application_ids:
        return
    for name in APPLICATION_CHILD_COLLECTIONS:
        counts[name] = counts.get(name, 0) + _delete(db, name, {"application_id": {"$in": application_ids}})
    counts["analysis_runs"] = counts.get("analysis_runs", 0) + _delete(db, "analysis_runs", {"application_id": {"$in": application_ids}})
    counts["applications"] = counts.get("applications", 0) + _delete(db, "applications", {"id": {"$in": application_ids}})


def _remove_uploads(uploads_dir, user_id, urls):
    """Delete the user's uploaded files. Only plain file names inside the uploads folder are touched."""
    removed = 0
    folder = Path(uploads_dir).resolve()
    names = {Path(str(url)).name for url in urls if str(url or "").startswith("/uploads/")}
    names |= {p.name for prefix in (f"profile-{user_id}-", f"job-{user_id}-") for p in folder.glob(f"{prefix}*")}
    for name in names:
        path = (folder / name).resolve()
        if path.parent == folder and path.is_file():
            try:
                path.unlink()
                removed += 1
            except OSError:
                pass
    return removed


def delete_account(db, user, uploads_dir, notify=None):
    """Permanently delete `user` and all their data. Returns a dict of deleted record counts."""
    user_id, email = user["id"], str(user.get("email") or "").lower()
    counts = {}
    upload_urls = [user.get("profilePhotoUrl")]

    if user.get("role") == "recruiter":
        jobs = list(db.jobs.find({"recruiterId": user_id}, {"id": 1, "title": 1, "imageUrl": 1}))
        job_ids = [job["id"] for job in jobs]
        upload_urls += [job.get("imageUrl") for job in jobs]
        applications = list(db.applications.find({"jobId": {"$in": job_ids}}, {"id": 1, "userId": 1, "jobId": 1}))
        if notify:   # tell applicants their application closed, before their records disappear
            titles = {job["id"]: job.get("title") or "a job" for job in jobs}
            for application in applications:
                try:
                    notify(application["userId"], "Job closed", f"The job \"{titles.get(application['jobId'])}\" you applied for is no longer available.", None, False)
                except Exception:
                    pass
        _delete_applications(db, [a["id"] for a in applications], counts)
        counts["job_requirements"] = _delete(db, "job_requirements", {"job_id": {"$in": job_ids}})
        counts["jobs"] = _delete(db, "jobs", {"recruiterId": user_id})
        counts["recruiters"] = _delete(db, "recruiters", {"$or": [{"user_id": user_id}, {"id": user_id}]})
    else:
        applications = [a["id"] for a in db.applications.find({"userId": user_id}, {"id": 1})]
        _delete_applications(db, applications, counts)
        reset_candidate_profile(db, user_id)           # skills, CV, evidence, analysis runs, scores …
        counts["candidate_profiles"] = _delete(db, "candidate_profiles", {"$or": [{"id": user_id}, {"user_id": user_id}]})
        counts["candidates"] = _delete(db, "candidates", {"$or": [{"id": user_id}, {"user_id": user_id}]})
        for name in ("candidate_skills", "candidate_experience", "candidate_education", "candidate_projects",
                     "candidate_certifications", "candidate_languages", "cv_documents", "candidate_github",
                     "github_evidence_snapshots", "linkedin_evidence_snapshots", "portfolio_evidence_snapshots",
                     "analysis_runs", "candidate_scores", "candidate_job_matches", "assessment_attempts", "interview_schedules"):
            counts[name] = counts.get(name, 0) + _delete(db, name, {"candidate_id": user_id})

    counts["notifications"] = counts.get("notifications", 0) + _delete(db, "notifications", {"user_id": user_id})
    counts["linkedin_oauth_states"] = _delete(db, "linkedin_oauth_states", {"$or": [{"candidate_id": user_id}, {"user_id": user_id}]})
    if email:
        counts["email_otp_challenges"] = _delete(db, "email_otp_challenges", {"email": email})
        counts["feedback"] = _delete(db, "feedback", {"email": email})
    counts["audit_logs"] = _delete(db, "audit_logs", {"$or": [{"actor_id": user_id}, {"entity_id": user_id}]})
    counts["uploaded_files"] = _remove_uploads(uploads_dir, user_id, upload_urls) + delete_remote_images(upload_urls)
    counts["sessions"] = _delete(db, "sessions", {"userId": user_id})
    counts["users"] = _delete(db, "users", {"id": user_id})
    return {key: value for key, value in counts.items() if value}
