# Session: role-first candidate entry

## Outcome

- Updated the homepage lookup so it asks only for an EA job ID or supported official EA Careers URL, verifies live listing availability, then shows confirmed role details and the official listing link before intake.
- Added explicit unknown, closed, reserved, confirmed-slot, retry, and Careers outcomes. Candidate email and optional profile-code prefill are deferred until the verified role is continued into intake.
- Updated the end-to-end guide and candidate edge-case diagram for the role-first entry and single-use verification before a different-role submission.
- Removed manual listing-availability overrides from owner job detail and clarified that stored availability is historical context; live EA checks remain authoritative.
- Removed availability updates from the owner job editor and admin PATCH input validation while retaining historical stored values.
- Added different-role submission recovery: a stable `profile_verification_required` response reason opens a single-use email-code flow. Verification preserves the intake draft and does not apply saved profile data to it.
- Increased candidate footer text contrast for AA readability.
- Increased intake progress and role metadata contrast and clarified that data-service failures need a retry, without implying the EA role is closed.
- Added friendly network-failure recovery for profile prefill and resume preview. Resume retry reuses the selected file and preserves the form draft.
- Made optional showcase material skippable by default and corrected review section heading levels.

## Verification

- Read project instructions, architecture, past mistakes, decisions, latest session, workflow guide, Next.js App Router guidance, referral privacy guidance, and installed Next.js Server/Client Components documentation.
- No tests or provider/database writes were run. Live EA and provider behavior remains unverified in this session.

## Follow-up

- Verify the changed candidate UI against the server/API contract and isolated end-to-end workflow before release.
