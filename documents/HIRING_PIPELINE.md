# Hiring Pipeline

TalentVerifyAI supports a multi-round hiring process similar to large tech employers (for example
WSO2): **Application → Screening → Online Assessment → Interviews → HR → Offer → Hired**.
Recruiters choose the rounds for each job. Candidates see their progress, take the online test,
join interviews and accept offers from their dashboard.

This document covers what each user sees, how the data flows, the API, and how the pieces connect
to the existing scoring system.

---

## 1. Overview

| Step | Recruiter | Candidate | Scoring impact |
|---|---|---|---|
| Application | Receives a notification | Applies; official job-match score is calculated | Pre-interview score (70 % of weights by default) |
| Screening | Reviews manually, or the **auto-shortlist** rule skips this step | Sees "Screening" on the timeline | — |
| Online Assessment | Builds a timed MCQ test (AI-generated or manual) | Takes the test; it auto-submits when time runs out | Result is written to **Technical Assessment** (15 % by default) |
| Interviews | Schedules rounds with a meeting link; gets suggested questions; records the scorecard | Sees date, time and a **Join** button | Scorecard feeds **Structured Interview** (15 % by default) |
| Offer | Sends an offer (salary, start date, notes) | Accepts or declines; prints the offer letter as PDF | — |
| Hired / Rejected | Final stage | Rejected candidates receive personalised improvement tips | — |

The human recruiter always makes the decision. AI only suggests questions and test content.

---

## 2. Recruiter guide

Open **Home → Your Job Offers → Hiring pipeline** on any job card. The board opens full-screen
with three tabs.

### 2.1 Board
- One column per round, plus a **Rejected** column.
- Move a candidate by **dragging the card** or with the **Back / Next-round** buttons, which also
  work on touch devices.
- Every move is recorded in the candidate's stage history, and the candidate is notified.
- Card badges show the official match %, test score, next interview time and offer status.
- Card actions:
  - **Schedule interview**: round, date, time, duration, meeting link (`https://` only),
    interviewer and notes. The candidate receives an in-app notification and an email.
  - **Interview questions**: about eight suggested questions built from the candidate's
    *unverified claims*, *skill gaps* and *projects*. Gemini writes them when it is available;
    otherwise built-in rules generate them.
  - **Send offer**: position, monthly salary and currency, start date, respond-by date and
    benefits. The application moves to the Offer stage automatically.
  - **Reject with feedback**: moves the card to Rejected and gives the candidate improvement tips.
- **Reconsider** moves a rejected candidate back into the pipeline.

### 2.2 Rounds & rules
- **Presets**: *Full-time (WSO2 style)*, *Internship*, *Non-technical*. You can also add, remove
  and reorder rounds (2–10 rounds).
- Round names decide features automatically:

  | Name contains | Behaviour |
  |---|---|
  | `Assessment` or `Test` | Opens the online test for the candidate |
  | `Interview` | Can be scheduled; shows interview preparation tips |
  | `Offer` | Target stage when an offer is sent |
  | `Hired` | Target stage when the candidate accepts |
  | `Screen` | Skipped by the auto-shortlist rule |

- **Auto-shortlist**: candidates whose official match score is at or above this value skip
  Screening and go straight to the next round. Leave it empty to screen everyone manually.

### 2.3 Online test
- **Generate 10 questions**: Gemini writes job-specific MCQs. If Gemini is unavailable, the app
  uses a built-in bank of questions on DSA, OOP, web, databases, OS and system design.
  Always review generated questions before saving.
- Edit any question, mark the correct option with the radio button, and set the **time limit**
  (5–180 min) and **pass mark** (%).
- The correct answers never leave the server. Candidates only receive the questions and options.
- **Questions per candidate** (optional): each candidate gets this many random questions from the
  list. For example, keep 30 questions and give 10 to each candidate. Leave it empty to give
  everyone all questions.
- The test can also be created from a candidate's **Selection steps → Online Assessment → Create
  online test** (§2.5). It is the same test: one per job, shared by all its candidates.

#### Test integrity (anti-cheating)
No online test can fully stop a candidate from using AI (ChatGPT etc.) on another device, so the
test makes it harder and **reports what happened** so the recruiter can verify in the interview.

| Protection | How it works |
|---|---|
| Different test per candidate | Random question selection (if *Questions per candidate* is set), random question order and **shuffled answer options**. The server stores each candidate's order and converts their answers back before scoring, so sharing answers ("the answer is B") does not help. |
| Leaving the test is recorded | Switching tab (`visibilitychange`) or window (`blur`/`focus`) is counted with the time away. The candidate sees a warning bar each time. |
| Copy / paste blocked | Copy, cut, paste and right-click are blocked on the test page; attempts are counted. Question text cannot be selected. |
| Rules shown first | A "Before you start" screen explains the rules; the timer starts only after **I understand · Start test**. |

What the recruiter sees next to the test score (Selection steps → Online Assessment, and a
**⚠ Test integrity** badge on the pipeline card):
- ✓ *No integrity warnings*: the candidate stayed on the test the whole time.
- *Minor warnings*: left the test 1–2 times, or a few seconds away.
- **⚠ Possible outside help**: flagged when the candidate **left the test 3 or more times**,
  was **away for 60 seconds or more** in total, or made **3 or more copy/paste attempts**.
  Ask them to explain their answers in the interview.

Candidates never see these counters. Events are accepted only while the test is in progress; events
sent after submitting are ignored. A flag is a prompt for a human check, not proof of cheating, and
it never changes the score.

---

### 2.4 Fairness report
Open the **Fairness** tab in a job's pipeline, or **Recruiter Home → Fairness report** for all
your jobs (`GET /api/fairness-report?job_id=<id|all>`).

- **Summary**:
  - applicants, how many moved past screening, rejections, average and median match score;
  - recruiter score overrides;
  - **"Rejected despite higher score"**: rejected candidates who scored higher than the
    lowest-scoring candidate who moved forward. This is not always wrong, but the reason
    should be recorded.
- **Funnel**: how many candidates reached each round. Rejected candidates count up to the round
  they reached before rejection.
- **Score distribution**: number of candidates in each score band.
- **Groups**:
  - Dimensions: location, education level, verified GitHub (yes/no), and detailed work history
    (yes/no).
  - For each group: applicants, selection rate and average score.
  - "Selected" means the candidate moved past screening, even if rejected later.
- **Four-fifths (80 %) rule**: a group whose selection rate is below 80 % of the best group's
  rate is **flagged for review**. Groups with fewer than 5 applicants are shown but never
  flagged.
- **Limits**:
  - TalentVerifyAI does not collect gender, age, religion, ethnicity or disability, so these
    cannot be measured directly. Location and education can act as proxies for them.
  - A flag means "review these decisions"; it is not proof of bias.
- **Files**: `backend/fairness_report.py`, `frontend/src/components/FairnessReport.jsx` and
  `backend/tests/test_fairness_report.py`.

### 2.5 Selection steps (one candidate, full screen)
**Applications → applicant card → Selection steps** opens a full-screen view of one candidate's
hiring process. Close it with **Back** or **Esc**.

- **Left side**: every round with its status (completed ✓, current, not started). Click a round to
  open it. **Reject with feedback** is at the bottom.
- **Right side**: the work for the selected round:

  | Round type | What you can do |
  |---|---|
  | Applied / Screening | AI match, relevant experience, applied date, strengths and gaps (shown with the job's own skill names) |
  | Online Assessment | Create the job's test if none exists; see the score, pass/fail and integrity notes |
  | Interview rounds | **Schedule meeting**: date, time, **Create link** (free Jitsi Meet room) or open Google Meet / Zoom / Teams and paste the link. The candidate gets an email with the link and a Join button. You can also list and cancel meetings, see suggested interview questions, and **record the interview result** (1–5 ratings and notes, which count toward Structured Interview). |
  | Offer | Send the offer (email; the candidate accepts or declines) and see its status |
  | Hired | Final state |

- **Complete this step · move to …** moves the candidate forward and emails them.
  **Move candidate to this step** appears when you are viewing a round other than the current one.
- The older **Select / Shortlist / Reject** buttons in *Review Details* still work. Those statuses
  are mapped onto rounds: *Shortlisted* → the round after Screening, *Selected* → Hired.

## 3. Candidate guide

Open **Home → My applications → Track progress**.

- **Timeline**: completed rounds are ticked and the current round is highlighted.
- **Online assessment**: becomes available when the application reaches a test round.
  - The timer starts when the candidate opens the test.
  - Refreshing does not reset the timer, because the deadline is stored on the server.
  - The test auto-submits at zero.
  - A **Before you start** screen lists the rules. Leaving the tab or window is recorded,
    copy/paste is disabled, and questions and options are in a random order.
  - The test can be submitted only once.
- **Interviews**: shows the date, time, interviewer and notes, with a **Join** button for the
  meeting link.
- **Offer**: **Accept** or **Decline**. **Offer letter (PDF)** opens a printable letter; use
  "Save as PDF" in the print dialog. Accepting moves the application to **Hired**.
- **Not selected**: shows a polite message plus tips based on the candidate's skill gaps.
- **How to prepare**: tips for the current round. The chatbot (**TalentBot**) also offers
  **"Start a mock interview for my target role"**. It asks one question at a time and gives
  feedback on each answer.
- **Notifications**: the bell in the header lists every update, and new alerts pop up on screen.
  Emails are sent too when SMTP is configured.
- **Interview reminders**: candidate and recruiter are both reminded **15 minutes before** and
  **at the start time** of every scheduled meeting, by email and pop-up, with the Join link.
  Times are shown in Sri Lanka time (`APP_TIMEZONE`).

---

## 4. Data model (MongoDB)

| Where | Field / collection | Description |
|---|---|---|
| `jobs` | `pipeline` | `{ stages: [str], auto_advance_score: number \| null }`. Defaults depend on job type. |
| `jobs` | `assessment` | `{ questions: [{id, question, options[], answer_index, topic}], duration_minutes, pass_mark }` |
| `applications` | `pipelineStage`, `status` | Current round. `status` mirrors it for older screens. |
| `applications` | `stageHistory` | `[{stage, at, by, note}]`: full audit trail of moves. |
| `applications` | `offer` | `{position, company, salary, currency, start_date, expires_on, notes, status, sent_at, responded_at}` |
| `applications` | `rejectionFeedback` | `{message, suggestions[]}` |
| `jobs` | `assessment.questions_per_candidate` | 0 = everyone gets all questions; otherwise each candidate gets this many random questions |
| `assessment_attempts` | — | One per candidate per job: `started_at`, `deadline`, `question_ids` (this candidate's questions, in order), `option_order` (shuffled option positions per question), `answers`, `score_percentage`, `passed`, `late`, `integrity` (`tab_hidden`, `window_blur`, `copy_attempt`, `paste_attempt`, `fullscreen_exit`, `away_ms`) |
| `technical_assessments` | (existing) | Test results are written here with `source: "online_mcq_test"` |
| `interview_schedules` | — | `scheduled_at` (UTC ISO), `duration_minutes`, `meeting_link`, `interviewer`, `status: scheduled \| cancelled` |
| `notifications` | — | `{user_id, title, body, application_id, read, created_at}` |
| `audit_logs` | (existing) | `pipeline_stage_changed`, `assessment_saved`, `interview_scheduled`, `offer_sent`, `offer_responded`, `online_assessment_submitted` |

Applications created before this feature have no `pipelineStage`. They appear in the first round,
or in the round matching their old `status`.

---

## 5. API reference

All endpoints need a signed-in user and send the token as `Authorization: Bearer <token>`.
Recruiters can access only their own jobs. Candidates can access only their own applications.
Other users receive `404`.

### Recruiter
| Method | Path | Body | Purpose |
|---|---|---|---|
| GET | `/api/jobs/{job_id}/pipeline` | — | Rounds, rule, test and board cards |
| PUT | `/api/jobs/{job_id}/pipeline` | `{stages, auto_advance_score}` | Save rounds and auto-shortlist |
| PUT | `/api/jobs/{job_id}/assessment` | `{questions, duration_minutes, pass_mark, questions_per_candidate}` | Save online test |
| POST | `/api/jobs/{job_id}/assessment/generate` | `{count}` | Draft MCQs (AI or question bank) |
| POST | `/api/applications/{id}/stage` | `{stage, note}` | Move to a round or `Rejected` |
| POST | `/api/applications/{id}/schedule` | `{stage, scheduled_at, duration_minutes, meeting_link, location, interviewer, notes}` | Schedule interview |
| POST | `/api/schedules/{schedule_id}/cancel` | — | Cancel interview and notify candidate |
| POST | `/api/applications/{id}/interview-questions` | — | Suggested questions |
| POST | `/api/applications/{id}/offer` | `{position, salary, currency, start_date, expires_on, notes}` | Send offer |

### Candidate
| Method | Path | Body | Purpose |
|---|---|---|---|
| GET | `/api/applications/{id}/journey` | — | Timeline, schedules, test status, offer, feedback |
| POST | `/api/applications/{id}/assessment/start` | — | Start or resume test (no answers returned) |
| POST | `/api/applications/{id}/assessment/submit` | `{answers: {question_id: option_index}}` | Score on server. The index is the position the candidate saw; the server maps it back to the original option. |
| POST | `/api/applications/{id}/assessment/event` | `{type, duration_ms}` | Record an integrity event while the test is running. `type` is one of `tab_hidden`, `window_blur`, `copy_attempt`, `paste_attempt` or `fullscreen_exit`. |
| POST | `/api/applications/{id}/offer/respond` | `{accept: true \| false}` | Accept or decline offer |

### Both
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/notifications` | Latest 30 notifications and unread count |
| POST | `/api/notifications/read` | Mark all as read |

### Rules enforced by the server
- Candidates cannot change their own stage (`403`).
- The test opens only in an assessment round, can be submitted only once (`409`), and scores
  `0` if submitted more than 30 seconds after the deadline.
- Meeting links must be `http(s)://`.
- Stage names must exist in the job's pipeline, or be `Rejected`.

---

## 6. How it connects to scoring

The final 100-point score uses the recruiter's **Scoring allocation** weights:

| Part | Default weight | Source |
|---|---|---|
| Profile / job-match categories | 70 | Official job-match score (calculated on application) |
| Technical Assessment | 15 | Online test %, or a manually recorded assessment |
| Structured Interview | 15 | Interview scorecard |

The recruiter assessment screen (**Applications → Review**) shows the combined final score when
both the technical assessment and the interview are recorded.

---

## 7. Configuration

| Setting (`backend/.env`) | Needed for |
|---|---|
| `GEMINI_API_KEY`, `GEMINI_MODEL` | AI-generated test questions, AI interview questions, TalentBot. Without a valid key, the built-in fallbacks are used. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM` | Email notifications. Without them, only in-app notifications are sent. |

---

## 8. Files

| File | Responsibility |
|---|---|
| `backend/hiring_pipeline.py` | All pipeline endpoints, stage logic, test scoring, notifications, email |
| `backend/main.py` | Registers the router; calls `on_application_created` after an application is saved |
| `backend/chat_assistant.py` | TalentBot knowledge of the pipeline and mock-interview mode |
| `frontend/src/components/HiringPipeline.jsx` | Recruiter board, round settings, test builder, schedule/offer/question dialogs |
| `frontend/src/components/ApplicationJourney.jsx` | Candidate timeline, test runner (rules screen, integrity monitoring), interviews, offer, feedback |
| `frontend/src/components/CandidateSteps.jsx` | Recruiter's full-screen Selection steps for one candidate |
| `frontend/src/components/NotificationBell.jsx` | Header notifications |
| `backend/tests/test_hiring_pipeline.py` | Unit tests for stage logic, feedback and question bank |

### Testing
- Unit tests: `cd backend; .\venv\Scripts\python.exe -m unittest discover -s tests` (85 backend tests in total, including the integrity rules).
- The complete flow was verified end-to-end against a running server with temporary data, which
  was deleted afterwards. The flow was: apply → auto-shortlist → test (scored on the server) →
  interview → offer → hired → rejection feedback. The run also checked access control: other
  recruiters were blocked, candidates could not change their own stage, and unsafe meeting links
  were rejected.

---

## 9. Known limitations and next steps

- **MCQ only**: the test has no live coding with code execution, which would need a sandboxed
  runner service.
- **Integrity monitoring is a deterrent, not proof.** A second device or phone cannot be detected,
  and there is no webcam proctoring (avoided on purpose for privacy). The interview remains the
  real check.
- **Times**: interview times are stored in UTC and shown in each viewer's local time zone.
  Recruiters enter times in their own local time.
- **No calendar sync**: there is no Google Calendar or Outlook integration yet. Recruiters paste
  the meeting link manually.
- **Notifications**: the bell polls every 60 seconds; there are no real-time push notifications.
- **Offer letter**: browser print-to-PDF; there is no e-signature.
- **Recruiter list refresh**: changes made in the pipeline board appear in the recruiter's main
  application list after a page refresh.
