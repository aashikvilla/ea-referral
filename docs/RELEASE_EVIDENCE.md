# Release evidence and traceability

This matrix separates implementation evidence from end-to-end proof. The current code is not a release certification.

| Requirement                                         | Implementation evidence                                                             | Verification state                                            | Remaining work                                                                                               |
| --------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Personal homepage, story, disclaimer, role lookup   | `src/components/candidate/referral-home.tsx`, `candidate-copy.ts`, `job-lookup.tsx` | Code present; production homepage captured on desktop/mobile  | Interactive role lookup UAT and visual captures of candidate intake/status flows                             |
| Live EA role check, fail closed                     | `/api/jobs/availability`, `src/server/ea-listing-availability.ts`                   | Mocked tests only                                             | Read-only live check and isolated deterministic UAT                                                          |
| Three-stage intake and resume extraction            | `src/components/candidate/intake-flow.tsx`, `/api/resumes/preview`                  | Code present; build/typecheck passed before final docs update | Validate 320–430px layouts, extraction accuracy, provider failures, and complete candidate run               |
| ID-free accepted request receipt                    | `/api/applications`, `CompleteStep`                                                 | Code contract changed                                         | Confirm no IDs in response/UI and run acceptance/idempotency UAT                                             |
| Candidate status and recovery                       | `/api/profiles/verify`, `/api/status/[applicationId]`, resume route, `/status`      | Code present                                                  | Prove email delivery, cookie authorization, withdrawal, clarification, replacement, and cleanup in isolation |
| Owner review, slot reservation, manual confirmation | Admin UI, domain/repository and migrations                                          | Code/tests present                                            | SQL atomicity and full owner UAT in isolated database                                                        |
| Anonymous funnel events                             | `/api/analytics/intake`, candidate analytics helper                                 | Code present                                                  | Verify event taxonomy, rate limits, data minimization, and dashboard counts                                  |
| Notifications and delivery lifecycle                | Admin notifications, Resend routes/webhook                                          | Code present                                                  | Provider verification, test sink, retry/idempotency, no real recipients                                      |
| Security and privacy review                         | Project rules, APIs, migrations, tests                                              | Partial review                                                | Independent security findings and resolution evidence                                                        |
| AI assessment                                       | Owner-triggered advisory assessment                                                 | Mocked tests only                                             | Verify configured provider, citations, fallback, and privacy in isolation                                    |
| Documentation and rollback                          | `AGENTS.md`, `VOICE_AND_INTENT.md`, `PRD.md`, `USERFLOW.md`, `TECH.md`, this file   | Updated                                                       | Reconcile with final integrated branch and approved deployment plan                                          |

## Automated verification snapshot

On 2026-12-15, the integrated workspace passed `npm run check` (ESLint, Next.js type generation and TypeScript, Prettier, and all 76 tests) and `npm run build`. The first check run found 84 files outside the configured formatting style. Running the existing Prettier script resolved that formatting drift without intentional behavior changes. These automated checks do not prove live provider behavior, SQL concurrency, or complete end-to-end journeys. See the UAT evidence and remaining blockers below.

## Current integration evidence

- The linked production database reports all 14 repository migrations applied, including the five migrations in this release, and the expected grants were verified. No simulated referral or candidate writes were made in production.
- The five new migrations and bulk-decision RPC behavior were also exercised in PGlite. Checks covered owner authorization, mixed-role rollback, protected terminal statuses, and successful bulk decisions. Multi-connection concurrency was not tested.
- An independent security re-review found the earlier analytics, receipt, referral-confirmation, and bulk-decision findings addressed. No critical authorization bypass was found in the reviewed scope. Remaining checks include confirming Vercel overwrites `x-real-ip` as expected and SQL concurrency testing in an isolated database.
- The Resend webhook endpoint accepts account-wide event subscriptions and has no application/domain filter. A `RESEND_WEBHOOK_SECRET` is not configured. Therefore webhook delivery tracking is not verified, and only Resend provider acceptance may be reported.
- The portable local browser runner passed the candidate and owner journeys on 2026-12-16 with deterministic route fixtures. It verified role rechecks, resume correction, ID-free receipt, candidate status access, owner shortlist/reserve/confirm, and explicit notification approval to a synthetic mail sink. This verifies the UI and adapter contracts only, not provider-backed submission or delivery.

## UX comparison

| Measure                                  | Earlier candidate UI                  | Current candidate UI                                                       | Evidence limitation                            |
| ---------------------------------------- | ------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------- |
| Meaningful stages after role lookup      | Six displayed steps                   | Three displayed stages: quick checks, resume/profile/optional, review/send | Visual source inspection, not timed UAT        |
| Resume order                             | Manual details before resume          | Resume upload and extraction before compact profile summary                | Provider extraction still needs UAT            |
| Optional showcase                        | Separate step                         | Collapsed inline section in the resume/profile stage                       | No usability study yet                         |
| Receipt                                  | Internal request identifier displayed | Generic “Your request is in” confirmation without an identifier            | Confirm ID-free API contract in UAT            |
| Required fields                          | Existing approved fields              | Preserved, with extracted profile and edit action                          | Field completion time not measured             |
| Screens/interactions and completion time | Not measured consistently             | Not measured consistently                                                  | Capture both using the same synthetic scenario |

## Outstanding deliverables and release blockers

- Complete provider-backed candidate and owner UAT with a disposable database, private storage, synthetic resumes, test owner, and test mail sink. The local deterministic browser runner passed, but it does not prove provider-backed submission or delivery.
- Capture and review candidate intake/status screenshots at 320–430px plus tablet and desktop, complete accessibility review, and sanitize journey recordings. The browser runner checks homepage overflow at 320, 375, 390, and 430px and captures selected synthetic screens.
- Complete the independent security follow-up by verifying trusted proxy handling for `x-real-ip` and isolated SQL concurrency behavior.
- Live provider checks for Supabase Auth/email, private uploads, Resend, OpenRouter, and EA read-only availability.
- Production migration history and grants were checked, but final isolated multi-connection concurrency verification, production deployment target check, and approved rollback plan remain outstanding.
- Measurement of completion time and required interactions using one comparable synthetic journey.

Do not claim these items are complete based only on source inspection, mocks, or a successful build.

## Release closeout (2026-12-16)

### Production baseline before this release

- At the start of this closeout, Vercel listed Production as `READY` for `main`, commit `d8e75f51444b49c93d17a6ebb00ce6cf1ed7c5d9` (`Complete EA referral candidate and owner workflows`). The deployment was aliased to `ea-referral.vercel.app`.
- A read-only fetch of that baseline deployment returned HTTP 200 and the expected homepage content on 2026-12-16. This checks the baseline homepage response only; it does not verify interactive flows or provider-backed operations.
- Desktop and mobile homepage captures are in the local temp directory `%TEMP%\ea-referral-release-evidence\` as `production-desktop.png` and `production-mobile.png`. Both were captured at 2026-12-15 23:18 India time, shortly after the deployment became ready. They show the public homepage at desktop and narrow mobile widths. They are local review artifacts and are intentionally not committed.

### Post-push production verification

- Vercel reached `READY` for the release commit `cc10c0ef0bb2d4d0e9f0df5920d28f424834f0b5` on `main`, aliased as `ea-referral.vercel.app`.
- Read-only smoke fetches of `/`, `/status`, and `/privacy` on that production alias each returned HTTP 200. This verifies route responses only; it does not prove that candidate or owner operations reach their providers.

### Actual and simulated evidence

| Evidence                                                                                 | What it proves                                                                                                                                                                                                                                                | What it does not prove                                                                                                                    |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Production baseline Vercel deployment metadata and homepage HTTP 200                     | `main` commit `d8e75f5` was deployed to Production before this closeout and its homepage returned successfully                                                                                                                                                | The final closeout deployment, candidate or owner actions, external-provider health, SQL behavior, email delivery, or referral submission |
| Final release deployment and route smoke checks                                          | Vercel reached `READY` for `cc10c0e`; `/`, `/status`, and `/privacy` on the production alias returned HTTP 200                                                                                                                                                | Candidate or owner actions, external-provider health, SQL behavior, email delivery, or referral submission                                |
| Production homepage screenshots in the local temp directory                              | The rendered homepage layout was visually captured on desktop and mobile                                                                                                                                                                                      | Full responsive coverage, accessibility, or interactive journey behavior                                                                  |
| Isolated deterministic browser fixtures in `uat/run-browser-uat.mjs` and `uat/evidence/` | Candidate lookup/revalidation, resume correction, ID-free receipt, status access, responsive overflow at 320/375/390/430px, owner shortlist/reserve/confirm, and explicit approval to a synthetic `.invalid` mail sink; no page, console, or hydration errors | Live EA availability, Supabase Auth/database/storage, Resend delivery, OpenRouter responses, or a real persisted candidate request        |
| PGlite migration/RPC checks                                                              | Covered SQL behavior described in the preceding integration evidence                                                                                                                                                                                          | Multi-connection production-equivalent concurrency or live Supabase behavior                                                              |

No real candidate data was entered, no provider-backed candidate request or notification was sent, and no EA portal action was performed during this closeout. Synthetic values used in the local browser fixtures remain local. Provider-backed end-to-end verification remains open. Local browser captures and recordings are ignored by Git under `/uat/evidence/`; review them before any external sharing.

### Session journal

- 2026-12-16: At closeout start, confirmed local `main` matched `origin/main` at `d8e75f5` and Vercel Production was `READY` for that same SHA. The production desktop/mobile captures were inspected and kept in the local temp evidence directory. The portable local browser runner passed its candidate and owner fixture journeys without page, console, or hydration errors. After push, commit `cc10c0e` reached Vercel Production `READY`, and `/`, `/status`, `/privacy` returned HTTP 200. These checks are not live-provider or database proof. The available project knowledge journal folder had been removed by the documentation consolidation commit; this release evidence file now retains the closeout notes. No architecture decision or new past-mistake entry was warranted.
