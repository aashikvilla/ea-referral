# Decisions

## Require connected services for application workflows

The deployed product uses `EA_REFERRAL_MODE=connected`. If configuration is missing or the mode differs, server operations remain unavailable. Do not add local fixture fallbacks to user-facing routes.

## Keep decisions with the owner

Evidence scoring and AI assessment are advisory only. The owner makes referral decisions and submits manually through EA’s portal.

## Validate exact Vercel-generated origins

Same-origin checks accept the configured `APP_ORIGIN` plus the exact host in Vercel's trusted `VERCEL_URL` system variable. Preview requests do not widen the allowlist to arbitrary `vercel.app` subdomains.

## Respect fresh owner-verified job availability

An open job manually confirmed by the owner within the 24-hour freshness window can proceed even if EA's public page cannot be parsed automatically. Stale or unknown availability remains blocked; an HTTP success or Apply link alone does not establish open status.
