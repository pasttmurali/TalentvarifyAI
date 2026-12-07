# 03. Software Requirements Specification (SRS)

## 3.1 Actors
| Actor | Description |
|---|---|
| Visitor | Anyone who is not signed in. Browses jobs and opens shared links |
| Candidate | Job seeker with an account |
| Recruiter | Company user who posts jobs and manages hiring |
| Admin | Platform administrator |
| External systems | Google OAuth, Gemini AI, GitHub API, LinkedIn, Brevo email, MediaPipe (in the browser) |

## 3.2 Functional requirements

### Authentication and accounts
| ID | Requirement |
|---|---|
| FR-01 | Users register as a Candidate or Recruiter with an email OTP or Google sign-in |
| FR-02 | Users sign in with a password, an email OTP or Google. Sessions use expiring tokens |
| FR-03 | Users can reset their password by email OTP |
| FR-04 | Users can permanently delete their account and all their data |
| FR-05 | Visitors arriving from a shared job link see only the Candidate sign-up option |

### Candidate
| ID | Requirement |
|---|---|
| FR-10 | Upload a CV (PDF or DOCX). AI extracts skills, experience, education, projects and certificates for review |
| FR-11 | Edit the profile manually; add GitHub, LinkedIn and portfolio links; control profile-photo visibility |
| FR-12 | Search and filter jobs; preview the match score before applying |
| FR-13 | Apply to a job. The system stores a snapshot of the profile and an authoritative score |
| FR-14 | Track each application through its pipeline stages; open it from a notification |
| FR-15 | Take the online test with camera proctoring once the application reaches that stage |
| FR-16 | Accept or decline an offer; withdraw an application |

### Recruiter
| ID | Requirement |
|---|---|
| FR-20 | Create, edit and delete jobs. Each job gets a code (J001, ...) |
| FR-21 | View applicants ranked by AI match score. Each application has an ID (J001-C0001, ...) |
| FR-22 | Move candidates through configurable pipeline stages (Kanban) |
| FR-23 | Build the online test: choose how many questions to generate with AI, pick, add or remove questions, set the time limit, pass mark and questions per candidate, then publish |
| FR-24 | Schedule interviews (Jitsi link), record structured interview scores, override scores with a reason |
| FR-25 | Select, shortlist or reject candidates. Delete an application only after rejecting it |
| FR-26 | Review test integrity: events and evidence photos |
| FR-27 | Share a job link or careers-page link via WhatsApp, LinkedIn, Facebook, X or email, or embed an "Apply" button |

### Online assessment
| ID | Requirement |
|---|---|
| FR-30 | Each candidate gets randomised questions and option order |
| FR-31 | The timer runs on the server. Tests auto-submit at zero and can be taken only once |
| FR-32 | Leaving the tab or window is recorded, and the question on screen is replaced with an unused one |
| FR-33 | The camera AI detects: no face, more than one person, looking away (sideways, up or down), and a mobile phone. Each detection saves an evidence photo |
| FR-34 | Copy, paste, right-click and developer tools are blocked and recorded |

### Platform
| ID | Requirement |
|---|---|
| FR-40 | In-app notifications and email for stage changes, interviews, tests and offers |
| FR-41 | AI chat assistant to help users (draggable button) |
| FR-42 | Admin views users, security events and a fairness report |
| FR-43 | Public careers page per company (`/careers/<id>`) and job page (`/jobs/<id>`) |

## 3.3 Non-functional requirements
| ID | Category | Requirement |
|---|---|---|
| NFR-01 | Security | HTTPS only; trusted-origin check; rate limiting; IP blocking; security headers (CSP-style, `camera=(self)`) |
| NFR-02 | Privacy | Proctor photos encrypted with AES-256-GCM and deleted after 90 days; sensitive fields excluded from scoring |
| NFR-03 | Fairness | Weighted, explainable scoring; fairness report; recruiter overrides need a reason and are audited |
| NFR-04 | Performance | Pages load in under 3 s on 4G; API responses under 1 s except AI calls (≤ 45 s with a fallback) |
| NFR-05 | Availability | Cloud hosting (Vercel and Render); a question bank is used when the AI is unavailable |
| NFR-06 | Usability | Responsive design for mobile and desktop; clear error messages (for example, camera help per device) |
| NFR-07 | Maintainability | Modular routers and services; automated tests (pytest); documented code |
| NFR-08 | Auditability | Audit log for sensitive actions (deletions, overrides, photo views) |

## 3.4 Scoring model (default weights, editable per job)
| Component | Weight |
|---|---|
| Technical skills | 20 |
| Experience | 15 |
| Technical assessment (online test) | 15 |
| Structured interview | 15 |
| Projects | 10 |
| Job relevance | 10 |
| Education | 5 |
| Certifications | 5 |
| GitHub evidence | 5 |
| **Total** | **100** |

## 3.5 Constraints and assumptions
- Candidates need a browser with camera access (Chrome, Edge or Safari) for the online test.
- AI features depend on the Google Gemini API key and its quota.
- Free hosting tiers may add a short cold-start delay.
