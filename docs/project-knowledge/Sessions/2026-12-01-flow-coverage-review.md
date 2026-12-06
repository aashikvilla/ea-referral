# Session: implementation flow map and Playwright plan

## Outcome

- Mapped public candidate intake, optional profile-code prefill, upload/validation, atomic submission, owner review, referral-slot lifecycle, candidate status, and notification code paths at commit `7c2cd96`.
- Consolidated into [`EA_Referral_Assistant_User_Guide.md`](../../EA_Referral_Assistant_User_Guide.md); the prior review document was superseded.
- Added candidate and owner SVG diagrams under `docs/flows/` so the overview can fit a screen while detailed branches remain readable.
- No application code or database changes were made. No Playwright tests were added or run.

## Findings to carry forward

- The last production smoke test did not pass the resume step; production submission and owner shortlist persistence remain unverified.
- Public candidate submit is implemented in the route + RPC; candidate status page uses email-code verification.
- `/api/status` and `/api/status/[applicationId]` still require a signed-in user, while `/api/status/access` currently returns 503. These are not the endpoints used by the visible status page.
- The older staged resume/supporting-file routes require a signed-in user; the public wizard instead performs non-persistent resume preview and writes private files on final submission.
- No architecture decision was made.

