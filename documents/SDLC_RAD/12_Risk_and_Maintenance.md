# 12. Risk Management and Maintenance Plan

## 12.1 Risk register
| ID | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R1 | AI (Gemini) unavailable or quota exceeded | Medium | High | Rule-based fallback scoring; built-in question bank; timeouts |
| R2 | AI bias in scoring | Medium | High | Sensitive fields excluded; weighted, explainable components; fairness report; overrides need a reason |
| R3 | Data breach | Low | High | HTTPS; hashed passwords and session tokens; AES-256-GCM photo encryption; role checks; audit logs |
| R4 | Cheating in online tests | High | Medium | Random questions and options, server timer, question swap, camera AI, evidence photos |
| R5 | False proctoring alerts | Medium | Medium | Alerts need the condition to last (about 2–3 s); the recruiter reviews photos before deciding |
| R6 | Free-tier hosting cold starts | High | Low | Health checks; cached Google client ID; loading states |
| R7 | Scope creep (RAD) | High | Medium | Timeboxed iterations; prioritised backlog |
| R8 | Email marked as spam | Medium | Medium | Brevo with DKIM, DMARC and SPF; verified sender |
| R9 | Camera blocked on devices | Medium | Medium | Device-specific help messages; `camera=(self)` permission policy |
| R10 | Domain or account expiry | Low | High | Auto-renew; verified registrant contact |

## 12.2 Maintenance plan
| Type | Activity | Frequency |
|---|---|---|
| Corrective | Fix bugs reported by users or found in logs | As needed |
| Adaptive | Update dependencies (FastAPI, React, MediaPipe) and the Gemini model | Monthly |
| Perfective | New features from feedback | Each RAD iteration |
| Preventive | Review security events, rotate keys, check backups and TTL cleanup | Monthly |

## 12.3 Future enhancements
- Video interview recording with AI summaries.
- Subscription plans for companies.
- Integration with LinkedIn Jobs and ATS systems.
- Native mobile app.
- Multi-language user interface (Tamil and Sinhala).
