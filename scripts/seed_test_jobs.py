"""Create the twelve professional-image jobs used by the local recruiter demo."""

import json
import sys
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from database import db  # noqa: E402


WEIGHTS = {
    "technical_skills": 20, "experience": 15, "projects": 10,
    "education": 5, "certifications": 5, "github_evidence": 5,
    "job_relevance": 10, "technical_assessment": 15,
    "structured_interview": 15,
}

JOBS = [
    ("full-stack", "Full Stack Developer", "Colombo", "Full-time", 3, "React, TypeScript, Node.js, PostgreSQL, REST API, Docker", "Build reliable customer-facing products across modern frontend and backend services."),
    ("ai-ml", "AI / ML Engineer", "Remote", "Full-time", 2, "Python, Machine Learning, TensorFlow, NLP, FastAPI, SQL", "Develop, evaluate, and deploy intelligent matching and document-analysis models."),
    ("qa-automation", "QA Automation Engineer", "Kandy", "Full-time", 2, "Playwright, Selenium, JavaScript, API Testing, SQL, CI/CD", "Own automated quality coverage for web applications, APIs, and release pipelines."),
    ("devops", "DevOps Engineer", "Colombo", "Full-time", 3, "AWS, Docker, Kubernetes, Terraform, Linux, CI/CD", "Operate cloud infrastructure and improve deployment reliability, security, and observability."),
    ("data-analyst", "Data Analyst", "Colombo", "Full-time", 2, "SQL, Python, Power BI, Excel, Statistics, Data Visualization", "Turn operational data into trusted dashboards and actionable business insights."),
    ("ui-ux", "UI / UX Designer", "Hybrid", "Full-time", 2, "Figma, User Research, Prototyping, Design Systems, Accessibility", "Design intuitive product experiences grounded in research and measurable outcomes."),
    ("cybersecurity", "Cybersecurity Analyst", "Colombo", "Full-time", 3, "SIEM, Network Security, Incident Response, Linux, Risk Assessment", "Monitor threats, investigate incidents, and strengthen application and infrastructure security."),
    ("mobile-developer", "Mobile App Developer", "Remote", "Full-time", 2, "Flutter, Dart, Android, iOS, REST API, Firebase", "Build polished cross-platform mobile experiences with reliable offline and API integration."),
    ("product-manager", "Technical Product Manager", "Colombo", "Full-time", 4, "Product Strategy, Agile, Analytics, Roadmapping, Stakeholder Management", "Lead product discovery and delivery across design, engineering, and business teams."),
    ("cloud-engineer", "Cloud Engineer", "Remote", "Contract", 3, "AWS, Azure, Networking, Terraform, Kubernetes, Monitoring", "Design secure, scalable cloud platforms and automate infrastructure operations."),
    ("backend-engineer", "Backend Engineer", "Colombo", "Full-time", 3, "Python, FastAPI, PostgreSQL, Redis, APIs, Microservices", "Build secure APIs and data services that support high-volume product workflows."),
    ("business-analyst", "Business Analyst", "Galle", "Full-time", 2, "Requirements Analysis, BPMN, SQL, Documentation, Stakeholder Management", "Translate business needs into clear requirements, processes, and delivery outcomes."),
]


def main():
    recruiters = list(db.users.find({"role": "recruiter"}, {"_id": 0, "id": 1, "company": 1}))
    active = []
    for recruiter in recruiters:
        session = db.sessions.find_one({"userId": recruiter["id"]}, sort=[("createdAt", -1)])
        if session:
            active.append((recruiter, session["token"]))
    if len(active) != 1:
        raise SystemExit(f"Expected exactly one logged-in recruiter, found {len(active)}.")

    recruiter, token = active[0]
    created = 0
    skipped = 0
    for key, title, location, job_type, experience, skills, description in JOBS:
        if db.jobs.find_one({"recruiterId": recruiter["id"], "test_seed_key": key}):
            skipped += 1
            continue
        data = {
            "test_seed_key": key,
            "title": title,
            "company": recruiter.get("company") or "TalentVerifyAI",
            "location": location,
            "type": job_type,
            "experience": experience,
            "skills": skills,
            "description": description,
            "imageUrl": f"/uploads/test-job-{key}.png",
            "scoring_weights": WEIGHTS,
        }
        request = Request(
            f"http://127.0.0.1:8000/api/jobs?token={quote(token)}",
            data=json.dumps({"data": data}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urlopen(request, timeout=20) as response:
            if response.status != 201:
                raise RuntimeError(f"Creating {title} returned HTTP {response.status}")
        created += 1
    print(f"Created {created} jobs; skipped {skipped} existing jobs.")


if __name__ == "__main__":
    main()
