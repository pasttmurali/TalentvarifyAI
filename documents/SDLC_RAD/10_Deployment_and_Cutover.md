# 10. Deployment and Cutover Plan

## 10.1 Environments
| Environment | Frontend | Backend | Database |
|---|---|---|---|
| Local development | `npm run dev` (Vite) | `uvicorn backend.main:app --reload` | MongoDB Atlas (dev) or local |
| Production | Vercel → https://www.talquev.com | Render (`talentvarifyai-3.onrender.com`) | MongoDB Atlas cluster (Oregon) |

## 10.2 Release process
1. Develop and test on the `main` branch.
2. Run `pytest` (backend) and `npm run build` (frontend).
3. Push `main`, then merge `main` into `prod` and push.
4. Vercel and Render deploy automatically from GitHub.
5. Smoke test the deployment:
   - the site loads;
   - `/api/health` returns 200;
   - login works;
   - an applicant list opens.

## 10.3 Domain and email (cutover tasks)
| Task | Setting |
|---|---|
| Domain | `talquev.com`, bought from Namecheap |
| Website DNS | A `@` → `76.76.21.21`; CNAME `www` → `cname.vercel-dns.com`; `talquev.com` redirects (308) to `www` |
| Google sign-in | Authorized JavaScript origins: `https://talquev.com`, `https://www.talquev.com` |
| Email sending | Brevo domain authentication: brevo-code TXT, DKIM CNAMEs `brevo1/brevo2._domainkey`, DMARC TXT |
| Email receiving | Namecheap email forwarding (admin@, noreply@ … → owner's mailbox) |
| Backend allow-list | `TRUSTED_ORIGINS` and `CORS_ORIGINS` include both domains |

## 10.4 Configuration (environment variables, names only)
`MONGODB_URI`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GOOGLE_CLIENT_ID`, `FRONTEND_URL`, `CORS_ORIGINS`, `MAIL_FROM`, Brevo SMTP/API keys, encryption key, `SEED_DEMO_DATA` (false in production), `MEETING_REMINDERS`.

> Secrets are stored only in Render's environment settings and the local `.env`, which is never committed to Git.

## 10.5 Data migration and cleanup at cutover
- Demo recruiter and candidate accounts were removed. Demo jobs were moved to the owner's recruiter account.
- On startup the backend backfills missing job codes (J001…) and application IDs (J001-C0001…).
- Proctor photos expire automatically after 90 days (TTL index).

## 10.6 Rollback
- **Frontend:** in Vercel, open Deployments and promote the previous deployment.
- **Backend:** in Render, open Deploys and roll back to the previous deploy.
- **Code:** `git revert <commit>`, then push `main` and `prod`.
- **Database:** Atlas backups or snapshots, depending on the plan.

## 10.7 Training and handover
- User manual (document 11) for candidates and recruiters.
- Short demo video (2–3 minutes) for each role.
- Admin guide: `documents/SECURITY.md`, `documents/RUN_GUIDE.md`.
