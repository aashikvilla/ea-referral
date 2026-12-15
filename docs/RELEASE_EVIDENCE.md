# Release evidence and traceability

This matrix separates implementation evidence from end-to-end proof. The current code is not a release certification.

| Requirement                                         | Implementation evidence                                                             | Verification state                                            | Remaining work                                                                                               |
| --------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Personal homepage, story, disclaimer, role lookup   | `src/components/candidate/referral-home.tsx`, `candidate-copy.ts`, `job-lookup.tsx` | Code present                                                  | Desktop/mobile UAT and visual captures                                                                       |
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
- Browser UAT has reached the ID-free candidate completion state using a deterministic local fixture. This verifies the UI and receipt contract in that fixture only, not provider-backed submission or delivery. Final owner journey and curated evidence remain in progress.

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

- Finish isolated end-to-end candidate and owner UAT with a disposable database, private storage, synthetic resumes, test owner, and test mail sink. The current deterministic browser fixture does not prove provider-backed submission.
- Desktop/mobile screenshots at 320, 375, 390, and 430px, tablet and desktop, accessibility review, and sanitized journey recordings.
- Complete the independent security follow-up by verifying trusted proxy handling for `x-real-ip` and isolated SQL concurrency behavior.
- Live provider checks for Supabase Auth/email, private uploads, Resend, OpenRouter, and EA read-only availability.
- Production migration history and grants were checked, but final isolated multi-connection concurrency verification, production deployment target check, and approved rollback plan remain outstanding.
- Measurement of completion time and required interactions using one comparable synthetic journey.

Do not claim these items are complete based only on source inspection, mocks, or a successful build.
