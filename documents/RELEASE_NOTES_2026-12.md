# Release Notes: December 2026

These changes were made after the November release (commit `2783fe5`, 27 Nov 2026). Earlier changes
are in [RELEASE_NOTES_2026-11.md](RELEASE_NOTES_2026-11.md). The hiring process is documented in
[HIRING_PIPELINE.md](HIRING_PIPELINE.md).

## 1. Recruiter: hiring process

### Selection steps (full screen)
- A **Selection steps** button on every applicant card opens a full-screen view of that
  candidate's hiring rounds (Applied → Screening → Online Assessment → Interviews → Offer → Hired).
- Every round can be done from this view:
  - move the candidate forward, which sends them an email;
  - create the online test;
  - schedule meetings with a link, which sends them an email;
  - see suggested interview questions;
  - record interview results (1–5 ratings and notes, which count toward Structured Interview);
  - send an offer;
  - reject with feedback.
- The view is rendered into `<body>` (React portal), so card styling can never trap it.
- File: `frontend/src/components/CandidateSteps.jsx`. Details: HIRING_PIPELINE.md §2.5.
- The older *Select / Shortlist / Reject* buttons in Review Details are kept. Their statuses are
  mapped onto pipeline rounds (`hiring_pipeline.current_stage`).

### Meeting links
- The Schedule interview form has a **Create link** button that makes a free **Jitsi Meet** room
  instantly. It needs no account or API key, and the room name contains a random part.
- Shortcut buttons open **Google Meet**, **Zoom** and **Teams** to create a meeting and paste the link.
- Automatic Google Meet or Zoom link creation would need Google Calendar API or Zoom Server-to-Server
  OAuth credentials. This is not implemented.

### Online test: integrity (anti-cheating)
- Each candidate gets questions in a **random order** with **shuffled answer options**.
  Optionally, each candidate gets a random subset of the questions (*Questions per candidate*).
- Leaving the tab or window and copy/paste attempts are recorded. Copy, paste and right-click are
  blocked. Candidates see the rules before the timer starts and a warning bar each time they leave.
- Recruiters see *No warnings*, *Minor warnings* or **⚠ Possible outside help** next to the score,
  and a **⚠ Test integrity** badge on the pipeline card.
- New endpoint: `POST /api/applications/{id}/assessment/event`.
- Details: HIRING_PIPELINE.md §2.3.

### Jobs
- **Delete job.** A bin button on each job card opens a confirmation that shows how many
  applications will be deleted. The delete also removes those applications' tests, schedules,
  evaluations, interviews, overrides, decisions and notifications.
- **Default job image.** Jobs without a photo, or with a broken image link, show a branded
  placeholder (`JobImage.jsx`) on all job lists.
- The **Mismatch** box was removed from applicant cards. Only **AI match** is shown, because
  mismatch is simply 100 − AI match.
- The Multi-Source Technical Skills Matrix shows **3 rows** and then **See more**
  (`SKILL_MATRIX_PREVIEW`).

### Display
- Scores are shown with at most one decimal (`fmt`), so 35.099999999999994 is shown as 35.1.
- The "Effective" score is shown out of its real maximum (for example *45.4/70 (64.9%)*).
- Skill names are shown as written in the job, for example "FastAPI" rather than "fastapi". The
  backend returns the original labels, and `skillLabel` fixes older stored data.

### Emails
- Every move between rounds emails the candidate and sends an in-app notification. So do meetings
  being scheduled or cancelled, offers, and rejections (with improvement tips).
- **Interview times in emails** are shown in local time, for example
  *05 Dec 2026, 10:30 AM (Sri Lanka time)*, instead of UTC. The zone is set with
  `APP_TIMEZONE` (default `Asia/Colombo`). Servers without a time-zone database fall back to a
  fixed UTC+05:30 offset.
- **Hired** sends a congratulations email instead of "moved to: Hired".
- **Interview reminders.** The **candidate and the recruiter** both get an email and an in-app
  alert **15 minutes before** each scheduled meeting and again **at the start time**. Each alert
  includes the local time and the meeting link.
  - A background task (`hiring_pipeline.reminder_loop`) checks every minute.
  - Each reminder is claimed atomically, so it is sent once even with several server processes.
  - Cancelled meetings, and meetings that started more than 10 minutes ago, are skipped.
  - Turn the reminders off with `MEETING_REMINDERS=false`.
- **Pop-up alerts.** The notification bell checks every 30 seconds. New notifications pop up at
  the top right; interview alerts include a **Join meeting** button.
- When an email fails (SMTP error), the step change still succeeds and the in-app notification is
  still shown. Emails can land in Spam or Promotions.

## 2. Candidate
- **CV review screen.** After a CV is uploaded, the extracted name, headline, contact details,
  experience years, links and skills are shown for checking before they are saved
  (`CvReviewModal.jsx`). Wrong skills can be removed and missing ones added. *Don't update my
  profile* keeps the profile unchanged.
- **Scanned / designed PDF CVs.** PDFs with fewer than 80 words or 400 characters of text are now
  also sent to Gemini as a document (vision), so image-based CVs are read.
- **No old login details pre-filled.** The sign-in email and password fields stay read-only
  until clicked, so the browser no longer fills in previously used details. Users see the
  placeholders *Enter your email address* and *Enter your password*. The browser's password manager
  can still be used after clicking a field.
- **Online test rules screen.** A *Before you start* screen appears before the timer starts.

## 3. Accounts and sign-in
- **Delete account.** At the bottom of the Profile page, the user types `DELETE` to confirm.
  Permanently removed:
  - the user, sessions, notifications and OTP records;
  - feedback sent with their email, and audit-log entries about them;
  - uploaded files;
  - for **candidates**: profile, CV, skills, experience, education, projects, certifications,
    languages, GitHub/LinkedIn/portfolio evidence, analysis runs, and every application with
    everything recorded for it;
  - for **recruiters**: all their jobs, every application to those jobs with everything recorded
    for them, and job images. Applicants are told the job was closed.

  Endpoint: `POST /api/account/delete`. File: `backend/account_deletion.py`. A live test
  confirmed that no records were left in any collection and other users were not affected.
- **Google sign-in.**
  - Returning users sign in directly. No role is asked; their existing role is used.
  - A wrong role no longer sends them to *Create account*.
  - On *Create account*, the Google button is always visible. If no role is chosen yet, Google
    verifies the email first and then asks for Candidate or Recruiter.
- **Sign out** is a clearly labelled red button in the header at all screen sizes.

## 4. Layout and navigation
- **Popups and full-screen panels** now open over the whole screen. Previously they could appear
  at the bottom of long pages or inside a card. Cause: page and card animations left a
  `transform` or `translate` value, which made the element the containing block for
  `position: fixed` children. Animations now use `animation-fill-mode: backwards` and end with
  `translate: none`.
- **Inline panels** (Track progress, Review Details) scroll into view when they open
  (`revealOnOpen`).
- **Landing page navigation adapts to the window width:**

  | Width | Navigation |
  |---|---|
  | ≥ 1280 px | All links shown |
  | Medium | Links in a scrollable bar (mouse wheel, drag, ‹ › arrows); Sign in and Create account always fully visible |
  | Mobile | ☰ menu |

## 5. Security and validation (pre-production)
Documented in RELEASE_NOTES_2026-11.md, under *Pre-production hardening*:
- input cleaning: HTML, spam and duplicates;
- mass-assignment fixes;
- authentication rate limits;
- image content checks;
- security headers;
- API docs disabled in production.

## 6. Tests
- **Backend:** 85 unit tests, all passing. New in this release: integrity rules, legacy-status
  mapping and skill labels.
- **Live end-to-end checks** against a running server, using temporary data that was deleted
  afterwards:
  - hiring pipeline: 24/24
  - security and validation: 25/25
  - account deletion: 16/16
  - test integrity: 13/13
- The UI was checked only by building the frontend. Each screen should be checked in a browser
  before release.

## 7. Before deploying
- Delete the untracked file `backend/.env copy`. It may contain secrets and is not git-ignored.
- On Render, set `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `MONGODB_URI`, `SMTP_*` and
  `ENVIRONMENT=production`.
- Restart the frontend dev server after changing `tailwind.config.js`.

## 8. Image storage on Cloudinary
- Job images and profile photos are stored on **Cloudinary** when `CLOUDINARY_URL` is set,
  so they survive Render redeploys. Without it, files are saved in the local `uploads/` folder.
- Uses Cloudinary's signed REST API (no extra package). File: `backend/storage.py`.
- Deleting an account also deletes that user's Cloudinary images.
- Images uploaded before this change were stored on Render's disk and are already lost; those
  jobs show the default image until a new image is uploaded.
- Tests: `backend/tests/test_storage.py`.

## 9. CV extraction completeness
- **Designed PDFs with missing spaces.** Some PDFs (for example LaTeX or Canva exports) store
  text without spaces ("MachineLearningEngineerbuilding…"). These are now detected
  (`text_is_glued` in `main.py`) and the PDF itself is sent to Gemini, which reads it with normal
  spacing, the same way scanned CVs are handled.
- **Headline.** Uses the short title under the name (for example
  "Machine Learning Engineer / Software Engineer"). If the AI copies the summary paragraph into the
  headline, the current job title is used instead.
- **New sections.** **References** (name, title, organisation, email, phone) and **awards** are
  now extracted. The review popup also lists certifications and references.
- The prompt asks the AI to read every page and list every job, project, degree, certificate,
  referee and award.
- **Review popup.** Save errors are shown inside the popup. Long AI headlines and skills are
  trimmed to the profile limits. TalentBot hides while any popup is open.
- **Same versions as local.** `requirements.txt` pins pypdf, pymongo, google-auth, fastapi and
  python-docx, and `.python-version` sets Python 3.14.6.
- Checked on a real two-page CV: 4 jobs, 1 degree, 4 projects, 4 certificates (with links),
  2 referees, 87 technical, 8 soft and 5 programming skills, all matching the PDF.
- Tests: `backend/tests/test_cv_completeness.py`.

## 10. Profile and apply screen
- **CV save fix.** Saving failed for CVs with more than 80 technical skills ("can have at most
  80 items"), so the review popup stayed open. Limits are now 200 technical, 60 soft and 250
  combined skills. Verified with a real CV that has 87 technical skills.
- **Profile page: See more everywhere.** Work experience, education, projects and certificates
  show 2 items each, and skill lists and GitHub-verified skills show 12, followed by **See more**
  or **+N more**. Record cards have a cleaner layout.
- **Apply screen.**
  - One CV card on the left. It is amber with "Needed before you can apply" when the profile has
    no skills, and otherwise shows the current CV file and upload date.
  - The separate orange banner and orange right-hand panel were removed.
  - The right side now shows a **How to apply** guide: upload the CV once, check and save, edit
    or remove items manually on the Profile at any time, then Analyze & Apply. Completed steps
    get a green tick.

## 11. Error handling and apply crash fix
- **Apply crash fixed.** Applying to a job that has must-have requirements returned
  *Internal Server Error* (`'str' object is not callable`). A loop variable named `label`
  overwrote the skill-label function in `enterprise_job_evaluation_service.py`. Verified with
  a real CV against all 5 live jobs (preview and apply), and covered by a regression test.
- **Central error handling** (`backend/error_handling.py`):
  - Unexpected errors return a friendly message with a reference id. The full traceback goes
    only to the server log.
  - 5xx errors, and 4xx messages that contain internal details (exception text, AI provider
    or database errors, API keys, file paths), are replaced with clear messages.
  - Messages written for users, such as validation and "already applied", are kept.
  - Request validation errors read "Please check: email is required."
  - Outside production the original error is added as `debug`.
- **Frontend.**
  - `userMessage` / `friendlyError` in `services/api.js` are a second safety net.
  - Raw server text, HTML error pages and JavaScript crash text are never shown. All 47 places
    that displayed `error.message` now use `friendlyError`.
  - The crash screen says "Something went wrong" with *Reload* and *Go to home*. Technical details
    appear only in development.
- Tests: `backend/tests/test_error_handling.py` (101 backend tests in total).

## 12. Speed: pages loaded slowly on the live site
- **Cause.** `ensure_database()` ran on every request and sent about 40 `create_index`
  commands to MongoDB Atlas each time. With the API in the US (Render, Oregon) and Atlas in
  Mumbai (`ap-south-1`), that took about 10 seconds per request. For example, the public jobs
  list took 11.6 s.
- **Fix.** Index setup now runs once per server process (`_DATABASE_READY` flag in `main.py`).
  Measured locally, the jobs list went from 9.48 s to 0.15 s.
- **Still slower than local:**
  - The free Render instance sleeps after 15 minutes idle, so the first request then takes
    about 50 seconds. Use a paid instance, or a ping every 10 minutes, to avoid this.
  - Each database query crosses US ↔ Mumbai (about 200–250 ms). To remove that, put the API
    and the database in the same region, either a US Atlas cluster or a non-US Render region
    where Gemini works.

## 13. Skill lists and application cards
- **"+N more" on every skill list** (`MoreList.jsx`). Only the first part of a list is shown, then
  a **+N more / Show less** button:

  | Where | Shown first |
  |---|---|
  | Required skills (apply screen) | 10 |
  | Your technical and soft skills (dashboard) | 10 |
  | CV review popup | 15 |
  | Landing-page job details | 12 |
  | Recruiter matched, missing and partial skills; GitHub verified and new skills | 10 |
  | Profile GitHub snapshots | 10 |

- **My applications card redesigned** (`ApplicationCard`). Functions are unchanged.
  - A coloured status strip and status badge for each stage: blue for applied, violet for
    assessment, amber for interview, green for offer or hired, red for rejected.
  - A circular match-score ring.
  - The title no longer wraps into a narrow column.
  - Actions sit in a footer bar: Track progress, Review details and Withdraw.
  - An open card is highlighted.
  - No transform is used on hover, so popups inside the card still cover the whole screen.

## 14. Speed plan (step 1 done; steps 3–4 in this change)
- **Database moved next to the API.** A new MongoDB Atlas M0 cluster in Oregon (AWS us-west-2),
  the same region as the Render service. All 32 collections were copied with their indexes, and
  the counts were verified. The old Mumbai cluster is kept as a backup for a week. Live
  timings:

  | Function | Before | After |
  |---|---|---|
  | Analyze | 4.5 s | 0.8 s |
  | Profile | 3.3 s | 0.8 s |
  | Page load | 2.9 s | 0.75 s |
  | Profile save | 1.9 s | 0.85 s |
  | Login | 4.7 s | 2.4 s |

- **Emails no longer block requests (`mailer.py`).**
  - Moving a hiring step, sending an offer and scheduling an interview took about 17.5 s. Render's
    free plan blocks outgoing SMTP, so every email waited for the 15 s timeout and then failed.
  - Emails are now sent over HTTPS through **Brevo** (`BREVO_API_KEY`, free 300/day, verified
    single sender), with SMTP as the fallback for local development.
  - Hiring notifications are sent on a background thread, so the request returns immediately.
  - Sign-in codes are still sent before the response, so the user knows whether delivery worked.
- **Frontend split into chunks.** The candidate dashboard, recruiter dashboard, profile and admin
  pages load on demand (`React.lazy`). Main bundle: 491 KB → 234 KB (gzip 132 → 71 KB).
- **Browser caching.** Hashed files under `/assets/` are cached for a year
  (`Cache-Control: immutable`).

## 15. Profile saving and phone layout
- **Profile records now survive a refresh.** Saving a language, work experience, education,
  project or certificate wrote to its collection (`candidate_languages` …), but the profile read
  the copy embedded in `candidates`, so the item seemed lost after a refresh. The profile now
  reads the collections. Candidates can also remove any of their records (**✕** on each item),
  including ones extracted from the CV. Verified: all 5 sections are added, still shown after a
  reload, and removed.
- **Phone layout.**
  - The notification panel is full width under the header (it was cut off on the left).
  - The landing-page link bar shows as a swipeable second row on phones.
  - The Google sign-in button fits its container.
  - Application cards use 3 equal action buttons, with Withdraw as a red button.
  - The Recruiter Home buttons no longer wrap word by word.
- `serverSelectionTimeoutMS` was raised to 15 s, to survive Atlas primary elections.

## 16. Online test: live camera proctoring
- **Camera required.** On the "Before you start" screen the candidate turns on the camera, sees a
  preview and ticks a consent box. **Start test** stays disabled until both are done. During the
  test a small live preview ("AI proctored") stays in the corner.
- **AI face checks in the browser.** Google MediaPipe Face Detector (`services/proctoring.js`,
  loaded from jsDelivr) runs every 2 s. No video is streamed to the server.

  | Event | Trigger | Effect |
  |---|---|---|
  | `no_face` | No face for about 6 s (left the seat or looked away) | Warning + evidence photo |
  | `multiple_faces` | More than one face (someone helping) | Warning + evidence photo |
  | `camera_off` | Camera turned off | Red bar until the camera is back on |

- **Photos.**
  - Taken at the start and every 60 s. Event photos are limited to one per type every 30 s, and
    there are at most 80 photos per attempt.
  - Stored with `storage.save_image` (Cloudinary) in `proctor_snapshots`.
  - Endpoints: `POST /api/applications/{id}/assessment/snapshot` (candidate) and
    `GET …/assessment/snapshots` (job owner only).
  - Deleted with the application, the job or the account.
- **Full screen.** The test opens in full screen. Leaving it is recorded (`fullscreen_exit`) and
  shows a *Return to full screen* bar. iPhone Safari has no fullscreen API, so this check is
  skipped there.
- **Tools.**
  - F12, Ctrl+Shift+I/J/C and Ctrl+U are blocked and recorded (`devtools_attempt`).
  - A second monitor (`screen.isExtended`) is recorded (`second_screen`).
  - Existing checks still apply: leaving the tab or window, copy, paste and right-click.
- **Recruiter view** (Selection steps → Online assessment):
  - The integrity note lists every issue.
  - **⚠ Possible outside help** is shown when another person is visible, the camera is turned off,
    developer tools are used, or the face is missing 3 or more times.
  - **View camera photos** opens the evidence gallery, with each photo labelled by reason and time.
- **Limits.** This reduces cheating; it does not prevent all of it. A phone held outside the
  camera's view, or a second person out of frame, cannot be detected. Pair the test with the
  structured interview.
- Tests: `backend/tests/test_proctoring.py`.

### 16a. Eye contact, rule acceptance and privacy
- **Eyes on the screen.**
  - The face check now uses MediaPipe **Face Landmarker**, with head rotation and eye-gaze scores.
  - Head turned more than 28° sideways or 22° up/down, or eyes looking sideways or down (for
    example at a phone), for about 4 s records `looking_away`, saves a photo and warns the
    candidate. This repeats every ~18 s while they keep looking away.
  - The attempt is flagged at 5 or more.
- **Every rule must be accepted.** The "Before you start" screen lists 6 rules, each with its own
  checkbox. Topics: timer, tabs and full screen, camera and eyes, no phone/people/AI tools, random
  questions, consent. **Start test** is enabled only when all 6 are ticked and the camera is on.
- **Privacy.**
  - Test photos are no longer uploaded to Cloudinary. They are **encrypted with AES-256-GCM and
    stored in MongoDB**, with no public URL.
  - Only the recruiter who owns the job can view them, through
    `GET /api/applications/{id}/assessment/snapshots`, which decrypts and returns data URLs. Each
    viewing is written to the audit log.
  - Photos are **deleted automatically after 90 days** (MongoDB TTL on `expires_at`;
    `PROCTOR_RETENTION_DAYS`), and also when the application, job or account is deleted.
  - Face analysis runs only on the candidate's device. Video is never sent or recorded, no audio
    is used, and nothing is used for AI training. The candidate sees this on the rules screen.
