# Session: UX and operational review

## Outcome

- Compared the candidate and owner recommendations with the current UI, API routes, status transitions, and submission migration.
- Consolidated into [`EA_Referral_Assistant_User_Guide.md`](../../EA_Referral_Assistant_User_Guide.md); the separate UX review was superseded.
- Added candidate and owner SVG proposals in `docs/flows/`; the unused owner-queue concept is retained as a written proposal in the consolidated user guide rather than as a separate flow diagram.
- No application code, database policy, or production data changed. No Playwright suite was added or run.

## Findings

- Intake currently exposes six progress steps; resume is uploaded after profile entry.
- Eligibility stops uncertain answers, personally-known candidates, and location mismatch before an owner-review request is created.
- Optional showcase requires a yes/no selection even when skipped.
- Submission migration permanently rejects a candidate email that already has an application for another role; no active/terminal distinction exists for this gate.
- Clarification/resume correction state transitions exist on owner side, but candidate response/withdrawal flow is not present in the mapped public routes.
- Production E2E writes and email sends are explicitly excluded from the proposed validation strategy; an isolated database, storage, auth, and mail sink must be available first.

## Decision record

No product/business rules were changed. The proposed changes to eligibility, relocation, known-person handling, active-request uniqueness, and notification automation remain pending owner confirmation.

