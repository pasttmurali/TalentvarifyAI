# 02. RAD Methodology and Project Plan

## 2.1 Why RAD?
Rapid Application Development was chosen because:
- **Requirements changed often.** Recruiter and candidate feedback after each demo added features: share links, proctoring and per-job application numbers.
- **Working prototypes help.** Users could judge prototypes more easily than written specifications.
- **Time was fixed.** An academic timeline favours short iterations over one long build.
- **The stack supports rapid building.** React components, FastAPI routes and MongoDB's flexible schema made rapid change cheap.

## 2.2 RAD phases

```mermaid
flowchart LR
    A[1. Requirements Planning] --> B[2. User Design]
    B <--> C[3. Rapid Construction]
    C --> D[4. Cutover]
    B -. prototype .-> U((Users / Supervisor))
    U -. feedback .-> B
    C -. demo .-> U
```

| Phase | Activities | Outputs |
|---|---|---|
| **1. Requirements Planning** | Problem analysis, stakeholder discussion, scope, feasibility | Proposal (01), SRS (03), use cases (04) |
| **2. User Design** | UI prototypes, architecture, data model, user feedback sessions | Architecture (05), ER (06), design diagrams (07), prototype log (08) |
| **3. Rapid Construction** | Build in iterations, automated tests, demo after each iteration | Source code, tests (09), release notes |
| **4. Cutover** | Deployment, domain, data migration, user training | Deployment plan (10), user manual (11) |

User Design and Construction were **repeated in cycles**: build, demo, collect feedback, refine.

## 2.3 Iteration plan (timeboxes)

```mermaid
gantt
    title Talquev RAD timeline
    dateFormat  YYYY-MM-DD
    section Requirements Planning
    Problem analysis and SRS          :done, r1, 2026-08-01, 14d
    section Iteration 1: Core
    Auth, profiles, jobs, apply       :done, i1, 2026-08-15, 21d
    section Iteration 2: AI evaluation
    CV extraction, match scoring      :done, i2, 2026-09-05, 21d
    Evidence (GitHub/LinkedIn)        :done, i2b, 2026-09-20, 14d
    section Iteration 3: Hiring pipeline
    Pipeline, interviews, offers      :done, i3, 2026-10-04, 21d
    section Iteration 4: Assessment
    Online test and proctoring        :done, i4, 2026-10-25, 21d
    section Iteration 5: Launch
    Domain, email, share links        :done, i5, 2026-11-15, 21d
    section Cutover
    Production, validation, docs      :active, c1, 2026-12-01, 21d
```

> The dates are indicative. Replace them with your actual project dates.

## 2.4 Iteration contents
| Iteration | Features delivered | Feedback that shaped the next iteration |
|---|---|---|
| 1. Core | Email, OTP and Google login; candidate and recruiter roles; job CRUD; apply | "Show why my score is low": led to explainable scoring |
| 2. AI evaluation | Gemini CV extraction, weighted match score, GitHub/LinkedIn/portfolio evidence | "Recruiters need a process, not just a score": led to the pipeline |
| 3. Hiring pipeline | Kanban stages, interview scheduling (Jitsi), decisions, offers, notifications | "Online tests are easy to cheat on": led to proctoring |
| 4. Assessment | AI question generation, randomised tests, camera proctoring, evidence photos | "Companies want to post on their own sites": led to share links |
| 5. Launch | talquev.com domain, Brevo email, share links, careers page, application numbers, UI polish | Lecturer and user validation |

## 2.5 Roles
| Role | Person | Responsibility |
|---|---|---|
| Developer / analyst | Student | Requirements, design, coding, testing, deployment |
| Supervisor | Lecturer | Reviews, guidance, validation |
| User representatives | Sample candidates and recruiters | Prototype feedback, acceptance testing |

## 2.6 Tools
| Purpose | Tool |
|---|---|
| Source control | Git, GitHub (`main` and `prod` branches) |
| Code editor | VS Code |
| AI-assisted development | Claude Code |
| Frontend hosting | Vercel |
| Backend hosting | Render |
| Database | MongoDB Atlas |
| Email | Brevo (SMTP and API), Namecheap email forwarding |
| Diagrams | Mermaid |
