# 08. Prototype Iterations and User Feedback (User Design ⇄ Construction)

In RAD, each prototype was shown to users (sample candidates, recruiters and the supervisor). Their feedback went into the next iteration. Use this log as evidence of the RAD process. Add the dates, names (or roles) and screenshots from your own sessions.

## 8.1 Prototype log
| # | Prototype | Shown to | Key feedback | Change made |
|---|---|---|---|---|
| P1 | Login + job list + apply (no AI) | Supervisor | "Scoring must be explainable" | Weighted score with a per-component breakdown |
| P2 | CV upload with AI extraction | Sample candidates | "AI sometimes reads the CV wrongly" | A review-and-confirm step before saving to the profile |
| P3 | Match score + evidence | Sample recruiters | "Claims are not verified" | GitHub, LinkedIn and portfolio evidence; Verified GitHub badge |
| P4 | Recruiter dashboard | Sample recruiters | "Need a hiring process, not only a list" | Kanban pipeline, interviews, offers, notifications |
| P5 | Online test (basic MCQ) | Supervisor | "Easy to cheat" | Random questions and options, server timer, camera proctoring |
| P6 | Proctoring v1 | Test users | "Camera blocked on Android" | Device-specific camera help messages and a retry |
| P7 | Public launch (talquev.com) | Recruiters | "We want to post on our own site" | Share links, careers page, embeddable Apply button |
| P8 | Test builder | Recruiters | "Let me choose how many questions and pick them" | Generate N, select, add, publish |
| P9 | Proctoring v2 | Test users | "Phones and looking up are not caught" | Phone and person detection, up/down gaze, question swap on tab leave |
| P10 | UI polish | Users | Misaligned buttons, large contact cards, slow Google button | Alignment fixes, compact cards, faster Google sign-in, draggable chat button |

## 8.2 Feedback template (use with each prototype)
| Question | Rating 1–5 | Comment |
|---|---|---|
| The feature was easy to understand | | |
| The feature solved my problem | | |
| The design looked professional | | |
| I would use this in real hiring | | |
| What should change? | | |

## 8.3 Screens to capture for the report
1. Landing page and shared job link view.
2. Candidate: CV review, match-score preview, My applications with the progress tracker.
3. Recruiter: job cards (Share button, J001 code), ranked applicants (J001-C0001), pipeline board.
4. Test builder (generate N, pick questions) and the candidate test screen with the camera.
5. Integrity evidence photos as the recruiter sees them.
6. Admin: security events and fairness report.
