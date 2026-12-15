# Product requirements

## Users and access

- Candidates can check a role and submit a request without creating an account.
- Email verification can retrieve a saved profile and is required to view status. A verified existing email must verify again before requesting another role.
- The configured owner signs in with Supabase Auth. Owner APIs must validate the session and match the user ID to the server-side `ADMIN_USER_ID`.
- Candidate-facing responses must not disclose whether an unverified email belongs to a profile.

## Candidate request

1. Accept a canonical `EA:<digits>` identifier or documented official EA Careers URL.
2. Check the exact live role before collecting personal information and recheck before accepting a request. Closed is distinct from unknown. Unknown availability must not admit intake.
3. Collect the current eligibility answers, contact profile, a resume, and optional supporting information. Current stop conditions are application behavior and must not be described as EA policy without verification.
4. Accept PDF/DOCX resume and supporting files within implemented size limits. Perform bounded parsing and reject known active document features. These checks are not antivirus scanning.
5. Preserve role-specific eligibility and evidence. Same-email, same-role retries return the existing application. A different role for an existing candidate requires single-use email verification.
6. Confirm receipt only after the database accepts the request. A receipt is not an EA application or completed referral.

## Candidate status and follow-up

- Email-code status access reveals only requests associated with the verified address.
- Display status in clear candidate-facing terms without exposing owner notes, evidence ranking, or other candidates' data.
- Candidate-facing clarification response, public resume correction/replacement, and withdrawal are not complete in the checked-in flow. Do not imply these are supported.

## Owner review and referral slot

- Group requests by canonical role and show relevant candidate details, eligibility, resume readiness, optional evidence, and audit history.
- Evidence coverage is a heuristic. Any AI assessment is explicitly owner-triggered and advisory.
- Support owner review actions and private notes. Resume replacement is limited to the candidate's own application and an explicit owner correction request, and invalidates prior evidence assessment.
- Maintain at most one reservation or confirmed referral per canonical role. A confirmed referral outranks a reservation. Unknown listing availability cannot admit intake.
- A reservation means the owner still needs to act in EA. Only the owner records a confirmed referral after manual submission.
- Send notifications only after explicit owner approval of the current preview. A decision does not imply that a candidate was notified.

## Quality requirements

- Validate untrusted inputs at system boundaries. Keep privileged credentials server-side.
- Never claim provider success before confirmation. Surface safe, actionable errors and preserve retry paths where possible.
- Do not use synthetic records in user-facing flows. Tests may use synthetic fixtures and reserved `.invalid` addresses.
- Mobile-first and accessible interaction, with clear loading, empty, error, and success states.

## Known gaps

Provider-backed intake, private uploads, email delivery, owner review, status access, and notifications have not been proven together in an isolated end-to-end run. The visible email-code status flow and legacy signed-in status endpoints are inconsistent. See [User flow](USERFLOW.md) and [Technical overview](TECH.md).
