"""Fairness & funnel report for recruiters.

Answers: "Is our hiring process treating comparable groups of candidates consistently?"

TalentVerifyAI deliberately does NOT collect protected characteristics (gender, age, religion,
ethnicity, disability, marital status). The report therefore cannot measure discrimination on
those directly. It checks the groups it can see, which are also common *proxies* for bias:
location, education level and evidence access (verified GitHub, detailed work history).

Method: the "four-fifths (80 %) rule" used in employment-fairness auditing. A group whose
selection rate is below 80 % of the best group's rate is flagged for human review. Groups with
fewer than MIN_GROUP_SIZE applicants are shown but never flagged (too little data).
"""

import statistics

from fastapi import APIRouter, HTTPException

from database import db
from hiring_pipeline import REJECTED, WITHDRAWN, current_stage, job_pipeline, stage_kind

MIN_GROUP_SIZE = 5
FOUR_FIFTHS = 0.8
SCORE_BANDS = [(0, 40, "0–39"), (40, 55, "40–54"), (55, 70, "55–69"), (70, 85, "70–84"), (85, 101, "85–100")]


def education_level(entries):
    text = " ".join(str(e.get("qualification") or e.get("degree") or e.get("title") or e) if isinstance(e, dict) else str(e)
                    for e in entries or []).casefold()
    if not text.strip():
        return "Not provided"
    if any(k in text for k in ("phd", "doctor", "msc", "m.sc", "master", "mba", "mphil", "postgraduate", "pgd")):
        return "Postgraduate"
    if any(k in text for k in ("bsc", "b.sc", "bachelor", "beng", "b.eng", "ba ", "b.a", "bba", "bit", "degree", "undergraduate")):
        return "Bachelor's"
    if any(k in text for k in ("hnd", "diploma", "certificate", "nvq")):
        return "Diploma / Certificate"
    return "Other"


def location_group(value):
    city = str(value or "").split(",")[0].strip().title()
    return city or "Not provided"


def progressed(stage, stages):
    """True when the candidate moved past initial screening (or was offered / hired)."""
    if stage in (REJECTED, WITHDRAWN) or stage not in stages:
        return False
    screen_index = next((i for i, s in enumerate(stages) if stage_kind(s) == "screening"), 0)
    return stages.index(stage) > screen_index


def furthest_stage_index(application, stage, stages):
    """Index of the furthest pipeline stage reached. Rejected candidates keep the stage they
    reached before rejection (from stageHistory), so the funnel still counts them."""
    reached = [stages.index(h.get("stage")) for h in application.get("stageHistory") or [] if h.get("stage") in stages]
    if stage in stages:
        reached.append(stages.index(stage))
    return max(reached) if reached else 0


def candidate_facts(application):
    uid = application["userId"]
    user = db.users.find_one({"id": uid}, {"location": 1, "experience": 1}) or {}
    candidate = db.candidates.find_one({"user_id": uid}) or db.candidates.find_one({"id": uid}) or {}
    education = list(db.candidate_education.find({"candidate_id": uid})) or candidate.get("education") or []
    experience = list(db.candidate_experience.find({"candidate_id": uid})) or candidate.get("experience") or []
    github = db.candidate_github.find_one({"candidate_id": uid}, {"verification_status": 1}) or {}
    return {
        "Location": location_group(user.get("location") or (candidate.get("personal_info") or {}).get("location")),
        "Education level": education_level(education),
        "Verified GitHub": "Yes" if application.get("githubEvidence") or github.get("verification_status") == "verified" else "No",
        "Detailed work history": "Yes" if experience else "No",
    }


def group_table(rows, dimension, max_groups=6):
    groups = {}
    for row in rows:
        groups.setdefault(row["facts"][dimension], []).append(row)
    # Keep the largest groups; merge the rest into "Other" so the table stays readable
    ordered = sorted(groups.items(), key=lambda kv: -len(kv[1]))
    if len(ordered) > max_groups:
        merged = [r for _, members in ordered[max_groups - 1:] for r in members]
        ordered = ordered[:max_groups - 1] + [("Other", merged)]
    table = []
    for name, members in ordered:
        n = len(members)
        selected = sum(1 for r in members if r["progressed"])
        scores = [r["score"] for r in members]
        table.append({"group": name, "applicants": n, "progressed": selected,
                      "selection_rate": round(selected / n * 100, 1) if n else 0,
                      "average_score": round(statistics.mean(scores), 1) if scores else 0,
                      "enough_data": n >= MIN_GROUP_SIZE})
    eligible = [g for g in table if g["enough_data"]]
    best = max((g["selection_rate"] for g in eligible), default=0)
    for g in table:
        g["impact_ratio"] = round(g["selection_rate"] / best, 2) if best and g["enough_data"] else None
        g["flag"] = bool(g["impact_ratio"] is not None and g["impact_ratio"] < FOUR_FIFTHS)
    return table


def build_report(jobs):
    job_ids = [j["id"] for j in jobs]
    jobs_by_id = {j["id"]: j for j in jobs}
    rows = []
    for application in db.applications.find({"jobId": {"$in": job_ids}, "status": {"$nin": [WITHDRAWN, "Application Withdrawn"]}}):
        job = jobs_by_id[application["jobId"]]
        stages = job_pipeline(job)["stages"]
        stage = current_stage(application, job)
        rows.append({"score": float(application.get("score") or 0), "stage": stage,
                     # selected = ever moved past screening, even if rejected at a later round
                     "progressed": progressed(stages[furthest_stage_index(application, stage, stages)], stages) if stage != WITHDRAWN else False,
                     "rejected": stage == REJECTED,
                     "furthest": furthest_stage_index(application, stage, stages),
                     "facts": candidate_facts(application), "stages": stages})

    total = len(rows)
    scores = [r["score"] for r in rows]
    # Funnel uses the first job's stages for a single job, or generic stage kinds for "all jobs"
    single = len(jobs) == 1
    funnel = []
    if single and rows:
        stages = rows[0]["stages"]
        for index, stage in enumerate(stages):
            reached = sum(1 for r in rows if r["furthest"] >= index)
            funnel.append({"stage": stage, "reached": reached, "rate": round(reached / total * 100, 1) if total else 0})
    elif rows:
        for kind, label in (("applied", "Applied"), ("assessment", "Assessment"), ("interview", "Interview"), ("offer", "Offer"), ("hired", "Hired")):
            reached = 0
            for r in rows:
                kinds = [stage_kind(s) for s in r["stages"]]
                if kind in kinds and r["furthest"] >= kinds.index(kind):
                    reached += 1
            funnel.append({"stage": label, "reached": reached, "rate": round(reached / total * 100, 1) if total else 0})

    # Consistency: rejected candidates who scored higher than the lowest-scoring progressed candidate
    progressed_scores = [r["score"] for r in rows if r["progressed"]]
    lowest_progressed = min(progressed_scores) if progressed_scores else None
    inversions = sum(1 for r in rows if r["rejected"] and lowest_progressed is not None and r["score"] > lowest_progressed)

    dimensions = ["Location", "Education level", "Verified GitHub", "Detailed work history"]
    groups = {d: group_table(rows, d) for d in dimensions}
    flags = [f"{d}: '{g['group']}' selection rate is {g['selection_rate']}% ({int(g['impact_ratio'] * 100)}% of the highest group)"
             for d in dimensions for g in groups[d] if g["flag"]]
    overrides = db.score_overrides.count_documents({"application_id": {"$in": [a["id"] for a in db.applications.find({"jobId": {"$in": job_ids}}, {"id": 1})]}})

    return {
        "summary": {"applicants": total, "progressed": sum(1 for r in rows if r["progressed"]),
                    "rejected": sum(1 for r in rows if r["rejected"]),
                    "average_score": round(statistics.mean(scores), 1) if scores else 0,
                    "median_score": round(statistics.median(scores), 1) if scores else 0,
                    "score_overrides": overrides, "inconsistent_rejections": inversions},
        "score_distribution": [{"band": label, "count": sum(1 for s in scores if low <= s < high)} for low, high, label in SCORE_BANDS],
        "funnel": funnel,
        "groups": groups,
        "flags": flags,
        "method": {
            "rule": "Four-fifths (80%) rule: a group whose selection rate is below 80% of the highest group's rate is flagged for review.",
            "selection": "Selected = moved past screening (assessment, interview, offer or hired), including candidates rejected at a later round.",
            "minimum_group_size": MIN_GROUP_SIZE,
            "limits": "Protected characteristics (gender, age, religion, ethnicity, disability) are not collected, so they cannot be measured directly. Location and education can act as proxies for them. A flag means 'review the decisions', not proof of bias.",
        },
    }


def build_fairness_router(require_session):
    router = APIRouter(prefix="/api")

    @router.get("/fairness-report")
    def fairness_report(token: str, job_id: str = "all"):
        user = require_session(token)
        if user.get("role") != "recruiter":
            raise HTTPException(403, "Only recruiters can view fairness reports.")
        query = {"recruiterId": user["id"]} if job_id == "all" else {"recruiterId": user["id"], "id": job_id}
        jobs = list(db.jobs.find(query))
        if not jobs:
            raise HTTPException(404, "Job not found.")
        report = build_report(jobs)
        report["scope"] = "All your jobs" if job_id == "all" else jobs[0].get("title")
        return report

    return router
