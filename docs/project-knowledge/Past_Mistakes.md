# Past Mistakes

## Client context hook called from a Server Component

The candidate shell consumed `useWorkspace()` without declaring a client boundary. This surfaced only while Next.js prerendered `/`, after lint and type checks passed. Mark the smallest component that reads client context with `"use client"`; keep route pages server-rendered.

## Static origin configured for dynamic Preview URLs

One fixed `APP_ORIGIN` cannot match every generated Vercel Preview hostname. On Vercel, validate the request origin against the exact platform-provided `VERCEL_URL` as well as the configured production origin; reject other hosts and unsafe protocols.

## Vercel Node setting overridden by a broad package engine range

Vercel selects the newest supported major when `package.json` permits any future version, even when Project Settings specify Node 24. Pin `engines.node` to `24.x` when `.nvmrc`, CI, and deployment settings all target Node 24.

## Local env file included in a manual Vercel upload

`vercel deploy` from the workspace included an untracked `.env` in the deployment file list despite the repository ignore rule. The URL returned the app's HTML fallback, not env contents, and the GitHub-triggered production deployment excluded env files. Prefer Git-backed deployments when local env files exist; otherwise add an explicit `.vercelignore` rule and verify the uploaded file list before promoting.

## Do not treat stored jobs as proof of a current listing

A previously submitted role can remain in the comparison database after EA closes or removes it. Recheck the official exact-ID listing on each new request and before commit. Keep errors or inconclusive results unknown, and create the job record only inside successful application submission.

## Next.js upgrade CLI assumes `npx` is a native executable on Windows

On Windows, `next upgrade --revision latest` failed with `spawn npx ENOENT` even though npm and `npx.cmd` were installed. For a same-major patch upgrade, use `npm install --save-exact next@<version> eslint-config-next@<version>`, then run the project checks and production build.

## Per-role duplicate checks do not enforce one request per candidate

Checking `(candidate, job)` only prevents duplicate submissions for that role. When product policy limits a verified candidate to one submitted role, enforce the different-role check inside the candidate-locked database transaction so parallel requests cannot bypass it.
