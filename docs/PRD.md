# Product requirements

Product behavior lives here. Candidate communication tone lives in [Voice and intent](VOICE_AND_INTENT.md). Current user-visible implementation is described in [User flow](USERFLOW.md) and [User guide](EA_Referral_Assistant_User_Guide.md). Verification status is summarized in [Release evidence](RELEASE_EVIDENCE.md).

## Product boundary

This is Aashik's single-owner personal referral site. It is not an EA recruitment system, ATS, job marketplace, or automated referral service. Candidates can submit requests without an account. Aashik owns every decision and submits referrals manually through EA's internal process.

## Candidate role check

- Accept only an EA job ID or documented official EA Careers URL. Normalize to `EA:<digits>` on the server.
- Check the exact role against the live official listing before collecting candidate details. Distinguish open, closed, and unknown. Unknown, closed, invalid, or mismatched responses stop intake.
- Persist or refresh a job only after positive live verification. Show the official listing and available metadata.
- If a role's single slot is reserved or confirmed, stop intake and explain the status clearly.
- Do not substitute cached availability, third-party listings, or an owner override for failed live verification.

## Candidate intake

- Keep the primary journey to three meaningful stages after role lookup. Preserve approved application fields while collecting them in context.
- Stage one collects role-specific prior application/referral answers, prior relationship to Aashik, location answer, relationship category, and source context. Existing eligibility behavior is product behavior, not asserted EA policy. Keep unresolved answers safe and preserve owner review where configured.
- Stage two starts with PDF/DOCX resume upload. Extract readable name, email, and phone details for a compact editable summary. Extraction is not verification. Manual contact entry cannot bypass missing required resume information. Collect required remaining details and keep optional showcase notes, links, and supporting files collapsed by default.
- Optional showcase is score-neutral. Notes are limited to 500 characters. Supporting files total at most 10 MiB and current per-file limits remain in force. Do not call bounded format/parser checks antivirus scanning.
- Stage three shows a compact editable review, privacy disclosure, and “Send my request.” Preserve form state on recoverable errors.
- The server must recheck the role, slot, identity, eligibility, resume, file restrictions, duplicate state, and rate limits. Store an accepted request atomically and return a generic ID-free success shape. A receipt means only that the request was saved.

## Identity and status

- Verify candidate email before displaying private status. Do not reveal whether an unverified address has requests.
- Show only requests belonging to the verified email. Never expose owner notes, other candidates, rankings, evidence scores, or internal IDs.
- Candidate status supports concise updates, clarification responses, requested resume replacement, and pending request withdrawal. Resume replacement creates a version and invalidates prior assessment. Terminal requests are not reopened automatically.
- Code delivery and all candidate status actions must be proven with the configured provider in isolated UAT before being described as operationally verified.

## Owner workspace and referral lifecycle

- Protect all private owner access with verified Supabase Auth and exact server-side owner ID matching.
- Group candidate review by canonical role. Show relevant submitted evidence, eligibility, resume readiness, audit history, and optional advisory assessment. Comparison and evidence coverage do not decide for the owner.
- Shortlisting does not reserve a slot. Selection reserves one slot atomically. A reservation represents pending manual EA action. Only explicit owner confirmation after successful manual EA submission fills the slot.
- Enforce no more than one reserved or confirmed slot per role. Confirmed referral outranks reservation. Different roles remain independently requestable by one candidate subject to identity verification.
- Send candidate notifications only after explicit owner approval of the current preview. Delivery claims require provider confirmation.

## Privacy, reliability, and analytics

- Keep private provider credentials server-side and use scoped provider settings. Never read or commit real environment files.
- Store candidate files privately and authorize access server-side. Reject unsupported files and known active features, while stating that checks do not detect every threat.
- Fail closed when a required provider is unavailable. Do not use fake user-facing records or simulated provider success.
- Anonymous funnel analytics may use an ephemeral session key and canonical role identifier. Do not include emails, names, phone numbers, resume text, raw URLs, or candidate-authored text.

## Open policies

These decisions remain open and do not block unrelated work: relocation/location mismatch; complete EA opportunity-source options; mandatory first-submission email verification; reopening terminal requests; data retention period; and justification for current per-file upload limits. Preserve the existing safest compatible behavior and label unresolved policy rather than presenting recommendations as approved policy.

## Known implementation and verification gaps

The current implementation has candidate role lookup, three-stage intake UI, email-code status access and candidate recovery actions in code. This does not prove live provider behavior. See [Release evidence](RELEASE_EVIDENCE.md) for automated checks, unverified integrations, open UAT, documentation, and release gaps. The opportunity-source dropdown remains unavailable because its official values are unverified.
