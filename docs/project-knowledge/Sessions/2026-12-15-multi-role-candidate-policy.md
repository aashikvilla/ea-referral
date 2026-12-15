# Session: candidate role policy

## Rule recorded before SQL changes

A normalized candidate identity may hold multiple applications for different canonical EA roles. A retry for the same candidate and canonical role returns the existing application without changing its identity, snapshot, or evidence. Different roles may proceed concurrently; database locking must preserve same-role idempotency and the one referral slot per canonical job. The shared candidate record represents the latest profile details, so a verified update is visible across that candidate's roles. Each application keeps its own eligibility answers, resume, and supporting evidence. A new role must not let an unverified request update an existing candidate profile or disclose saved profile data. Existing profile details remain gated by the single-use email verification flow.

Only official EA job IDs and documented official EA URLs are accepted. Each lookup and final submission must verify the exact role against the live EA Careers search result and its official detail page. Confirmed zero results mean closed; timeouts, blocked or malformed pages, and ID mismatches mean unknown. No owner override or manual listing management is introduced.

## Implementation notes

The current submission RPC already serializes same-email submissions with an advisory transaction lock, returns same-role retries before any profile update, and requires profile verification before creating another role for an existing email. Its remaining different-role rejection was removed in a forward migration; latest verified profile updates and application-specific evidence remain as designed. No live database or provider was changed.
