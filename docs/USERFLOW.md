# User flow

This describes the checked-in product flow at a high level. Provider-backed paths still require isolated end-to-end verification.

## Candidate

1. **Check role.** Enter an EA job identifier or supported official Careers URL. The app verifies the exact live listing and shows matching role details. Invalid or confirmed-closed roles stop. Timeout, block, malformed response, or mismatch is unknown and stops intake. A reserved or confirmed referral slot also stops intake.
2. **Optional profile lookup.** Request a single-use email code to retrieve a saved profile. A new candidate can continue without a code or account. A code is required for status access. Code delivery has not been independently verified end to end.
3. **Eligibility.** Answer the current application questions. Current stop conditions must be treated as product rules, not EA policy. The candidate can stop without sharing the remaining profile and resume details.
4. **Profile and resume.** Provide required contact information, then a PDF or DOCX resume. A non-persistent preview performs bounded parsing. The final submission repeats validation. Unsupported, unreadable, oversized, or known unsafe files are rejected. Checks do not detect all malware.
5. **Optional information.** Add the optional note, links, or supporting files, or skip. Optional showcase participation must not increase evidence score.
6. **Review and submit.** Review the request. The server rechecks live listing and slot state, applies duplicate/rate-limit checks, stores files privately, and creates the application through the database submission operation. A confirmed save produces a request receipt, not an EA application or completed referral. Same-role retry returns the existing application. Existing candidates need a code to submit for another role.
7. **Status.** Verify the email address with a code to see associated request statuses. Candidate clarification replies, public resume correction, and withdrawal are not currently complete journeys.

## Owner

1. **Sign in.** Verify a Supabase Auth session. Only the user matching `ADMIN_USER_ID` can use owner APIs.
2. **Review.** Inspect applications grouped by role, including profile, eligibility, resume readiness, and evidence. Evidence and optional AI assessment are advisory. AI can be unavailable without blocking manual review.
3. **Choose an internal outcome.** Shortlist, request clarification or correction, mark not selected, or add a private note. These actions do not automatically notify candidates. Public response/correction journeys remain incomplete.
4. **Reserve a referral slot.** Reserve only when the application and role meet domain requirements. A reservation pauses intake for that role and represents pending owner action in EA.
5. **Act in EA manually.** Submit through EA's portal outside this app. Record confirmation only after the owner completes the external action. Release the reservation if no referral is made. Current live listing state still governs whether intake can reopen.
6. **Notify if approved.** Review a notification preview and explicitly approve it. Report delivery only when the mail provider confirms it. Sending and decision state are separate.

## Recovery and limits

- Provider/configuration failure must remain visible and fail closed for protected operations. Never substitute fake records.
- A same-role retry is idempotent at the application level. Recovery when the browser loses the response after a commit has not been verified.
- Do not test write paths with real candidates or real-recipient email. Use isolated providers and synthetic data.
