# 06. ER Diagram, Database Collections and Data Dictionary

**Database:** MongoDB Atlas, database name `talentverify`.

MongoDB is a document database. Each **collection** below acts as an entity, and relationships are kept through ID fields such as `user_id`, `job_id` and `application_id` (manual references, not joins).

## 6.1 ER diagram (core entities)

```mermaid
erDiagram
    USERS ||--o| CANDIDATES : "has profile (candidate)"
    USERS ||--o| RECRUITERS : "has profile (recruiter)"
    USERS ||--o{ SESSIONS : "signs in"
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ JOBS : "posts (recruiter)"
    USERS ||--o{ APPLICATIONS : "submits (candidate)"
    USERS ||--o{ CV_DOCUMENTS : uploads
    USERS ||--o{ CANDIDATE_SKILLS : has
    USERS ||--o{ CANDIDATE_EXPERIENCE : has
    USERS ||--o{ CANDIDATE_EDUCATION : has
    USERS ||--o{ CANDIDATE_PROJECTS : has
    USERS ||--o{ CANDIDATE_CERTIFICATIONS : has
    USERS ||--o| CANDIDATE_GITHUB : "links"
    USERS ||--o{ GITHUB_EVIDENCE_SNAPSHOTS : "verified by"
    JOBS ||--o| JOB_REQUIREMENTS : defines
    JOBS ||--o{ APPLICATIONS : receives
    APPLICATIONS ||--o{ AI_EVALUATIONS : "scored by"
    APPLICATIONS ||--o{ ASSESSMENT_ATTEMPTS : "takes test"
    ASSESSMENT_ATTEMPTS ||--o{ PROCTOR_SNAPSHOTS : "evidence photos"
    APPLICATIONS ||--o{ TECHNICAL_ASSESSMENTS : "test score"
    APPLICATIONS ||--o{ INTERVIEW_SCHEDULES : schedules
    APPLICATIONS ||--o{ INTERVIEWS : "interview scores"
    APPLICATIONS ||--o{ SCORE_OVERRIDES : "manual changes"
    APPLICATIONS ||--o| FINAL_DECISIONS : "decision"
    APPLICATIONS ||--o{ NOTIFICATIONS : "about"

    USERS {
        string id PK
        string email UK
        string role "candidate | recruiter | admin"
        string name
        string passwordHash
        string authProvider
        string company
        bool photoVisibleToRecruiters
    }
    JOBS {
        string id PK
        string code UK "J001"
        string recruiterId FK
        string title
        string company
        string location
        string type
        int experience
        string skills
        object scoring_weights
        object assessment "questions, duration, pass mark"
        string createdAt
    }
    APPLICATIONS {
        string id PK
        string ref UK "J001-C0001"
        string jobId FK
        string userId FK
        string status
        string pipelineStage
        float score
        object candidateSnapshot
        object enterpriseEvaluation
        object offer
        string appliedAt
    }
    ASSESSMENT_ATTEMPTS {
        string id PK
        string application_id FK
        string candidate_id FK
        datetime started_at
        datetime deadline
        array question_ids
        array retired_question_ids
        object option_order
        object integrity
        float score_percentage
        bool passed
    }
    PROCTOR_SNAPSHOTS {
        string id PK
        string attempt_id FK
        string application_id FK
        binary image "AES-256-GCM"
        string reason
        datetime expires_at "TTL 90 days"
    }
    AI_EVALUATIONS {
        string id PK
        string application_id FK
        string job_id FK
        object scores
        float pre_interview_score
        string model
    }
    INTERVIEW_SCHEDULES {
        string id PK
        string application_id FK
        string stage
        datetime scheduled_at
        string meeting_link
        string status
    }
    NOTIFICATIONS {
        string id PK
        string user_id FK
        string application_id FK
        string title
        string body
        bool read
    }
    SESSIONS {
        string tokenHash PK
        string userId FK
        datetime expiresAt
    }
    CANDIDATES {
        string id PK
        string user_id FK
        object personal_info
        array technical_skills
        float profile_score
    }
    RECRUITERS {
        string id PK
        string user_id FK
        object company_details
    }
```

## 6.2 All database collections

### A. Users and access
| Collection | Purpose | Key fields |
|---|---|---|
| `users` | All accounts (candidate, recruiter, admin) | `id`, `email`, `role`, `name`, `passwordHash`, `authProvider`, `googleSubject`, `company`, `photoVisibleToRecruiters`, `failedLogins` |
| `sessions` | Login sessions (hashed tokens) | `tokenHash`, `userId`, `createdAt`, `lastSeenAt`, `expiresAt`, `ip`, `userAgent` |
| `email_otp_challenges` | One-time codes for sign-up, login and reset | `email`, `purpose`, `createdAt` (auto-expires) |
| `linkedin_oauth_states` | Temporary LinkedIn OAuth state (10-minute TTL) | `created_at` |
| `recruiters` | Recruiter company profile | `user_id`, `company_details`, `personal_info` |

### B. Candidate profile (normalised from the CV)
| Collection | Purpose | Key fields |
|---|---|---|
| `candidates` | Full candidate profile document | `user_id`, `personal_info`, `technical_skills`, `education`, `experience`, `projects`, `profile_score`, `score_breakdown` |
| `candidate_profiles` | Editable profile sections | `user_id`, `personal_info`, `social_links`, `career_preferences` |
| `cv_documents` | Uploaded CV files and AI parse result | `candidate_id`, `file_name`, `content`, `parsing_status`, `raw_gemini_result` |
| `candidate_skills` | One row per skill | `candidate_id`, `skill`, `normalized_skill`, `kind`, `confidence`, `source`, `verified_by_recruiter` |
| `candidate_experience` | Work history | `candidate_id`, `company`, `position`, `start_date`, `end_date`, `duration_months` |
| `candidate_education` | Education | `candidate_id`, `institution`, `qualification`, `field`, `grade` |
| `candidate_projects` | Projects | `candidate_id`, `name`, `technologies`, `github_url`, `demo_url` |
| `candidate_certifications` | Certificates | `candidate_id`, `name`, `issuer`, `credential_url` |
| `candidate_languages` | Spoken and written languages | `candidate_id`, `language`, `level` |

### C. Evidence verification
| Collection | Purpose | Key fields |
|---|---|---|
| `candidate_github` | Latest GitHub link and status | `candidate_id`, `username`, `verification_status`, `detected_skills` |
| `github_evidence_snapshots` | Point-in-time GitHub analysis | `candidate_id`, `repositories`, `github_score`, `scanned_at` |
| `linkedin_evidence_snapshots` | LinkedIn verification results | `candidate_id`, `verified_at` |
| `portfolio_evidence_snapshots` | Portfolio website checks | `candidate_id`, `verified_at` |

### D. Jobs and applications
| Collection | Purpose | Key fields |
|---|---|---|
| `jobs` | Job posts with test and scoring settings | `id`, `code` (J001), `recruiterId`, `title`, `skills`, `scoring_weights`, `assessment` |
| `job_requirements` | Structured requirements for matching | `job_id`, `required_skills`, `preferred_skills`, `minimum_experience_years` |
| `applications` | One per candidate per job | `id`, `ref` (J001-C0001), `jobId`, `userId`, `status`, `pipelineStage`, `score`, `candidateSnapshot`, `offer` |
| `ai_evaluations` | Versioned AI scoring results | `application_id`, `scores`, `pre_interview_score`, `model`, `evaluation_version` |
| `counters` | Sequence numbers for job codes and per-job application numbers | `_id` (`job_code`, `application_ref:<jobId>`), `seq` |

### E. Hiring pipeline and assessment
| Collection | Purpose | Key fields |
|---|---|---|
| `assessment_attempts` | A candidate's online test attempt | `application_id`, `question_ids`, `retired_question_ids`, `option_order`, `deadline`, `integrity`, `score_percentage`, `passed` |
| `proctor_snapshots` | Encrypted evidence photos (TTL 90 days) | `attempt_id`, `image`, `reason`, `expires_at` |
| `technical_assessments` | Normalised test score fed into the final score | `application_id`, `raw_score`, `normalized_percentage`, `weighted_score`, `source` |
| `interview_schedules` | Interview bookings and reminders | `application_id`, `stage`, `scheduled_at`, `meeting_link`, `reminder_15_sent` |
| `interviews` | Structured interview marks | `application_id`, scores per criterion |
| `score_overrides` | Recruiter manual score changes (with reason) | `application_id`, `category`, `score`, `reason` |
| `final_decisions` | Final hire or reject decision | `application_id`, `decision`, `reason` |
| `notifications` | In-app notifications | `user_id`, `application_id`, `title`, `body`, `read` |

### F. Security, audit and feedback
| Collection | Purpose | Key fields |
|---|---|---|
| `audit_logs` | Who did what (deletions, overrides, photo views) | `action`, `actor_id`, `entity_type`, `entity_id`, `details`, `created_at` |
| `access_logs` | API request log | `path`, `method`, `status`, `duration_ms`, `ip`, `user_id` |
| `security_events` | Blocked or suspicious requests | `type`, `reason`, `ip`, `path`, `user_agent` |
| `blocked_ips` | IPs blocked after abuse | `ip`, `until` |
| `rate_limits` | Request counters per key and time window | `key`, `count`, `window` |
| `feedback` | User feedback messages | `user_id`, `message`, `created_at` |

## 6.3 Relationship summary
- A **recruiter** (user) posts many **jobs**. A job has many **applications**.
- A **candidate** (user) has one profile and many skills, experience, education, project and certification rows, and many applications.
- An **application** has many AI evaluations, one test attempt (with many proctor photos), many interview schedules, score overrides and notifications, and one final decision.
- Deleting a job deletes its applications and their child records. Deleting a rejected application deletes its child records (cascade done in code).

## 6.4 Indexes and retention (examples)
- Unique: `users.email`, `jobs.id`, `applications.id`, `sessions.tokenHash`.
- TTL (auto-delete): `proctor_snapshots.expires_at` after 90 days; `linkedin_oauth_states.created_at` after 600 s; `email_otp_challenges` short expiry.
- Lookup: `notifications(user_id, created_at)`, `audit_logs(entity_type, entity_id, created_at)`.
