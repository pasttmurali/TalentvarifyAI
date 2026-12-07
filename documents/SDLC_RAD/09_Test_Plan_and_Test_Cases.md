# 09. Test Plan and Test Cases

## 9.1 Test strategy
| Level | How | Tools |
|---|---|---|
| Unit tests | Backend logic: scoring, CV parsing, validation, security, proctoring, pipeline | `pytest` (`backend/tests/`, 19 test files) |
| Integration tests | API endpoints with the database | `pytest` + test client |
| System tests | End-to-end flows in a browser | Manual, Chrome desktop and Android |
| User acceptance tests (UAT) | Real candidates, recruiters and supervisor | Feedback form (doc 08) |
| Security tests | Origin check, rate limit, authorisation, upload validation | `test_security_layer.py`, manual checks |

Run the backend tests with:
```bash
cd backend
pytest -q
```

## 9.2 Automated test files
| File | Covers |
|---|---|
| `test_auth_verification.py` | Sign-up, OTP, login rules |
| `test_security_layer.py` | Trusted origins, rate limits, blocking |
| `test_validation.py`, `test_error_handling.py` | Input validation, safe errors |
| `test_cv_pipeline.py`, `test_cv_extraction_hardening.py`, `test_cv_completeness.py`, `test_cv_skill_extraction_enhanced.py` | CV upload and AI extraction |
| `test_skill_matching.py`, `test_job_match_service.py`, `test_unified_scoring.py`, `test_cross_field_evaluation.py` | Matching and scoring |
| `test_profile_enrichment.py`, `test_candidate_repository.py` | Profile data |
| `test_hiring_pipeline.py` | Stages, interviews, offers |
| `test_assessment_serialization.py`, `test_proctoring.py` | Online test, integrity |
| `test_fairness_report.py` | Fairness metrics |
| `test_storage.py` | File storage |

## 9.3 System test cases
| ID | Test case | Steps | Expected result | Result |
|---|---|---|---|---|
| TC-01 | Register a candidate with email OTP | Create account → Candidate → email → enter code | Account created, dashboard opens | Pass / Fail |
| TC-02 | Google sign-in | Sign in with Google | Signed in with the correct role | |
| TC-03 | Wrong password | Enter a wrong password | Error message; no login | |
| TC-04 | CV upload | Upload a PDF CV | Extracted details shown for review | |
| TC-05 | Apply for a job | Analyze & Apply → confirm | Application listed, ID J00X-C000Y | |
| TC-06 | Duplicate apply | Apply to the same job again | "Already applied" message | |
| TC-07 | Shared job link | Open `/jobs/<id>` while signed out | Job details popup; sign-up shows Candidate only | |
| TC-08 | Careers page | Open `/careers/<recruiterId>` | Only that company's jobs, "Careers at X" | |
| TC-09 | Post a job | Recruiter → Post New Job | Job card with a J00X code | |
| TC-10 | Generate test questions | Enter 5 → Generate | 5 draft questions to pick from | |
| TC-11 | Publish test | Pick → Add → Save & publish | Status "Test is live" | |
| TC-12 | Test timer | Start the test; wait until the time ends | Auto-submitted | |
| TC-13 | Leave tab during the test | Switch tab, return | Warning; question replaced; event recorded | |
| TC-14 | Phone detection | Show a phone to the camera | Warning; "phone detected" photo saved | |
| TC-15 | Second person | Another person enters the frame | Warning; photo saved | |
| TC-16 | Looking away | Look up, down or sideways for more than 2 s | Warning; photo saved | |
| TC-17 | Copy/paste block | Press Ctrl+C in the test | Blocked; recorded | |
| TC-18 | Reject then delete | Reject an application → Delete | Delete button appears only after rejecting; record removed | |
| TC-19 | Delete without rejecting (API) | Call the delete endpoint on an Applied application | HTTP 409 "Reject this application before deleting it" | |
| TC-20 | Notification click | Candidate clicks a notification | Opens that application's progress tracker | |
| TC-21 | Untrusted origin | API call from another site | HTTP 403 | |
| TC-22 | Account deletion | Profile → Delete account → type DELETE | Account and data removed | |
| TC-23 | Mobile layout | Open on a phone | Usable layout, no overflow | |
| TC-24 | AI unavailable | Disable the Gemini key | Fallback scoring and question bank used | |

## 9.4 Acceptance criteria
- All critical test cases (TC-01, 05, 07, 11, 12, 13, 18, 21) pass.
- No high-severity defects open.
- At least 80% of UAT ratings are 4 or 5.
