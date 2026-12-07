# 07. Design Diagrams

## 7.1 Class diagram (main domain objects)

```mermaid
classDiagram
    class User {
        +id: str
        +email: str
        +role: candidate|recruiter|admin
        +name: str
        +signIn()
        +deleteAccount()
    }
    class Candidate {
        +skills: list
        +experience: list
        +education: list
        +projects: list
        +uploadCV()
        +apply(job)
    }
    class Recruiter {
        +company: str
        +postJob()
        +shareLink()
        +changeStage(application)
    }
    class Job {
        +id: str
        +code: str
        +title: str
        +skills: str
        +scoringWeights: ScoreWeights
        +assessment: Assessment
        +stages(): list
    }
    class Application {
        +id: str
        +ref: str
        +status: str
        +pipelineStage: str
        +score: float
        +moveTo(stage)
        +reject()
        +delete()
    }
    class ScoreWeights {
        +technical_skills: 20
        +experience: 15
        +projects: 10
        +education: 5
        +certifications: 5
        +github_evidence: 5
        +job_relevance: 10
        +technical_assessment: 15
        +structured_interview: 15
    }
    class Assessment {
        +questions: list~Question~
        +duration_minutes: int
        +pass_mark: int
        +questions_per_candidate: int
        +generate(count)
        +publish()
    }
    class Question {
        +id: str
        +question: str
        +options: list
        +answer_index: int
        +topic: str
    }
    class AssessmentAttempt {
        +question_ids: list
        +deadline: datetime
        +integrity: dict
        +start()
        +replaceQuestion(id)
        +submit(answers)
    }
    class ProctorSnapshot {
        +image: encrypted
        +reason: str
        +expires_at: datetime
    }
    User <|-- Candidate
    User <|-- Recruiter
    Recruiter "1" --> "*" Job : posts
    Job "1" --> "*" Application : receives
    Candidate "1" --> "*" Application : submits
    Job "1" *-- "1" ScoreWeights
    Job "1" *-- "0..1" Assessment
    Assessment "1" *-- "*" Question
    Application "1" --> "0..1" AssessmentAttempt
    AssessmentAttempt "1" --> "*" ProctorSnapshot
```

## 7.2 Sequence diagram: Apply for a job

```mermaid
sequenceDiagram
    actor C as Candidate
    participant UI as React App
    participant API as FastAPI
    participant AI as Gemini AI
    participant DB as MongoDB
    C->>UI: Open job (list or shared link)
    C->>UI: Analyze & Apply
    UI->>API: POST /api/jobs/{id}/candidate-evaluation
    API->>DB: Load profile, CV, GitHub, LinkedIn evidence
    API->>AI: Evaluate candidate vs job
    AI-->>API: Scores + explanation (or fallback rules)
    API-->>UI: Preview match score
    C->>UI: Confirm application
    UI->>API: POST /api/applications
    API->>API: Recalculate authoritative score
    API->>DB: Insert application (ref J001-C0001)
    API-->>UI: Application created
    UI-->>C: Shows in "My applications"
```

## 7.3 Sequence diagram: Proctored online test

```mermaid
sequenceDiagram
    actor C as Candidate
    participant UI as Test page
    participant MP as MediaPipe (browser)
    participant API as FastAPI
    participant DB as MongoDB
    C->>UI: Accept rules, allow camera
    UI->>API: POST /assessment/start
    API->>DB: Create attempt (random questions, deadline)
    API-->>UI: Questions (no answers)
    loop every 0.75 s / 1.5 s
        UI->>MP: Analyse video frame
        MP-->>UI: faces, gaze, phone, persons
        alt violation (phone / 2 people / looking away / no face)
            UI->>API: POST /assessment/event
            UI->>API: POST /assessment/snapshot (photo)
            API->>DB: Store encrypted photo
        end
    end
    C->>UI: Leaves tab and returns
    UI->>API: POST /assessment/replace {question_id}
    API->>DB: Swap for an unused question
    API-->>UI: New question
    C->>UI: Submit
    UI->>API: POST /assessment/submit
    API->>DB: Score, save, notify recruiter
    API-->>UI: Result
```

## 7.4 Activity diagram: Recruiter hiring process

```mermaid
flowchart TD
    S([Start]) --> P[Post job]
    P --> SH[Share job link / careers page]
    SH --> W{Applications received?}
    W -- No --> SH
    W -- Yes --> R[Review AI-ranked applicants]
    R --> SC{Pass screening?}
    SC -- No --> RJ[Reject]
    SC -- Yes --> T[Move to Online Assessment]
    T --> BT[Build & publish test]
    BT --> TK[Candidate takes proctored test]
    TK --> TR{Passed & integrity OK?}
    TR -- No --> RJ
    TR -- Yes --> I[Schedule interviews]
    I --> IS[Record interview scores]
    IS --> D{Final decision}
    D -- Reject --> RJ
    D -- Select --> O[Send offer]
    O --> OA{Offer accepted?}
    OA -- Yes --> H([Hired])
    OA -- No --> E([End])
    RJ --> DEL{Delete record?}
    DEL -- Yes --> X[Delete application + related data]
    DEL -- No --> E
    X --> E
```

## 7.5 State diagram: Application lifecycle

```mermaid
stateDiagram-v2
    [*] --> Applied
    Applied --> Screening
    Screening --> OnlineAssessment
    OnlineAssessment --> TechnicalInterview
    TechnicalInterview --> HRInterview
    HRInterview --> Offer
    Offer --> Hired : accepted
    Offer --> Declined : declined
    Applied --> Rejected
    Screening --> Rejected
    OnlineAssessment --> Rejected
    TechnicalInterview --> Rejected
    HRInterview --> Rejected
    Applied --> Withdrawn : candidate withdraws
    Rejected --> Deleted : recruiter deletes
    Hired --> [*]
    Declined --> [*]
    Withdrawn --> [*]
    Deleted --> [*]
```

Internship jobs use a shorter pipeline: Applied → Screening → Online Assessment → Interview → Offer → Hired.

## 7.6 Data flow diagram (Level 0, context)

```mermaid
flowchart LR
    C[Candidate] -- CV, profile, applications, test answers --> S((Talquev System))
    S -- match score, progress, notifications, results --> C
    R[Recruiter] -- jobs, stage changes, tests, decisions --> S
    S -- ranked applicants, evidence, reports --> R
    A[Admin] -- user management --> S
    S -- security & fairness reports --> A
    S -- prompts --> G[Gemini AI]
    G -- extracted data, scores, questions --> S
    S -- emails --> B[Brevo]
    S -- evidence requests --> GH[GitHub / LinkedIn]
```

## 7.7 Data flow diagram (Level 1)

```mermaid
flowchart TB
    C[Candidate] --> P1[1.0 Manage profile & CV]
    P1 --> D1[(Candidate profile)]
    P1 --> G[Gemini]
    C --> P2[2.0 Apply & score]
    D1 --> P2
    D2[(Jobs)] --> P2
    P2 --> D3[(Applications)]
    R[Recruiter] --> P3[3.0 Manage jobs]
    P3 --> D2
    R --> P4[4.0 Hiring pipeline]
    D3 --> P4
    P4 --> D4[(Notifications)]
    D4 --> C
    C --> P5[5.0 Online assessment]
    D2 --> P5
    P5 --> D5[(Attempts & photos)]
    D5 --> P4
```
