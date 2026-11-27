# Past Mistakes

## Client context hook called from a Server Component

The candidate shell consumed `useWorkspace()` without declaring a client boundary. This surfaced only while Next.js prerendered `/`, after lint and type checks passed. Mark the smallest component that reads client context with `"use client"`; keep route pages server-rendered.

## Static origin configured for dynamic Preview URLs

One fixed `APP_ORIGIN` cannot match every generated Vercel Preview hostname. On Vercel, validate the request origin against the exact platform-provided `VERCEL_URL` as well as the configured production origin; reject other hosts and unsafe protocols.

## Vercel Node setting overridden by a broad package engine range

Vercel selects the newest supported major when `package.json` permits any future version, even when Project Settings specify Node 24. Pin `engines.node` to `24.x` when `.nvmrc`, CI, and deployment settings all target Node 24.

## Local env file included in a manual Vercel upload

`vercel deploy` from the workspace included an untracked `.env` in the deployment file list despite the repository ignore rule. The URL returned the app's HTML fallback, not env contents, and the GitHub-triggered production deployment excluded env files. Prefer Git-backed deployments when local env files exist; otherwise add an explicit `.vercelignore` rule and verify the uploaded file list before promoting.

## Don't let an inconclusive site check override an owner confirmation

EA's listing HTML may omit structured availability data even when the role page exists. Keep automatic availability `unknown` without authoritative open/closed evidence; do not treat HTTP 200 or an Apply link as proof. The candidate lookup must honor a currently open job that the owner manually verified within the configured 24-hour window.

## Next.js upgrade CLI assumes `npx` is a native executable on Windows

On Windows, `next upgrade --revision latest` failed with `spawn npx ENOENT` even though npm and `npx.cmd` were installed. For a same-major patch upgrade, use `npm install --save-exact next@<version> eslint-config-next@<version>`, then run the project checks and production build.
