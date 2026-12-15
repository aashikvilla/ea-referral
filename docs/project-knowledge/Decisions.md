# Decisions

## Require connected services for application workflows

The deployed product uses `EA_REFERRAL_MODE=connected`. If configuration is missing or the mode differs, server operations remain unavailable. Do not add local fixture fallbacks to user-facing routes.

## Keep decisions with the owner

Evidence scoring and AI assessment are advisory only. The owner makes referral decisions and submits manually through EA’s portal.

## Validate exact Vercel-generated origins

Same-origin checks accept the configured `APP_ORIGIN` plus the exact host in Vercel's trusted `VERCEL_URL` system variable. Preview requests do not widen the allowlist to arbitrary `vercel.app` subdomains.

## Use EA Careers as the live availability source

Every new candidate lookup and final submission checks EA's exact public Careers search result and matching role page. A confirmed zero-result search means the role is not currently listed; timeouts, blocks, malformed pages, and mismatched IDs remain unknown. Database availability and owner-entered values cannot bypass this check.

## Create job rows only with accepted applications

Do not create or update a job row from a lookup or abandoned intake. After the candidate completes the form, one database transaction rechecks duplicate and slot state, then creates or refreshes the canonical job and inserts the application. Aggregate pre-submission funnel events have no job ID.

## Allow verified requests for multiple roles

Candidates do not create accounts. Normalize email for candidate identity. Return the existing application for a same-role retry. Require single-use email verification before an existing candidate can submit for a different role. Keep application eligibility and evidence role-specific. Only a verified request may update the shared candidate profile. Require a single-use email code before prefill or status access, but do not block a new candidate from filling and submitting the public form.
