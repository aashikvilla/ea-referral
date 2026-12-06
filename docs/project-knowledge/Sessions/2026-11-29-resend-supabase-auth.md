# Session: Resend SMTP setup and end-to-end verification

## Outcome

- Confirmed Vercel Production has `RESEND_API_KEY` and `RESEND_FROM_EMAIL` by name. Secret values were not displayed.
- Configured Supabase Auth with Resend SMTP host `smtp.resend.com`, port 465, username `resend`, an 8-digit numeric OTP template, and Site URL `https://ea-referral.vercel.app`.
- The config push used `vercel env run` from the repository. That process loaded local env files; a sanitized check of the effective local Resend key against Resend returned HTTP 400 `API key is invalid`. An isolated Production environment did not expose the Vercel secret values. The SMTP password stored in Supabase therefore needs to be replaced with a valid key from the Resend account.
- A later read-only provider check found no domains in the connected Resend account and could not prove the Vercel secret matches an active key. Recent Supabase Auth logs show one `mail.send` / HTTP 200 and a later `unexpected_failure` / HTTP 500; a single accepted send does not verify inbox delivery. Owner sign-in, admin dashboard, and AI assessment remain unverified.
- The owner and candidate email-code paths are separate: Supabase generates 8-digit Auth OTPs with one-hour expiry; candidate codes use a cryptographically secure six-digit generator, an HMAC bound to normalized email, hash-only database storage, ten-minute expiry, five attempts, and single-use consumption.
- Local Supabase config now disables new signups; the app's `/auth/v1/otp` request also uses `create_user: false`. This local setting has not been pushed to Production. Existing pre-provisioned owners can still sign in. A narrow hosted Auth config update is available separately from SMTP settings.
- Confirmed `origin/main` still requires a Supabase-authenticated candidate in `src/app/api/applications/route.ts` before submission. Apply the hosted global signup restriction only after the account-free candidate flow is deployed and verified; doing it earlier would block new candidate accounts. The updated app request and project setting are separate controls.
- Supabase quoted a new project at $0/month, but staging creation was blocked by the Free organization limit of two active projects (`ea-referral` and the unrelated `harmonise`). No staging project was created, neither project was paused, and no production database rows were changed. The workspace's production database link was left untouched. A development branch was quoted at $0.01344/hour and was not created.
- Local candidate browser checks already completed: malformed and unavailable job IDs, live-open job `216652`, eligibility stop, blank-profile path, valid contact PDF, missing-phone PDF, and rejected archive-bomb DOCX. The flow reached final review with synthetic `.invalid` details but was not submitted; no candidate record or resume was written.
- `npm run lint`, `npm run typecheck`, and `npm run build` passed. Unit tests were not run per request.
- After the GoTrue error parser was corrected to prefer string `error_code` over numeric HTTP `code`, a request for an unknown owner email returned the same generic HTTP 200 response and advanced to code entry. The status-code request also showed generic copy.
- Local browser verification confirmed an unknown live EA job is closed and job `216652` resolves with HTTP 200. No candidate application was finally submitted.
- Production remains on the `origin/main` baseline at commit `4e34ce1`: homepage returned HTTP 200 and job `216652` was open. No new deployment was created.
- No unit tests were run and no final candidate submission or production test row was created.
- Added [RESEND_SUPABASE_VERCEL_SETUP.md](../../RESEND_SUPABASE_VERCEL_SETUP.md) with dashboard links, exact provider settings, environment variable names and sources, and release order. Linked it from `docs/SETUP.md`. Prettier check passed for both setup guides.

## Pending

- Verify a sending domain in the intended Resend account, identify the correct Vercel API key by secret management without exposing its value, and set valid owner SMTP credentials directly in Supabase Auth.
- After the account-free candidate flow is deployed and verified, consider applying only `disable_signup: true` to hosted Auth; do not push the broad local config while SMTP settings remain unresolved.
- Owner sign-in, admin dashboard, and AI assessment remain unverified pending a verified SMTP sender/key and a fresh owner code.
- Apply the account-free candidate flow and Auth signup restriction only in the documented release order; deploy after provider-backed sign-in and requested browser verification succeed.
