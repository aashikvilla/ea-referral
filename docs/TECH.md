# Technical overview

## Application

- Next.js App Router with TypeScript. Server Components are preferred, with Client Components for browser interaction.
- Route Handlers expose APIs. Domain behavior belongs in small typed modules under `src/lib/domain/`.
- Server-only modules hold privileged provider access and configuration. The application runs in connected mode and fails closed when required configuration is missing. User-facing routes must not use in-memory fallback records.
- Vercel Git integration is configured for production on `main`, with Preview deployments for other branches. Node.js 24 and npm are the project runtime/toolchain.

## Data and security

- Supabase Auth provides owner sessions. Owner authorization requires a verified session and exact match to server-side `ADMIN_USER_ID`.
- Server-side Supabase access persists applications and private files. Repository migrations define the schema and database transitions. Public client roles must not receive direct access to private referral tables.
- Canonical role IDs use `EA:<digits>`. One referral slot is maintained per canonical role. Confirmed referral outranks reservation. Unknown EA availability cannot admit intake.
- Candidate identity uses normalized email. Same-role requests are idempotent; requests for another role by an existing candidate require single-use email verification. Eligibility and evidence remain role-specific.
- Resumes and supporting files use a private Supabase Storage bucket. PDF/DOCX checks bound parsing and reject known active features, but are not antivirus scanning.
- OpenRouter assessment, when configured, is explicitly owner-triggered and advisory. Resend supports code and owner-approved email paths. Neither provider's end-to-end behavior is confirmed by mocked tests.

## Operational truth

Repository code, migrations, and provider configuration are separate evidence. Mocks do not verify live providers or SQL behavior. The project state documented in this repository has connected-flow gaps, including isolated end-to-end verification, email delivery verification, and inconsistencies between visible email-code status and legacy signed-in status APIs. Provider dashboards and deployment state can change, so this document avoids treating a configuration snapshot as proof of operation.

## Verification

- `npm test` runs domain and mocked server-contract tests.
- `npm run check` runs lint, type, formatting, and focused test checks.
- `npm run build` verifies a production build after application or Next.js configuration changes.
- These commands do not establish live provider, storage, Auth delivery, or SQL behavior. Full write-path verification belongs in an isolated Supabase project with a private bucket, deterministic EA availability responses, synthetic data, and a mail sink.

## Documentation boundaries

Project documentation is maintained in [Intent](INTENT.md), [Product requirements](PRD.md), [User flow](USERFLOW.md), and this technical overview. Next.js version-specific instructions remain in `AGENTS.md` and the installed Next.js docs.
