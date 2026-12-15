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

## Per-role duplicate checks do not enforce a one-role policy

Checking `(candidate, job)` only prevents duplicate submissions for that role. When the product temporarily required one role per email, a check outside the candidate-locked database transaction could be bypassed by parallel requests. The current policy permits verified requests for multiple roles, so do not restore that restriction based on this historical lesson. Preserve same-role idempotency and require verification before an existing email submits another role.

## Email-code endpoints need an IP limit as well as an email limit

Per-email throttling alone allows an attacker to request codes for many known addresses from one connection. Apply a shared per-IP request cap before looking up profiles or sending codes, and keep the response generic.

## Vercel Production secrets cannot be assumed available to local CLI subprocesses

`vercel env run` from the linked repository can load local `.env.local` and `.env` values, while Production Secret values may be omitted from the downloaded environment. Do not assume the subprocess is using the Production secret. For cross-provider configuration, check source scope without printing values and have the operator set a write-only secret directly in the receiving provider when it cannot be transferred safely.

## A zero-cost project quote does not guarantee a free project slot

Supabase quoted a new project at $0/month, but creation was rejected because the Free organization already had its two allowed active projects. Check both the quote and active-project quota before provisioning; do not pause or delete another app to make room without authorization. On Free, omit `--size` because the provider rejects explicit compute-size selection.

## Global Auth signup restrictions must follow account-free candidate release

The current production candidate submission route calls `requireUser`, so disabling hosted Auth signups before deploying the account-free intake flow blocks new candidates. Keep `enable_signup=false` local during development; apply hosted `disable_signup=true` only after the replacement flow is deployed and verified. A request-level `create_user:false` is narrower and does not disable other signup endpoints.

## Do not infer the visible flow from a similarly named legacy API

The current public status page uses the profile-code endpoints and receives matching statuses during verification. Separate `/api/status*` endpoints still require a signed-in user, and `/api/status/access` returns 503. Likewise, old staged-upload endpoints remain authenticated while the public wizard uses a non-persistent preview and uploads files on final submission. Trace the UI's actual network calls before documenting or testing an API as part of the user flow; record parallel legacy paths as mismatches until retired or aligned.

## Do not turn an action error into a workspace-load failure

A rejected owner action, such as an invalid same-state status transition, is not proof that the owner workspace data is unavailable. Returning its error through the global workspace load state hides all private workspace content and prevents recovery. Keep action failures scoped to that control and preserve the last loaded snapshot after a transient refresh failure. Clear it whenever session verification fails or the admin API returns 401/403.
