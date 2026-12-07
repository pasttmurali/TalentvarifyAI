# 01. Project Proposal and Scope

## 1.1 Project title
**Talquev: AI-Assisted, Evidence-Based Recruitment Platform** (earlier working name: TalentVerifyAI)

## 1.2 Problem statement
Recruiters receive large numbers of CVs that are hard to compare fairly:
- **Unverified claims.** CVs list skills and projects that are rarely checked.
- **Slow, manual screening.** Shortlisting takes days and depends on the reviewer.
- **Bias and inconsistency.** Different reviewers score the same candidate differently.
- **Cheating in online tests.** Unsupervised MCQ tests are easy to cheat on (phone, another person, searching answers).
- **Little feedback for candidates.** Candidates rarely learn why they were rejected or how to improve.

## 1.3 Aim
Build a web platform that **scores candidates against a job using verified evidence** (CV, GitHub, LinkedIn, portfolio, an online test and a structured interview), **manages the whole hiring pipeline**, and **proctors online tests with AI**, while staying transparent and fair.

## 1.4 Objectives
1. Extract structured data from a CV (PDF or DOCX) with AI and let the candidate confirm it.
2. Verify evidence from GitHub, LinkedIn and portfolio links.
3. Compute an explainable, weighted **match score** for every application.
4. Give recruiters a configurable **hiring pipeline**: Applied → Screening → Online Assessment → Technical Interview → HR Interview → Offer → Hired.
5. Provide **AI-generated online tests** with camera proctoring and anti-cheating rules.
6. Let companies **share job links and a careers page** on their own websites and social media.
7. Protect personal data: encryption, role-based access, audit logs and account deletion.

## 1.5 Scope
**In scope**
- **Candidate portal:** profile, CV upload, job search, apply, track progress, take tests, respond to offers.
- **Recruiter portal:** post jobs, rank applicants, pipeline board, test builder, interviews, decisions, share links.
- **Admin panel:** users, security events, fairness report.
- **Public site:** landing page, job listings, shared job and careers pages, contact.
- **Notifications and email:** in-app notifications and email through Brevo.
- **Assistant:** an AI chat assistant ("Ask Talquev AI").

**Out of scope (future work)**
- Payment and subscription billing.
- Native mobile apps (the web app is responsive).
- Video interview recording and analysis.
- Integration with external ATS or HR systems.

## 1.6 Stakeholders
| Stakeholder | Interest |
|---|---|
| Candidates | Fair evaluation, feedback, easy applying |
| Recruiters / companies | Fast, reliable shortlisting, cheating-resistant tests |
| System administrator | Security, monitoring, user management |
| Supervisor / lecturer | Academic quality, methodology, validation |
| Developer (student) | Delivery of the system and documentation |

## 1.7 Feasibility
- **Technical:** Proven, free-tier-friendly stack: React, FastAPI, MongoDB Atlas, Google Gemini, MediaPipe, Vercel and Render.
- **Economic:** Development and hosting run on free tiers. Domain cost is about USD 10 per year.
- **Operational:** Browser-based, so nothing needs to be installed. Works on desktop and mobile.
- **Legal and ethical:**
  - Camera monitoring needs explicit consent.
  - Photos are encrypted and deleted after 90 days.
  - Sensitive attributes (gender, date of birth, marital status, photo) are excluded from AI scoring.
