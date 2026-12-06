# EA Referral Assistant — End-to-End User Guide

This is the single end-to-end guide for candidates and the private owner/admin. It describes current behavior at commit `7c2cd96` and clearly marks gaps and proposed improvements. The diagrams are part of this guide; they are separate SVG assets so they remain readable.

> **Current behavior, not a verified live run:** code and database paths were inspected, but the last production browser smoke stopped at resume selection. Candidate submission, owner review of that new request, status-code delivery, and notification delivery still need verification in an isolated environment.

## 1. Product boundaries

- Candidates do not need a Supabase account to submit the public referral request. Email-code verification is optional for profile prefill and required to view saved status/profile data.
- The owner is the only admin. Server APIs require a verified Supabase Auth session whose user ID matches `ADMIN_USER_ID`.
- EA Careers is the live role source. A database row is not proof that a job is still open. The app checks the exact live EA listing, and checks again before accepting a request.
- The owner makes every referral decision and submits through EA’s portal manually. The app never submits to EA.
- Resume checks support bounded PDF/DOCX text extraction and reject known unsafe structures. They are not full antivirus scanning and cannot detect every threat.
- Evidence coverage and AI assessment are review aids, not referral or hiring probabilities. Optional showcase material must not improve the candidate score merely because it was provided.
- No candidate notification is implied by an owner decision. Delivery is tracked separately and must only be reported after provider confirmation.

## 1.1 What remains before the workflow is fully proven

1. **Isolated end-to-end verification:** provide a disposable Supabase project, private bucket, deterministic EA availability responses, and a mail sink. The prior browser smoke did not get past resume selection; no complete candidate-to-owner request has been observed end to end.
2. **Candidate follow-up paths:** implement and validate a candidate response to clarification, account-free resume correction/replacement, and withdrawal if those actions are approved product behavior. Owner-side statuses alone do not complete these journeys.
3. **Status contract cleanup:** the visible email-code status page and legacy signed-in `/api/status*` routes disagree. Align the contract or retire unused routes after confirming no client depends on them.
4. **Business-rule confirmation:** decide active versus terminal request states and eligibility handling before replacing the current permanent one-role-per-email database rule. Preserve historical requests and the unique referral slot per role.
5. **Owner workload improvements:** prioritize the pending external EA submissions queue and decide which routine messages may use approved automatic templates. Keep discretionary messages under explicit owner review.
6. **Three-step intake changes:** resume-first parsing, truly optional supporting information, and preserving draft state after refresh/recoverable failures remain proposals; the current UI is still six stages.

These are documented gaps and proposals, not claims that the features are already built. No production candidate submission or real-recipient email should be used to validate them.

## 2. Candidate journey

![Candidate intake branches and outcomes](flows/ea-candidate-edge-cases.svg)

![Candidate happy path from live EA lookup through request receipt](flows/ea-candidate-happy-path.svg)

### Stage 0 — Find and verify the role

Candidate enters an EA job ID or official EA Careers URL and the email address to use.

| Outcome | What happens next |
|---|---|
| Invalid job ID/URL or email | Show a field-level error. No job or application row is created. Correct the value and retry. |
| EA confirms the exact role is open and details match | Show role title, team/location, and official EA link. Continue to intake if its referral slot is available. |
| EA confirms no exact result | Explain that the role may have closed or been removed. Link to EA Careers and suggest asking the referrer for a current ID. No intake is created. |
| EA lookup is blocked, times out, malformed, or mismatched | Treat availability as unknown, not closed. Offer retry and EA Careers. Do not collect candidate details. |
| Slot is reserved | Explain requests are temporarily paused while the owner prepares a referral. No resume is requested. |
| Slot is confirmed | Explain the owner has already referred one person for this role. Direct the candidate to ask another EA employee about a referral. |

The current homepage asks job ID + email, checks live availability, and requests optional profile prefill code before opening the intake URL. The intake page then verifies the listing again.

### Stage 1 — Email and optional profile retrieval

The candidate can request a six-digit email code to prefill a saved profile. The response is generic whether a profile exists or not. If no code arrives, a new candidate can continue with a blank form.

| Outcome | What happens next |
|---|---|
| No saved profile | Continue with blank contact fields. No account is needed. |
| Valid code | Prefill saved profile and show a reminder to verify/update it. Status rows associated with that verified email are returned by the same endpoint. |
| Invalid, expired, reused, or over-attempt code | Do not prefill or reveal profile data. Candidate may continue with a blank form. |
| Email delivery/provider failure | Keep profile existence private; blank intake remains available. |
| Candidate edits email after verification | Clear verification and prefetched identity for the changed address. |

Code records are single-use, expire after ten minutes, and allow up to five attempts. The current code delivery path needs isolated live verification.

### Stage 2 — Quick eligibility checks

The current form asks whether the candidate has already applied, has already been referred, is in a listed location, and personally knows the owner/referrer.

| Answer pattern | Current outcome |
|---|---|
| All required answers indicate no prior application/referral, not personally known, and listed location | Continue to profile details. |
| Already applied or already referred | Stop before contact details/resume and direct the candidate to contact the referrer. |
| “I’m not sure” for prior application/referral | Stop and ask the candidate to confirm with the referrer. No request is saved for owner review. |
| Candidate knows the owner/referrer | Stop and direct them to contact the owner using a channel they already have. No resume/contact information is requested. |
| Candidate is outside the listed location | Stop for owner clarification. Current flow does not ask about willingness to relocate. |
| Required answer missing | Keep the candidate on the step and ask for the unanswered item. |

**Policy caveat:** these stops currently act as app rules; they must not be presented as EA policy without verification. The owner should confirm whether uncertainty, relocation, a prior application/referral, or a known relationship should stop intake or become an owner-review request.

### Stage 3 — Contact profile

Required fields: first name, last name, email, phone, country, and “How are we related?” Current company/title are optional. Relationship options are the owner-approved choices currently in the code; they are not represented as EA’s verified choices.

Invalid or missing required data keeps the candidate on the form. Back navigation preserves React form state within the current page session. A full refresh or browser close is not guaranteed to preserve the uploaded `File` object.

### Stage 4 — Resume upload and checks

Current order asks for profile details before the resume. Resume must be PDF or DOCX and no larger than 4 MiB. `/api/resumes/preview` performs bounded parsing and does not persist the file. The final submission route repeats authoritative validation and writes the private Storage object only when submitting.

The resume must have readable first name, last name, email, and phone. The email extracted from the document must match the email in the form.

| Failure | Candidate outcome |
|---|---|
| Unsupported extension/MIME, signature mismatch, empty/oversize file, or known unsafe structure | Explain the supported file/limit issue; remain on resume step. |
| Parser cannot extract text | Explain that the file could not be read and ask for a text-based PDF/DOCX or a corrected export. This is a parsing failure, distinct from a document being structurally rejected. |
| Missing name/email/phone in extracted text | Name the missing field(s); ask to replace the resume. Typing the field into the form does not make the document itself readable. |
| Resume email differs from form email | Ask the candidate to correct the form email or upload the correct resume; do not submit until they agree. |
| Valid parse | Continue to optional showcase. |

The UI currently types contact details first, then resume. **Proposed simplification:** make the resume the first control in Your Profile, parse it once, prefill editable fields, and let the candidate correct a field or replace only the resume without restarting other steps. A manual override must not bypass required resume-readability rules unless the owner confirms those rules can change.

### Stage 5 — Optional supporting information

Candidate may add a note (up to 500 characters), HTTPS links, and PDF/DOCX supporting files. Each file is at most 4 MiB and total supporting files are at most 10 MiB. Skipping is allowed and has no score penalty.

The UI currently requires an explicit yes/no choice before continuing even when the candidate adds nothing. **Proposed simplification:** make this section collapsed and optional by default; no decision is required.

Invalid links, unsupported types, oversized files, or an oversized note should keep the candidate on this step with a way to fix/remove the item.

### Stage 6 — Review and submit

Candidate reviews role, answers, contact details, relationship, resume, and optional material. The final server request validates fields and file structure; rechecks exact live EA listing and slot; enforces rate limits and duplicate rules; stores private files; then calls one database transaction to create/refresh job, candidate, resume, and application records.

| Submit outcome | Result |
|---|---|
| Live listing is now closed or unknown | Stop submission, explain the state, link to EA Careers. No new application/job row; best-effort cleanup of any uploaded object. |
| Slot became reserved/confirmed | Conflict response; no new application. Retry only after the slot is available. |
| Valid first submission | Show “We’ve received your referral request” and an application ID. This is not an EA job application and is not a completed referral. |
| Same email + same role is submitted again | Database returns the existing application instead of creating another. Current receipt recovery after a lost response needs browser verification. |
| Same email has another role already | Current database permanently blocks a second role, even when the earlier request is terminal. See “Business rules to confirm.” |
| Network fails after possible server commit | Current UI may not know whether commit completed. Do not blindly retry with a new identity. **Proposed:** idempotency key plus verified receipt recovery. |
| Validation/database/storage fails | Show the specific safe error; clean up newly written objects where possible; keep retry possible without duplicating a committed application. |

### Stage 7 — Candidate status and future changes

The visible `/status` page requests and verifies an email code, then displays status rows for that address. It uses `/api/profiles/code` and `/api/profiles/verify`.

Current status wording maps internal states to labels such as Received, Action needed, Eligibility check, Under review, Referral submitted, and Referral not available. Candidates see no owner notes, evidence ranking, or other candidate data.

| Journey | Current state |
|---|---|
| View status after verifying email | Implemented in the visible status page; needs isolated live delivery and privacy verification. |
| Respond to owner clarification | Owner can mark `needs_clarification`, but a candidate-facing response endpoint/journey was not found. |
| Replace resume after owner correction request | Owner state can request correction; the public account-free correction/replacement journey is not complete. Existing authenticated replacement paths do not match public intake. |
| Withdraw request | No candidate-facing withdrawal route found. Deletion request is not equivalent to withdrawal. |
| Status APIs | Legacy `/api/status` routes require a signed-in Supabase user; `/api/status/access` returns 503. They do not match the visible email-code status page. Align or retire them. |

## 3. Owner/admin journey

![Owner review and referral slot lifecycle](flows/ea-owner-review-and-slot.svg)

![Candidate status and separately approved owner notifications](flows/ea-status-and-notifications.svg)

### Stage 0 — Owner sign-in and access

Owner requests a Supabase Auth email code, verifies it, and receives session cookies. Workspace API requires a verified user whose UUID exactly matches `ADMIN_USER_ID`.

| Outcome | Result |
|---|---|
| Wrong/expired code, stale session, Auth unavailable | Stay signed out or show provider error; no workspace access. |
| Valid non-owner account | Auth may succeed, but owner APIs return forbidden. |
| Valid configured owner | Open private owner workspace. |

### Stage 1 — Review incoming requests

The workspace groups candidate requests by job. Owner can inspect candidate details, eligibility, resume readiness, notes, evidence summary/citations, and compare two to five candidates. Evidence coverage is a heuristic. AI assessment is owner-triggered and advisory; it can fail/unavailable without blocking manual review.

| Owner action | Current effect |
|---|---|
| Shortlist candidate | Sets internal `shortlisted`; does not reserve a referral slot or tell EA a referral was submitted. |
| Request clarification | Sets `needs_clarification`; current candidate reply flow is missing. |
| Request resume correction | Sets `correction_required`, invalidates prior assessment/evidence. The account-free correction journey is missing. |
| Mark not selected | Sets terminal `not_selected`; no candidate email is sent automatically. |
| Save private note | Updates owner-only application note; no candidate notification. |

### Stage 2 — Reserve and submit externally

Owner can reserve only when application is in a permitted review state, resume is ready, eligibility is currently acceptable, and job slot is available. Reservation sets `selected_pending_submission`, holds the unique per-job slot, and pauses new candidate intake.

| External outcome | Owner action / state |
|---|---|
| Owner has not yet submitted in EA portal | Keep in `selected_pending_submission`; this is pending external action, not a completed referral. |
| EA portal submission succeeds | Owner explicitly confirms in app. State becomes `referral_confirmed`; slot closes; other nonterminal requests for job become `slot_filled_other`. |
| EA portal submission fails/is not completed | Owner releases reservation. Intake may reopen only if live availability is still fresh/open. |
| Owner tries reserve without ready/eligible candidate or free slot | Server/domain transition rejects; no slot change. |

The app does not currently expose a clearly separate owner work queue dedicated to reservations awaiting external EA submission. **Proposed:** make that queue the owner’s primary action view, with role, candidate, age, last event, and next step.

### Stage 3 — Notifications and follow-up

Owner notification flow supports previewing recipient group/content and sending only with explicit approval of a current preview token. Provider delivery is separate from candidate decision state.

| Delivery result | Correct interpretation |
|---|---|
| Provider confirms send | Mark that notification as delivered/sent. Referral state remains whatever owner set. |
| Partial/provider failure | Surface failed recipients for controlled retry. Do not claim all messages sent or change candidate decision. |
| No explicit approval/current token | No send. |

**Proposed efficiency improvement:** allow auto-send only for owner-approved, low-risk transactional templates (for example, receipt/status updates) through an idempotent outbox. Keep rejection, custom clarification, and other discretionary/sensitive messages behind explicit owner preview/approval. Do not automate until message policy and sender delivery are verified.

## 4. Business rules that must be confirmed before database/code changes

Current implementation uses a permanent one-role-per-email rule. The request under review proposes one active request at a time while retaining history. Do not change the migration/RPC until these points are agreed:

1. Which statuses count as **active**? Candidate proposal: submitted, processing, correction required, eligibility review, clarification needed, ready for review, shortlisted, reserved/pending external submission.
2. Which statuses are **terminal**? Candidate proposal: withdrawn, not selected, slot filled by another, referral confirmed. Can withdrawn or not-selected requests reopen for the same role?
3. Does a confirmed referral for one role prevent future requests for different roles, or only another request for the same role?
4. When a candidate has one active request for role A and asks for role B, should we block and show role A status, or allow a draft that activates only after A closes?
5. Should `already applied`, `already referred`, “unsure,” location mismatch, relocation willingness, and personally-known candidates stop, continue with warning, or enter owner review? Which are verified EA rules versus owner preferences?
6. What candidate notifications are pre-approved for automatic delivery? Which require manual preview?

### Safe database direction (proposal only)

- Keep historical `ea_referral_applications`; do not delete history to make a candidate eligible for another role.
- Retain unique `(job_id, candidate_id)` to prevent duplicates for one candidate/job and retain the unique active referral slot per job.
- Replace the unconditional different-role rejection with a transactionally enforced one-active-request invariant per normalized email, after defining the state set.
- Use candidate-row/advisory locking and a database constraint or equivalent atomic guard so concurrent different-role submissions cannot create two active requests.
- Same-role retries return the existing application/receipt. A new role is allowed only after existing active request is terminal (subject to confirmed-referral rule).
- Migration must backfill/check existing active requests, report conflicts, be reversible, and be applied only in isolated validation before any production rollout.

## 5. What is implemented vs what remains

| Capability | Implementation status |
|---|---|
| Live exact-ID EA job lookup; open/closed/unknown distinction | Code implemented; one production lookup was previously observed open; current full E2E unavailable. |
| Public account-free intake | Code and database RPC implemented; final production submit was not verified. |
| Six-stage intake and eligibility stops | Implemented, but user requested three meaningful screens and policy review. |
| Profile code prefill/status | Code implemented; delivery and visible status path need isolated E2E. |
| Resume preview, file checks, private final upload | Code implemented; final upload/persistence not verified in browser. |
| Optional showcase | Implemented with current limits; UI imposes an unnecessary yes/no choice. |
| Atomic submission, same-role retry, permanent different-role block | Implemented; one-active-request redesign is pending business approval. |
| Owner auth and review actions | Code/server guards implemented; new request → shortlist lifecycle not live-verified. |
| Reservation, release, manual confirmation | Database/domain flow implemented; external portal remains owner manual action. |
| Candidate clarification response, public resume correction, withdrawal | Not found in public account-free flow. |
| Candidate status | Visible email-code UI implemented; separate legacy endpoints are inconsistent. |
| Owner action queue awaiting EA portal | No clearly focused queue found; proposed. |
| Notification preview/send | Implemented with explicit approval; provider delivery not verified. |

## 6. Validation and regression guide

Do not submit write-path tests to Production. A safe E2E environment needs an isolated Supabase database/Auth project, private Storage bucket, deterministic EA availability adapter, and mail sink. No isolated project is provisioned by this guide.

### Test setup prerequisites

- Migrations applied to a disposable Supabase target; ensure it is not the Production project.
- E2E-only deterministic EA responses: `open`, `closed`, `unknown`, timeout, role mismatch, open-then-closed at final submit, and reserved/confirmed slot.
- Mail sink/test provider and storage namespace per run; no real-candidate delivery.
- Synthetic `.invalid` candidate emails and existing synthetic PDF/DOCX fixtures only.
- Owner session state for a dedicated test user stored outside the repository; no real OTP/token in logs.
- Test IDs and idempotency keys scoped per run. Cleanup only rows/objects created by that run and verify cleanup.
- Use Playwright file input `setInputFiles()` for browser automation; still inspect native usability and mobile behavior separately.

### Positive and negative coverage by stage

| Stage | Positive path | Negative/recovery paths |
|---|---|---|
| Role preflight | Exact open job displays current title/location/link. | Invalid ID/URL, email invalid, closed, unknown, EA timeout/mismatch, reserved slot, confirmed slot. Assert no candidate/job writes. |
| Email/profile | New email continues blank; verified existing email pre-fills. | Generic unknown-profile copy, email delivery failure, invalid/expired/reused/over-attempt code, changed email resets verification, provider unavailable. |
| Eligibility | Agreed eligible answers continue. | Every yes/no/unsure combination; missing answer; known referrer; outside location; relocation branch after policy is decided. Assert correct terminal/owner-review outcome and no personal collection when stop applies. |
| Profile + resume | Resume-first parse prefills fields; candidate edits one field and continues; replace file without losing other fields. | Unsupported/oversize/empty/magic mismatch; structurally unsafe; parser cannot read; missing contact; resume/form email mismatch; recoverable parser/storage failure; no persistence on preview. |
| Optional data | Skip without a decision and without score change. | Invalid HTTPS, note >500 chars, invalid file type/size/count/total; remove/fix returns to review with all other data preserved. |
| Submission | Valid request yields one application/job snapshot and stable receipt. | Listing/slot change at commit, malformed body, rate limit, storage failure, RPC failure cleanup, response lost after commit, same-role retry, cross-role concurrency under agreed active rule. |
| Status | Verified email sees only matching request statuses and next steps. | Wrong/expired/reused code, no requests, another email IDOR attempt, status provider unavailable. Check legacy endpoint contract alignment. |
| Owner review | Owner sees job-grouped candidate snapshot, citations, actions and audit. | Signed-out/non-owner forbidden; stale transitions, two parallel reserve attempts, correction response after close, withdrawal/reservation race, AI unavailable without decision change. |
| External referral | Reserve → manual EA action → confirm; or reserve → release on failure. | Cannot confirm without reservation; failed/unknown external action must not be marked completed; released slot only reopens with fresh evidence. |
| Notifications | Approved preview sends to sink; receipt/status template idempotent if auto policy is approved. | Missing/stale token, partial send, provider failure, duplicate retry, recipient mismatch; decision state stays unchanged. |

### Desktop/mobile usability and accessibility evidence

Capture desktop (1280px+) and mobile (360px) states for: job preflight open/closed/unknown; each candidate step; resume prefilled; parser and validation errors; optional section collapsed; review; submit success; receipt recovery; candidate status; owner action queue; candidate snapshot; reserved/pending external submission; notification delivery failure.

Check keyboard-only flow, focus order/visibility, input labels, error association, live status announcements, reduced motion, zoom/reflow, touch targets, scroll retention, file reselection after navigation, and whether candidate messages describe the next useful action. Playwright passing is necessary for regressions but not sufficient evidence of usability; do a task-based human review too.

## 7. Proposed product simplification

The three-step redesign and owner queue are proposals. Before implementation:

1. Confirm the six policy decisions in section 4.
2. Review desktop/mobile prototype captures.
3. Approve active/terminal status definitions and migration plan.
4. Implement against isolated data/provider adapters.
5. Run P0/P1 browser and API regression plus usability/accessibility review.
6. Review the cleanup evidence and isolated end-to-end recording before deciding whether to release.

## 8. Source map

- Candidate entry/intake: `src/components/candidate/job-lookup.tsx`, `src/components/candidate/intake-flow.tsx`.
- Listing checks: `src/app/api/jobs/availability/route.ts`, `src/server/ea-listing-availability.ts`.
- Resume: `src/app/api/resumes/preview/route.ts`, `src/server/files/intake-gate.ts`, `src/server/files/contracts.ts`, `src/app/api/applications/route.ts`.
- Profile/status: `src/app/api/profiles/code/route.ts`, `src/app/api/profiles/verify/route.ts`, `src/app/status/page.tsx`.
- Owner: `src/components/admin/admin-workspace.tsx`, `src/app/api/admin/workspace/route.ts`, `src/app/api/admin/applications/[id]/decision/route.ts`, `src/app/api/admin/referrals/[action]/route.ts`.
- Notifications/assessment: `src/app/api/admin/notifications/route.ts`, `src/app/api/admin/assessments/route.ts`.
- Data invariants: `supabase/migrations/20261025024815_ea_referral_server_schema.sql`, `supabase/migrations/20261128160000_email_identity_and_profile_codes.sql`.

