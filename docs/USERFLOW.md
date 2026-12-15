# User flow

This describes the current checked-in experience, not proof that connected providers have passed end-to-end tests. Product rules are in [PRD](PRD.md), candidate voice is in [Voice and intent](VOICE_AND_INTENT.md), and evidence is in [Release evidence](RELEASE_EVIDENCE.md).

## Candidate journey

1. **Home.** The homepage introduces Aashik, states that the site is personal, provides referral lookup, status access, EA Careers, and a personal story.
2. **Role lookup.** The candidate submits an EA job ID or supported official listing URL. The server performs live lookup. Open roles show official details. Closed, unknown, invalid, reserved, or confirmed outcomes stop intake with a useful message.
3. **A few quick checks.** The candidate enters an email, answers prior application/referral, relationship, and location questions, chooses a relationship category, and sees that opportunity-source options are unavailable in this flow. Product stop conditions are not presented as EA policy.
4. **Your resume.** The candidate uploads PDF/DOCX. A server-side preview extracts contact fields and checks readability. The candidate sees a compact editable summary, adds remaining required profile details, and may expand optional notes, links, or files. These are in one screen.
5. **Review and send.** The candidate reviews their details and submits. Server-side checks and persistence remain authoritative. A generic `{ok:true}` response produces “Your request is in.” No internal identifier is shown. This is not an EA job application or completed referral.
6. **Status.** The candidate requests and verifies an email code. The screen displays only associated requests with candidate-safe statuses. Depending on the current status, the candidate can reply to a clarification, upload a requested resume correction, or withdraw a pending request.

```mermaid
flowchart TD
  H[Home] --> L[Check official EA role]
  L -->|Open and slot available| Q[A few quick checks]
  L -->|Closed, unknown, invalid, reserved, or filled| X[Explain outcome and stop]
  Q -->|Clear to continue| R[Resume, compact profile, optional showcase]
  Q -->|Prior application/referral, known person, or unresolved answer| X
  R --> V[Review and send]
  V -->|Server accepts and persists| C[Your request is in]
  V -->|Provider or validation failure| R
  C --> S[Verify email and check status]
  S -->|Clarification requested| M[Send a reply]
  S -->|Resume correction requested| U[Upload replacement resume]
  S -->|Pending request| W[Withdraw request]
```

## Candidate request state

```mermaid
stateDiagram-v2
  [*] --> RoleLookup
  RoleLookup --> Intake: Live open and slot available
  RoleLookup --> Stopped: Closed, unknown, invalid, reserved, or confirmed
  Intake --> Submitted: Server accepts request
  Intake --> Intake: Correctable validation or provider failure
  Submitted --> Clarification: Owner asks a question
  Submitted --> CorrectionRequired: Owner requests resume correction
  Submitted --> Review: Ready for private owner review
  Clarification --> Review: Candidate reply accepted
  CorrectionRequired --> Review: Replacement resume accepted
  Submitted --> Withdrawn: Candidate withdraws while pending
  Clarification --> Withdrawn: Candidate withdraws while pending
  Review --> Withdrawn: Candidate withdraws while pending
  Review --> SelectedPendingSubmission: Owner selects and reserves role slot
  Review --> NotSelected: Owner declines
  SelectedPendingSubmission --> ReferralConfirmed: Owner confirms successful manual EA submission
  SelectedPendingSubmission --> Review: Owner releases reservation
  ReferralConfirmed --> [*]
  NotSelected --> [*]
  Withdrawn --> [*]
```

## Owner journey

1. Sign in with the configured Supabase Auth identity. Owner APIs verify the session and exact configured owner ID.
2. Review applications grouped by role. Assessments are advisory. Private notes remain owner-only.
3. Decide to review further, request clarification/correction, or decline. Notifications are separate and require an approved preview.
4. Select one candidate to reserve the role's single slot.
5. Submit manually through EA's internal portal. Record confirmation only after success or release the reservation if no referral was made.
6. Approve candidate messages explicitly. Claim delivery only after provider confirmation.

## Recovery and constraints

- Same candidate and role retries must be idempotent. The success response is generic and ID-free, including an existing same-role request.
- Email-code delivery, private uploads, database concurrency, candidate recovery, notification delivery, and owner actions need isolated provider-backed UAT. Automated tests alone do not prove these paths.
- Never automate EA portal submission, scrape LinkedIn, or read LinkedIn messages.
