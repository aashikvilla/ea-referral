# EA Referral Assistant: End-to-End User Flow

**Status:** Updated flow — account-free email identity and optional saved-profile prefill are implemented; production migration applied, app deployment pending
**Date:** 28 November 2026
**Audience:** Product owner and implementing engineer

> This flow supersedes the prior November 27 draft and conflicts in the PRD. The production database enforces email identity and the one-submitted-role-per-candidate rule. The updated app flow is not deployed yet.

## 1. Product goal and rules

A candidate enters an EA job ID or official EA Careers listing URL and the email they want to use. The assistant checks EA's live listing before checking for saved profile details or asking for other personal information. It proceeds only when the current official listing can be verified as open and the referral slot is available. A closed listing or an inconclusive check does not create a referral request.

Rules:

1. **Check EA live on every job lookup.** Do not use a previously stored availability value or an owner-entered override to skip the live check.
2. **Do not create a job row for a lookup, a closed role, an unknown result, or an abandoned form.** The canonical job ID stays in the request/browser flow only until an application is accepted.
3. **Create or reuse the job record only as part of the first accepted candidate submission for that role.** Other candidates for that same role link to the same job record for comparison and slot coordination. A normalized candidate email may have only one submitted role.
4. **Recheck EA live at final submission.** Recheck the database slot and duplicate state in the same finalization path. If the listing has closed, the service is unavailable, the slot has changed, or the candidate already submitted another role, do not accept a new application.
5. **Unknown means “couldn’t verify,” not open or closed.** Explain how to check directly on EA Careers and offer retry.
6. **Show official EA links in all listing outcomes.** Link to the role-specific EA page when the ID is valid, and show the general [EA Careers portal](https://jobs.ea.com/en_US/careers) as a fallback.
7. **An open listing is not a promise of referral or employment.** The owner remains responsible for selection and manual submission through EA's portal.

**Persistence boundary from the owner's clarification:** a lookup or started/abandoned form does not create a job row. Create or reuse the job only when the candidate completes and submits the full request successfully. Different candidates for the same EA role share the job row; the same candidate cannot submit another role.

## 2. Candidate journey at a glance

```mermaid
flowchart TD
  A[Open assistant or shared referral link] --> B[Enter EA job ID and email]
  B --> C{Job ID is supported and email is valid?}
  C -->|No| C1[Explain accepted format; no external request or database write]
  C -->|Yes| D[Server checks the current official EA listing]
  D --> E{Can current status be established?}
  E -->|Open| F{Official evidence identifies this same job and says it is current?}
  F -->|No / mixed| G[Unknown result; show role link, Careers portal, Retry]
  F -->|Yes| H[Show open status, checked time, listing title if verified, and official links]
  E -->|Closed / removed| I[Explain role may be closed; show official links; stop]
  E -->|Timeout / blocked / malformed / unavailable| G
  H --> J{Existing submitted referral slot?}
  J -->|Confirmed| K[Explain this referral slot is filled; no new request]
  J -->|Reserved| L[Explain intake is temporarily paused; no new request]
  J -->|No| M[Check for saved profile and send a code if available]
  M --> N{Candidate verifies code for prefill?}
  N -->|Yes| P[Prefill saved details]
  N -->|No / skip| P1[Continue with blank details]
  P --> Q[Show eligibility checks and collect details]
  P1 --> Q
  Q --> R{Eligible to continue under configured policy?}
  R -->|No / needs owner clarification| O[Show reason or owner contact path; no request saved]
  R -->|Yes| S[Check resume and optional evidence]
  S --> T[Show complete review and privacy / no-guarantee notice]
  T --> U[Candidate submits]
  U --> V[Recheck live listing, slot, and duplicate state]
  V -->|Any check fails| W[Explain outcome; save no accepted application; offer EA links]
  V -->|All checks pass| X[Persist application and linked job together]
  X --> Y[Confirm receipt and tell candidate the owner will review]
  Y --> Z[Owner reviews and compares applicants by job]
  Z --> AA[Owner accepts or rejects with a review reason]
  AA --> AB[Owner reserves one candidate and manually submits via EA portal]
  AB --> AC{Owner confirms EA submission succeeded?}
  AC -->|No| AD[Keep request under review or release reservation with an update]
  AC -->|Yes| AE[Record confirmed referral and prepare candidate updates]
  AE --> AF[Owner previews and approves notification sends]
  AF --> AG[Show actual send result; preserve status if delivery fails]
```

## 3. Detailed candidate flow

### 3.1 Entry and job ID validation

**Entry points:** the assistant home page, a generic referral link, or a role-specific link. A role-specific link may prefill the job ID; it does not mean the ID is in the database or that the role is still open.

The candidate can paste a numeric EA job ID or a supported official EA Careers URL. The server normalizes equivalent supported links to one canonical key such as `EA:216652`. It constructs the lookup URL from the validated numeric ID and the fixed official host; it does not fetch an arbitrary URL supplied by the visitor.

| Input case                                        | Candidate-facing result                                            | Persistence                       |
| ------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------- |
| Valid numeric ID                                  | Start live lookup                                                  | No job row or candidate record    |
| Valid supported EA Careers URL                    | Extract ID and start live lookup                                   | No job row or candidate record    |
| Empty, malformed, unsupported path, or non-EA URL | Explain the accepted format and let the visitor correct it         | No external lookup and no job row |
| URL whose ID cannot be safely matched             | Reject it; ask for the numeric ID or a link copied from EA Careers | No job row                        |

### 3.2 Live EA Careers check

The server checks the current public EA listing on each lookup. The check is bounded by a request timeout, response-size limit, safe redirect rules, and request throttling. Raw HTML and technical error detail are not shown to the candidate or persisted as a job record.

The availability adapter must use evidence that is authoritative enough to distinguish the requested role from a generic page, anti-bot page, search result, or an unrelated redirect. A page returning HTTP 200 or displaying an Apply link alone is not enough to say the job is open. If EA provides no reliable public status interface, the product must say it cannot verify rather than imply certainty.

| Live result                                                                                 | Experience and next step                                                                                                                                                                                                                                     | Job ID persistence |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------ |
| **Open, positively identified**                                                             | Show “This role is currently listed on EA Careers,” the verified title/location where available, when it was checked, and the direct official listing link. Continue to the internal slot check. Explain that an open listing does not guarantee a referral. | None yet           |
| **Closed or removed, positively established**                                               | Say “This role may have closed or been removed from EA Careers. No request was submitted.” Link to the role page and [EA Careers](https://jobs.ea.com/en_US/careers). Offer a new lookup.                                                                    | None               |
| **Not enough official evidence**                                                            | Say “I couldn’t confirm whether this role is still open. No request was submitted.” Show both official links and Retry. Do not label it closed.                                                                                                              | None               |
| **Timeout, rate limit, network/provider error, blocked/challenge page, malformed response** | Same safe unknown message; do not expose provider internals. Offer Retry after a short wait and the official portal link.                                                                                                                                    | None               |
| **EA listing redirects outside the official careers host**                                  | Stop the automated check and show a safe official careers link; do not follow or trust the external destination.                                                                                                                                             | None               |
| **Mixed or conflicting listing evidence**                                                   | Treat as unknown. Explain that the assistant could not confirm status and direct the candidate to EA Careers.                                                                                                                                                | None               |

**Suggested copy — confirmed closed:**  
“This role may have closed or been removed from EA Careers, so I can’t take a referral request for it. You can check the role page or look for another opening on the [EA Careers portal](https://jobs.ea.com/en_US/careers). No request was submitted.”

**Suggested copy — unknown:**  
“I couldn’t confirm whether this role is still open on EA Careers. No request was submitted. Please check the [EA Careers portal](https://jobs.ea.com/en_US/careers), open the role directly, or try again later.”

**Suggested copy — open:**  
“EA Careers currently lists this role. Check the official role page for the latest details. You can continue with a referral request, but a referral is not guaranteed.” Show a direct role link only when the server has a safe, verified official URL; otherwise show the [EA Careers portal](https://jobs.ea.com/en_US/careers).

### 3.3 Existing application and referral-slot check

Only after a positive live result, check the database for a job row that exists because at least one candidate previously submitted a request. The public response must not reveal other applicants' identities, details, or counts.

- **No prior accepted submission/job row:** there is no existing slot to block; continue to candidate checks.
- **An owner has reserved the slot:** say intake is temporarily paused for this role. Do not say a referral was submitted. Offer the official listing and Careers links.
- **A referral is confirmed:** say this referral slot is no longer available and the candidate can look for another opening or contact another EA employee. Do not identify the referred candidate.
- **The slot/job data is unavailable or inconsistent:** fail closed with a retry message; do not create a second job row or accept a request.

The current policy is the owner's one-referral-per-role practice, not a claim about an EA-wide rule.

### 3.4 Eligibility questions and intentional exits

Ask only after the role is verified open and the slot is available. Use the current configured questions and plain wording. Do not invent EA policy from the candidate's answer.

- Ask whether the candidate has previously applied or been referred for the same role only as supported by verified policy. A “yes” that is not a confirmed stop condition goes to owner clarification; it must not be silently treated as disqualification.
- Ask whether the candidate personally knows the owner. If yes, show the direct-contact path and explain this public form is not the right route. This does not reserve a slot or promise a referral.
- Ask whether they are in one of the locations listed on the current EA listing. If location eligibility is unclear, explain what the listing says and route to owner clarification rather than invent a geography rule.
- If the candidate chooses not to continue, end without creating an application or job row.

Every intentional stop offers a way back to the official listing and [EA Careers](https://jobs.ea.com/en_US/careers) where useful. Do not persist candidate answers for a request that was never submitted. Anonymous aggregate funnel measurement must not include a durable job ID before submission.

### 3.5 Email and saved-profile prefill

Candidate applications do not require an account or email code. After the live role check, the server looks for a saved profile by normalized email and sends a one-time code if one exists. The response and message stay generic. The candidate can use a valid code to prefill or skip prefill and enter details manually. Status access still requires a one-time email code.

- Valid, unexpired one-time code: prefill saved details; show the short message asking the candidate to review and update them.
- Incorrect or expired code: explain and allow a bounded retry/resend; the candidate can continue entering details manually.
- Email delivery unavailable: explain that prefill/status verification is unavailable; a new candidate can still complete the form without prefill.
- Existing email with a submitted application for this same role: return the existing application rather than create a duplicate. Require email-code verification before showing status or saved profile data.

Collect only the fields needed for the referral request and current EA form mapping: first and last name, email, phone, country, current title/company if required, relationship to the owner, and eligibility answers. The resume email must match the form email. State who reviews it, how it is used, and that submitting does not guarantee referral or employment.

### 3.6 Resume and optional supporting evidence

Only ask for a resume after the candidate has passed the live listing and basic eligibility checks. Explain that built-in file checks validate supported PDF/DOCX structure and readable contact fields; they are not antivirus scanning and do not guarantee that EA's portal will parse the file.

- Unsupported type, oversized file, malformed/active content, or failed bounded parsing: reject that file safely and explain how to provide a supported replacement. Do not create the job row.
- Missing first name, last name, email, or phone in extracted text: identify the missing fields, ask for a corrected resume, and let the candidate retry. Typing a field into the form does not mean it appears in the resume.
- Parser/storage service unavailable: explain the temporary problem and allow retry; do not claim an upload succeeded until storage confirms it.
- Valid readable resume: continue to review. Do not send the resume to an AI provider automatically. If the owner later requests an advisory assessment, follow the application's AI notice and existing redaction rules.
- Optional showcase note, links, or files may be skipped entirely without a score penalty. Validate URL schemes/hosts and limits at the server boundary. Optional evidence does not increase a candidate's coverage score by being present alone.

**Proposed persistence boundary:** Keep the job ID and candidate form in transient page/request state until final submission. At final submission, re-run listing and slot checks, validate the files, write private objects, and create/reuse the job row plus application records. If any persistence step fails, remove newly staged objects and report that no request was received. This avoids a job row for a visitor who merely checks availability or abandons the form.

> **Privacy/implementation decision for review:** The current upload endpoint persists a resume row tied to a pre-existing job row before application submission. The proposed rule requires changing that boundary. Decide whether to hold the candidate's files only in browser memory until final submission, or to use short-lived private temporary storage with automatic cleanup. Temporary storage needs an explicit expiry, cleanup, and privacy policy; this draft assumes no durable job/application row before submission.

### 3.7 Review and final submission

Before submission, show a complete review of candidate-provided details, eligibility answers, resume readiness, optional items, and the exact official listing link. Let the candidate go back and correct information. Present the privacy notice and no-guarantee statement at this point as well as before file upload.

When the candidate presses **Submit request**, the server:

1. Revalidates the payload, authenticated candidate, and upload ownership.
2. Calls the live EA availability provider again; it does not rely on the earlier lookup response, a browser value, a manual override, or a cached availability value.
3. Reads the existing job/slot and candidate/job duplicate state.
4. Confirms the role remains positively open and the slot is not paused, reserved, or confirmed.
5. Validates and stores the resume and optional files using private storage, with compensating cleanup if a later database write fails.
6. In one database transaction/RPC, reuses the matching canonical job row or creates it, creates the candidate/application linkage, records the live-check timestamp/evidence, and applies duplicate and one-slot constraints.
7. Returns success only after the database confirms the accepted application.

| Final-submit outcome                                                   | Result                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Listing is now closed                                                  | Reject submission, create no job row/application, and show the closed-role copy plus EA links.                                                                                                                                |
| Live check is unknown/unavailable                                      | Reject submission without creating the job row/application; offer retry and EA links.                                                                                                                                         |
| Another candidate/owner reserved or confirmed the slot during the form | Reject as no longer available. Do not reveal the other candidate; offer the official links.                                                                                                                                   |
| Same candidate already submitted for this role                         | Return that candidate's existing application/status after identity verification; do not duplicate or overwrite.                                                                                                               |
| Same candidate already submitted for a different role                  | Reject the second role request with a clear “already applied for another role” message; preserve the existing request. Enforce atomically under the candidate lock.                                                           |
| Two first submissions race for an unseen job                           | Canonical-ID uniqueness plus a transaction allows one job row and links valid applications safely. Enforce the one-slot rule separately; do not reject all comparison submissions just because one application arrived first. |
| Invalid resume or optional file                                        | Return targeted correction feedback; do not claim submission. Do not create a job row.                                                                                                                                        |
| Storage or database write fails                                        | Compensate by removing staged files where possible; show a safe failure and provide retry. Never show success before confirmed persistence.                                                                                   |
| Network response is lost after database commit                         | Retry with an idempotency key; return the already-created application to the verified candidate instead of creating a duplicate.                                                                                              |

If a listing closes in the tiny interval after the final live check but before the database transaction commits, no public checker can guarantee the external state did not change. Record the exact check time, keep the interval short, and recheck before the owner's manual EA submission. Do not describe a previous positive check as a guarantee that EA will accept a referral.

### 3.8 Receipt and candidate status

After confirmed persistence, show a receipt with the role title/ID, submission time, and a private route for the signed-in candidate to see only their own status. The message says the request is received and pending owner review; it does not say an EA referral was submitted.

- If the browser closes after success, the candidate can request an email code on the status page and view the same application after verification.
- If notification delivery is configured, report an email as sent only after the provider confirms it. If delivery fails, retain the application/status and show a safe retry/support path.
- The candidate can request correction only through the authenticated, owner-approved correction flow. Resume replacement invalidates the previous evidence assessment.
- A verified deletion request follows the configured data deletion policy; it does not silently erase referral/audit records that must be retained. The retention rules need owner/legal review.

## 4. Owner journey through completion

1. **Review new requests.** The private owner dashboard groups accepted applications by canonical EA job ID. The job record exists because at least one application was accepted. It stores the minimum EA listing snapshot needed for comparison and referral preparation, along with its source URL and checked-at value. It is not an admin-created registry of jobs awaiting candidates.
2. **Check live status again.** Before comparing or preparing a role for referral, refresh the official listing. If open status cannot be confirmed, label the role unknown and pause new intake; keep already-submitted candidate applications for review. If confirmed closed, mark intake closed and show the role/portal link in candidate-facing status.
3. **Compare candidates.** The owner sees each applicant's resume readiness, answers, optional evidence, and advisory evidence-coverage assessment. AI never decides whom to refer; no score is a probability or a hiring decision. The owner can review without running an AI assessment.
4. **Reserve one candidate.** Reserving pauses new intake for the role. Other candidates see a private, neutral status; candidate names, comparison data, and counts are never exposed to one another.
5. **Prepare the manual EA action.** Show the owner the verified EA role page and portal links, candidate-submitted fields, private resume download, unresolved corrections, and copy controls. Do not automate or scrape the EA referral portal.
6. **Owner submits manually.** The owner opens EA's portal and completes the referral. If the portal rejects the candidate or the role is gone, the owner records that outcome, releases or closes the reservation deliberately, and provides a truthful status update.
7. **Confirm only after success.** The owner marks a referral confirmed only after personally seeing a successful EA portal submission. Persist an audit event. A reservation or selected candidate is not a confirmed referral.
8. **Notify deliberately.** Preview the selected-candidate message and the messages for other applicants, review recipient counts and exclusions, then explicitly send. Confirm success only for recipients the email provider confirms. Failed sends remain visible/retryable without undoing the referral status.
9. **Close out the role.** No further public applications are accepted after the slot is confirmed. Applicants receive a respectful, accurate status. Keep application-linked job data only according to the retention/deletion policy.

## 5. End states and copy requirements

Every path ends in an understandable state, tells the visitor whether a request was actually created, and gives a next step. Never imply the owner or EA acted when they did not.

| End state                             |                        Request saved? | Required next step/link                                    |
| ------------------------------------- | ------------------------------------: | ---------------------------------------------------------- |
| Invalid ID/URL                        |                                    No | Correct the ID; link to EA Careers                         |
| Closed/removed role                   |                                    No | Check other roles on EA Careers                            |
| Unknown listing / EA unavailable      |                                    No | Open EA Careers or retry later                             |
| Slot reserved/confirmed               |                        No new request | Contact owner or another EA employee; link to role/Careers |
| Eligibility stop/owner clarification  |                                    No | Explain the specific answer and safe contact path          |
| Candidate exits or abandons form      |                                    No | No durable job record; candidate can start again           |
| Candidate fixes resume then submits   |               Yes, after final checks | Receipt and private status                                 |
| Successful first request for the role |                                   Yes | Create job row linked to application; receipt/status       |
| Repeat submission by same candidate   |                 Existing request only | Open their existing status; do not duplicate               |
| Final recheck fails                   |                        No new request | Explain changed availability and provide official links    |
| EA referral manually confirmed        | Existing application/referral updated | Notify only after owner confirmation; show accurate status |
| Email send fails                      |   Application/referral status remains | Retry/owner follow-up; do not say email sent               |

## 6. Data boundary proposed for the database

### Before a candidate submits successfully

- Do not insert into `ea_referral_jobs`.
- Do not write a canonical job ID to a durable job-check, analytics, event, or draft row. A staged resume may reference an already-existing submitted-role row only; otherwise its `job_id` stays null until accepted submission.
- Candidate answers and contact details stay in the browser until submission. A resume and optional files are private staged uploads after eligibility, with no candidate profile or application row; their retention/cleanup window remains a release question.
- Request logs and errors must not retain payloads or resume text. Aggregate funnel events, if used, must not include the job ID or candidate identity before submission.

### On the first accepted candidate submission

- Create one unique job row for the canonical EA job ID and link the submitted application to it in the same transactional workflow.
- Capture only the listing snapshot required for application comparison and manual referral preparation: canonical ID, official URL, title/location/description if available, check timestamp/source, and enough version data to identify what was reviewed.
- Store the candidate's application and a checked-at listing snapshot only after all final checks pass. Link the staged resume and optional files during that same transaction.
- Subsequent candidates for the same job link to the existing row after their own live and slot checks.
- Do not create a row for only checking, rejected input, a closed/unknown role, an ineligible stop, or an abandoned form.

### After submission and deletion

Job IDs in submitted applications support comparison, uniqueness, the referral slot, and audit history. The retention rule after the last candidate deletes their data is not settled in this draft. Decide whether to delete an unreferenced job row, retain a minimal anonymized referral record, or retain job metadata for a confirmed referral. Do not silently retain personal information longer than the approved policy.

## 7. Implementation status and remaining gaps

The working branch now:

- checks the official EA exact-ID search result and matching role page on every lookup and again before final submission;
- reports a confirmed zero-result search as not currently listed, while blocks, errors, malformed HTML, and mismatched IDs remain unknown;
- stores no job row or canonical job ID before a successful application; pre-submission resumes may be staged privately with a null job reference;
- creates or refreshes the job and inserts the application inside one database RPC transaction;
- removes the public job-directory dependency and disables admin-created job rows;
- records aggregate funnel events without attaching a job ID before submission; and
- reports confirmed/reserved slots after live lookup and rechecks duplicates and slot state before commit.

**Remaining release checks:** apply and verify the email-identity migration, configure Resend for profile codes, and complete connected browser testing of public submission, same-role retry, different-role rejection, status-code access, AI assessment, and owner comparison. Use synthetic resumes only. The configured owner account already exists. The owner asked to keep the current relationship choices and use the label “How are we related?”; they are owner-approved, not independently verified as EA's exact list.

Live source proof: official EA lookup for [job 216652](https://jobs.ea.com/en_US/careers/JobDetail/Product-Analyst/216652) returned an exact current search result and matching Role ID, title, and location. The checker returned `open` for that listing during this session.

## 8. Remaining product and release decisions

1. Confirm the retention/cleanup window for privately staged resumes and optional files abandoned before submission.
2. Confirm how long submitted applications, job snapshots, referral records, and minimal audit data remain, including deletion after the last candidate's request is removed.
3. Confirm which notices should use email versus in-app status if email delivery is unavailable.

## 9. Related source documents

- Existing product scope and requirements: [`EA_Referral_Assistant_PRD.md`](EA_Referral_Assistant_PRD.md)
- Current technical architecture: [`project-knowledge/Architecture.md`](project-knowledge/Architecture.md)
- Current job-availability decision: [`project-knowledge/Decisions.md`](project-knowledge/Decisions.md)
- Prior live check of job `216652`: [`project-knowledge/Sessions/2026-11-27-job-availability.md`](project-knowledge/Sessions/2026-11-27-job-availability.md)
