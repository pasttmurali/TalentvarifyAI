# 05. System Architecture

## 5.1 High-level architecture (three tiers, cloud-hosted)

```mermaid
flowchart TB
    subgraph Client["Client tier: browser (desktop / mobile)"]
        UI["React 18 SPA<br/>Vite + Tailwind CSS"]
        MP["MediaPipe AI (in browser)<br/>Face Landmarker + Object Detector"]
        UI --- MP
    end

    subgraph Edge["Vercel (www.talquev.com)"]
        CDN["Static hosting + CDN<br/>SPA fallback, security headers"]
        RW["Rewrites: /api/* and /uploads/* → Render"]
    end

    subgraph App["Application tier: Render"]
        API["FastAPI (Python)<br/>uvicorn"]
        SEC["Security layer<br/>origin check · rate limit · IP block · audit"]
        RT["Routers<br/>auth · jobs · applications · hiring pipeline<br/>assessment · admin · chat"]
        SV["Services<br/>CV parsing · scoring · evidence · fairness · mailer"]
        API --> SEC --> RT --> SV
    end

    subgraph Data["Data tier"]
        DB[("MongoDB Atlas<br/>database: talentverify")]
    end

    subgraph Ext["External services"]
        GEM["Google Gemini<br/>CV extraction · scoring · questions · chat"]
        GO["Google OAuth<br/>sign-in"]
        GH["GitHub API<br/>evidence"]
        LI["LinkedIn<br/>evidence"]
        BR["Brevo<br/>transactional email"]
        JI["Jitsi Meet<br/>interview links"]
    end

    UI -->|HTTPS| CDN
    CDN --> RW -->|HTTPS| API
    SV --> DB
    SV --> GEM
    SV --> GH
    SV --> LI
    SV --> BR
    UI --> GO
    UI -.-> JI
```

## 5.2 Layers
| Layer | Technology | Responsibility |
|---|---|---|
| Presentation | React 18, Vite, Tailwind, lucide-react | Pages, dashboards, forms, proctoring UI |
| In-browser AI | MediaPipe Tasks Vision | Face, gaze and phone detection. Video never leaves the device |
| Edge | Vercel | HTTPS, CDN, routing, `Permissions-Policy: camera=(self)` |
| API | FastAPI, Pydantic | REST endpoints, validation, authentication |
| Security | Custom middleware | Trusted origins, `X-Requested-With`, rate limits, blocked IPs, audit logs |
| Business logic | Python modules: `hiring_pipeline`, `enterprise_evaluation`, `cv_normalization`, `github_evidence`, `fairness_report` | Scoring, pipeline, assessments |
| Persistence | MongoDB Atlas (PyMongo) | Collections described in document 06 |
| Integration | Gemini REST, Brevo, Google OAuth, GitHub | AI, email, identity, evidence |

## 5.3 Deployment view

```mermaid
flowchart LR
    Dev["Developer PC<br/>VS Code + Git"] -->|git push main / prod| GHB["GitHub repo"]
    GHB -->|auto deploy| VC["Vercel<br/>frontend build"]
    GHB -->|auto deploy| RD["Render<br/>backend service"]
    RD --> AT[("MongoDB Atlas<br/>Oregon")]
    NC["Namecheap DNS<br/>talquev.com"] -->|A / CNAME| VC
    NC -->|TXT / DKIM / DMARC| BRV["Brevo email"]
```

## 5.4 Key design decisions
1. **SPA with an API proxy.** The browser calls only `www.talquev.com`, and Vercel forwards `/api` to Render. This keeps a single origin and simple CORS.
2. **Proctoring AI runs in the browser.** This protects privacy: only small evidence photos are uploaded, and they are encrypted.
3. **AI with a fallback.** Every Gemini call has a deterministic fallback (rule-based scoring, question bank), so the system keeps working when the AI is down.
4. **Document database.** A flexible schema suits fast-changing requirements in RAD.
5. **Server-side authority.** Scores, timers and test answers are decided on the server. The client never receives the correct answers.
