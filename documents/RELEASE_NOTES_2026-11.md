# Release Notes: November 2026

> Later changes: see [RELEASE_NOTES_2026-12.md](RELEASE_NOTES_2026-12.md).

This release adds a new look, new public pages, an AI assistant, security fixes, one official
scoring system and a full hiring pipeline. Details of the pipeline are in
[HIRING_PIPELINE.md](HIRING_PIPELINE.md).

## 1. Design and interaction
- **Ocean Calm theme.** Tailwind colour scales are remapped in `frontend/tailwind.config.js`:
  `blue` = ocean, `indigo` = lagoon, `slate` = deep-sea neutrals. The base colours are
  `#E8F4F8 #A6D8E7 #3A9CC4 #145C82 #0A2E44`, and they are also exposed as CSS variables
  `--ocean-calm-1…5`. Font: Plus Jakarta Sans.
- **App-wide interaction layer.** Defined in `frontend/src/index.css` and
  `frontend/src/interactions.js`: press feedback, gradient primary buttons, card hover with
  cursor spotlight, focus rings, click ripple, scroll progress bar, back-to-top button, scroll
  reveal, and modal/page animations. All effects respect "reduce motion".
- **Splash screen.** Now uses the current logo (`public/talentverify-logo.png`).
- **Header.** Pill navigation, user avatar chip and notification bell.

## 2. Public landing page
- Floating navigation bar that highlights the current section, with a mobile menu.
- Hero section with the network background image (`public/landing-network-bg.png`).
- Jobs list shows **12 at a time**, with **Show more / Show less**.
- **View details** opens a popup with the full job; no login is needed.
- **Apply now** asks visitors to sign in only when needed. After login, the candidate dashboard
  opens that same job and shows a "Continue your application" banner.
- New **About us**, **Feedback** and **Contact** sections (WhatsApp/phone +94 76 353 0225,
  email talentvarifiai@gmail.com), a footer, and a floating WhatsApp button.

## 3. Feedback storage
- `POST /api/public/feedback` stores feedback in the `feedback` collection. It validates the
  rating (1–5) and the message, and is rate-limited.
- `GET /api/feedback?key=…` lists feedback and is protected by `FEEDBACK_ADMIN_KEY`.

## 4. TalentBot AI assistant
- Floating chat on every page (`frontend/src/components/ChatAssistant.jsx`, backend
  `backend/chat_assistant.py`, endpoint `POST /api/chat`).
- Website help, career guidance and mock interviews. It replies in the user's language and
  gives personalised answers for signed-in users.
- Uses Gemini; rule-based answers are used if Gemini is unavailable.
- Rate-limited to 20 messages per minute per user.

## 5. Security fixes
- **Session tokens** are sent in the `Authorization: Bearer` header instead of the URL.
  Old `?token=` URLs still work.
- **Sessions expire** after `SESSION_TTL_DAYS` (default 7). MongoDB removes expired sessions
  automatically.
- **Candidate data access**:
  - Candidates can see only their own data.
  - Recruiters can see only candidates who applied to their jobs.
  - This covers the profile-intelligence, GitHub snapshot/compare and skills-matrix routes.
- **AI endpoints require login**: `/api/analyze-cv`, `/api/extract-skills` and
  `/api/import-cv`.
- **Rate limits are stored in MongoDB**, so they survive restarts and work across multiple
  server instances.
- **`npm run dev`** no longer stops a healthy backend after 60 seconds.

### Pre-production hardening (`backend/validation.py`)
- **Unwanted text.** These are removed from all user text: HTML/script tags, `javascript:` links,
  control and zero-width characters, and extra whitespace. Every field has a length limit.
- **Repeated text.**
  - Spam is rejected with a clear message: 10 or more identical characters ("aaaaaaaaaa"), the
    same word 6 or more times in a row, or long text made of very few distinct words.
  - Duplicate skills are removed regardless of letter case.
  - A recruiter cannot post the same job title and location twice (409).
  - The same feedback message cannot be sent twice within 24 hours (409).
- **Formats.**
  - Job type must be one of the allowed values.
  - Experience must be in range (0–50 for jobs, 0–60 for profiles).
  - Phone numbers may contain only digits and `+ - ( )`.
  - GitHub and LinkedIn links must be on github.com or linkedin.com.
  - Image uploads are checked by file content (magic bytes), not only by name or type.
- **Mass assignment fixed.**
  - Job creation accepts only known fields, and the job owner is always the signed-in recruiter.
  - Applications take job details and the candidate snapshot from the database. A client can no
    longer inject a score, offer, stage, decision or another person's details.
  - Recruiter interview and assessment records accept only known fields.
- **Brute-force protection.** Rate limits on password login (8 per 5 minutes per email), OTP
  request and verify, and Google sign-in.
- **Security headers** on the API and on Vercel: `nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy`, `Permissions-Policy`, and HSTS in production. API responses are sent with
  `Cache-Control: no-store`.
- **API docs (`/docs`, `/openapi.json`) are disabled** when `ENVIRONMENT=production`. This is set
  in `render.yaml`.
- **Tests.** `backend/tests/test_validation.py` (84 backend tests in total) and a live test of 25
  attack-style inputs, all passed.

## 6. One official job-match score
- One engine, `services/enterprise_job_evaluation_service.py`, now produces the score used by
  the preview, the application and recruiter re-evaluation.
- **Recruiter scoring weights are applied.** The nine detailed categories are grouped into the
  seven weight categories (soft skills + languages + professional alignment → job relevance).
- The legacy job-match engine was removed from the application flow. Verified skills,
  unverified claims and interview focus now come from the official evaluation.
- The profile score is renamed **Profile strength** (`profileStrengthScore`). It describes
  profile completeness and is not a job match.
- Assessment totals now equal the official score. This fixes categories that were missing
  because of `experience` vs `relevant_experience`.
- New results are stored with `scoringRulesVersion: "unified-weighted-v1"`. Existing
  applications keep their old scores until they are re-evaluated.

### Scoring accuracy update (`unified-weighted-v2`)
- **Accurate skill matching.** Skills match only on exact names, known aliases or whole phrases.
  - Aliases: JS = JavaScript, k8s = Kubernetes, NodeJS = Node.js, sklearn = Scikit-learn.
    Version numbers are ignored (Python 3.11 = Python).
  - Different technologies no longer match: "Java" ≠ "JavaScript", "React" ≠ "React Native",
    "SQL" ≠ "NoSQL", "C#" ≠ "C++".
- **Evidence-weighted technical skills.** Credit per required skill:

  | Evidence | Credit |
  |---|---|
  | Verified (GitHub repositories, verified portfolio) | 100 % |
  | Shown in projects or work experience | 85 % (100 % for roles where GitHub does not apply, such as HR or finance) |
  | Only listed on the profile or CV | 60 % |

- **Skill analysis.** Each skill now reports its evidence strength (HIGH / MEDIUM / LOW / NONE),
  its sources, and a credit percentage. This fixes a letter-case bug that prevented "HIGH" from
  ever being shown.
- **Tests.** `backend/tests/test_skill_matching.py` (see the totals in the updates below).

### Relevant experience update (`unified-weighted-v3`)
- **Relevant experience only.** Experience now counts only roles relevant to the job, instead of
  total years.

  | Work-history entry | Counts as |
  |---|---|
  | Uses the job's required skills (role, description, technologies, responsibilities) or shares a field word with the job title (for example "HR" in "HR Executive" for an "HR Manager" job) | 100 % of its duration |
  | Unrelated role (for example an accountant applying for backend engineering) | 25 % (transferable experience) |
  | Only a years number on the profile, with no work history | 60 % (relevance cannot be checked) |

- Generic title words such as Manager, Engineer and Senior do not make roles related.
  For example, "Sales Manager" is not relevant to "HR Manager".
- The explanation shows relevant years and which roles counted. A missing-years gap is reported
  in `experience_gaps`.
- **Tests.** 66 backend tests in total.

### Fairness report
- A recruiter report per job or for all jobs, covering the hiring funnel, score distribution and
  selection rates.
- Groups covered: location, education level, verified GitHub, and detailed work history.
- Groups are checked with the **four-fifths rule**: a group below 80 % of the best group's
  selection rate is flagged for review.
- It also counts "rejected despite higher score" cases and recruiter score overrides.
- Details are in [HIRING_PIPELINE.md](HIRING_PIPELINE.md) §2.4. Backend tests: 73.

## 7. Hiring pipeline
Stages, auto-shortlist, online MCQ test, interview scheduling, AI interview questions, offers
with a printable letter, rejection feedback, and in-app and email notifications. See
[HIRING_PIPELINE.md](HIRING_PIPELINE.md).

## 8. New settings (`backend/.env`)
| Setting | Default | Purpose |
|---|---|---|
| `SESSION_TTL_DAYS` | 7 | Login session lifetime |
| `FEEDBACK_ADMIN_KEY` | (empty = disabled) | Read stored feedback |
| `GEMINI_API_KEY` | — | **Required for AI features.** The key in the current `.env` was rejected by Google as invalid. |
| `SMTP_*` | — | Email notifications (optional) |

## 9. Upgrade notes
- Restart or redeploy the backend.
- Users with sessions older than 7 days must sign in again.
- Run the backend tests: `python -m unittest discover -s tests` (84 tests).

## 10. Still to do before production
- Move uploads to cloud storage (S3 or Cloudinary). Local files are lost on Render redeploys.
- Set a valid `GEMINI_API_KEY`.
- Use a paid hosting instance so the backend does not sleep, and set up MongoDB backups.
- Resolve the merge-conflict markers in `documents/README.md`.
