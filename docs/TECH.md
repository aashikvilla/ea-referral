# Technical overview

## Application architecture

The application uses Next.js App Router and TypeScript. Route handlers expose HTTP APIs. Domain transitions and validation live in typed modules under `src/lib/domain/`. Server-only modules own provider configuration and privileged Supabase operations. Candidate UI defaults to server rendering where interaction is not needed.

The application runs in connected mode. Missing or failed required services stop protected operations. Do not use memory-backed fake records. Do not claim success until the provider confirms it.

## Data and security

- Supabase Auth sessions protect the private owner workspace. Authorization also checks the server-side `ADMIN_USER_ID`.
- Supabase database access uses server-only credentials. Candidate and owner data must not be exposed through public client roles.
- Canonical EA role keys use `EA:<digits>`. Lookup must use live official availability and unknown results stop intake.
- The referral slot is unique per role. A reservation pauses intake. Only owner confirmation after manual EA submission fills it.
- Candidate requests retain role-specific eligibility and resume versions. Different roles are allowed for a verified candidate. Same-role retries are idempotent and success responses do not disclose internal IDs.
- Email-code verification provides a short-lived HTTP-only cookie for candidate status access and updates. The public UI must never render internal request IDs.
- Candidate files use private storage. PDF/DOCX parsing is bounded and rejects known active document features. It is not antivirus scanning.
- Anonymous funnel events use a random per-session key and approved event names. They exclude contact data, resume content, authored messages, and raw URLs. Canonical role identifiers are resolved server-side.

## Providers

The code includes Supabase Auth, database persistence, and private file storage integrations. Resend supports transactional message and email-code paths. OpenRouter is optional and advisory for owner-triggered evidence assessment. Live provider configuration and end-to-end behavior are unverified. Use `.env.example` for setting names. Never inspect or commit real environment files.

## Verification boundary

- `npm test` exercises domain rules and mocked server contracts. It does not test live Supabase, storage, EA availability, email delivery, or SQL concurrency.
- `npm run lint`, `npm run typecheck`, `npm run format:check`, and `npm run build` cover code quality and buildability.
- Isolated UAT must use a disposable database, private test bucket, synthetic candidates, deterministic EA responses, an authorized test owner, and a mail sink. Live EA checks, if authorized, must be read-only.

## Deployment and rollback

Use the connected GitHub repository and existing Vercel project after verifying target branch, deployment, environment variables, and domain in the provider dashboards. Do not treat this document or repository configuration as proof of current production state.

Before a release:

1. Confirm the exact commit and review its diff.
2. Run `npm run check` and `npm run build`.
3. Apply migrations to an isolated Supabase project and run migration and concurrency checks.
4. Verify preview provider configuration and candidate/owner journeys with synthetic data.
5. Back up production data and confirm migration reversibility or a forward-fix plan before requesting production approval.
6. Deploy a preview, inspect build/runtime logs, and complete the release checklist in [Release evidence](RELEASE_EVIDENCE.md).

Production migrations and consequential production changes require explicit authorization. The additive migrations introduced in the current work still need isolated database verification before production use. Do not manually delete production records or storage objects as part of rollback.

For an application-only rollback, redeploy the last verified deployment or revert the specific application commit through GitHub and allow Vercel to build it. For a database change, prefer a reviewed forward migration. Restore a backup only under an approved recovery plan after confirming the affected records and data-loss window. Coordinate code rollback with schema compatibility because a code revert does not undo an applied migration.
