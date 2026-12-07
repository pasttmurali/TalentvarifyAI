# 04. Use Case Diagram and Use Case Descriptions

## 4.1 Use case diagram

```mermaid
flowchart LR
    V([👤 Visitor])
    C([👤 Candidate])
    R([👤 Recruiter])
    A([👤 Admin])
    G([⚙ Gemini AI])
    M([⚙ Email - Brevo])

    subgraph Talquev System
        UC1((Browse jobs / careers page))
        UC2((Register / Sign in))
        UC3((Upload CV & manage profile))
        UC4((Apply for job))
        UC5((Track application))
        UC6((Take proctored online test))
        UC7((Respond to offer))
        UC8((Post / edit job))
        UC9((Share job link))
        UC10((Review ranked applicants))
        UC11((Manage hiring pipeline))
        UC12((Build online test))
        UC13((Schedule interview))
        UC14((Reject / delete application))
        UC15((View integrity evidence))
        UC16((Manage users & security))
        UC17((View fairness report))
        UC18((Ask AI assistant))
    end

    V --- UC1
    V --- UC2
    C --- UC3
    C --- UC4
    C --- UC5
    C --- UC6
    C --- UC7
    C --- UC18
    R --- UC8
    R --- UC9
    R --- UC10
    R --- UC11
    R --- UC12
    R --- UC13
    R --- UC14
    R --- UC15
    R --- UC18
    A --- UC16
    A --- UC17

    UC3 -. uses .-> G
    UC4 -. uses .-> G
    UC12 -. uses .-> G
    UC11 -. notifies .-> M
    UC13 -. notifies .-> M
    UC4 -. include .-> UC2
    UC6 -. include .-> UC5
```

> Mermaid has no native use-case notation. Ovals are use cases, rounded boxes are actors, and dotted arrows are «include» or «uses» relations. For a strict UML drawing, redraw this in draw.io or StarUML using the same actors and use cases.

## 4.2 Use case descriptions

### UC4: Apply for job
| Field | Detail |
|---|---|
| Actor | Candidate |
| Precondition | Signed in; profile has skills (from a CV or entered manually) |
| Main flow | 1. Candidate opens a job (from the list or a shared link). 2. Clicks **Analyze & Apply**. 3. System shows the match-score preview. 4. Candidate confirms. 5. System stores the application with a profile snapshot, authoritative score and ID (J001-C0001). 6. Recruiter sees it in the ranked list |
| Alternate | 2a. Not signed in: sign-in prompt (candidate only), then return to the job. 4a. Already applied: message shown |
| Postcondition | Application in stage **Applied** |

### UC6: Take proctored online test
| Field | Detail |
|---|---|
| Actor | Candidate |
| Precondition | Application is at the **Online Assessment** stage; recruiter has published the test |
| Main flow | 1. Candidate reads and accepts the test rules. 2. Allows the camera. 3. Starts the test (server timer begins). 4. Answers randomised questions. 5. Submits, or the test auto-submits at zero. 6. System scores it and notifies the recruiter |
| Exceptions | Leaves the tab: event recorded, photo taken, current question replaced. Phone, another person or looking away detected: warning and evidence photo. Camera off: recorded |
| Postcondition | Score stored as the technical-assessment component |

### UC12: Build online test
| Field | Detail |
|---|---|
| Actor | Recruiter |
| Main flow | 1. Opens **Hiring pipeline → Online test**. 2. Enters how many questions to generate. 3. AI returns draft questions. 4. Recruiter ticks the ones to keep and adds them. 5. Adds or edits questions manually. 6. Sets time limit, pass mark and questions per candidate. 7. **Save & publish** |
| Alternate | 3a. AI unavailable: questions come from the built-in question bank |
| Postcondition | Test is live for candidates at that stage |

### UC9: Share job link
| Field | Detail |
|---|---|
| Actor | Recruiter |
| Main flow | 1. Clicks **Share** on a job, or **Careers page link**. 2. Copies the link, shares it to social media, or copies the embeddable "Apply on Talquev" button code |
| Postcondition | Visitors opening the link see the job details and sign up as candidates |

### UC14: Reject and delete application
| Field | Detail |
|---|---|
| Actor | Recruiter |
| Main flow | 1. Opens **Review Details**. 2. Clicks **Reject**. 3. A **Delete** button appears. 4. Recruiter confirms. 5. System deletes the application and its tests, photos, interviews and evaluations, and writes an audit entry |
| Business rule | Only rejected applications can be deleted (also enforced on the server) |
