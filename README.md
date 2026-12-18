# EA Referral Assistant

A connected single-owner referral workspace for candidate intake, application status, and private owner review. The application uses Supabase for authentication, database records, and private file storage. It does not generate pretend records or submit referrals to EA automatically.

Project documentation distinguishes intent and voice, behavior requirements, current flow, user guidance, architecture, and verification evidence. Read [Intent](docs/INTENT.md), [Voice and intent](docs/VOICE_AND_INTENT.md), [Product requirements](docs/PRD.md), [User flow](docs/USERFLOW.md), [User guide](docs/EA_Referral_Assistant_User_Guide.md), [Technical overview](docs/TECH.md), and [Release evidence](docs/RELEASE_EVIDENCE.md).

## Run locally

Requirements: Node.js 24 (selected by `.nvmrc`) and npm. Copy `.env.example` to `.env.local`, then configure the required connected settings before starting the app:

```sh
npm ci
npm run dev
```

The server fails closed until required Supabase and owner settings are valid. Do not put private keys in browser-prefixed variables or commit `.env.local`.

## GitHub Codespaces

Create a Codespace from the repository. The devcontainer uses Node.js 24, runs `npm ci` after creation, and starts Next.js on `0.0.0.0:3000`. `APP_ORIGIN` is set at startup to `https://${CODESPACE_NAME}-3000.app.github.dev`. The forwarded port is private by default; use the Codespaces Ports panel to open it to yourself.

Before creating the Codespace, add the required repository or organization Codespaces secrets in GitHub Settings. Use these names: `EA_REFERRAL_MODE`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, and `ADMIN_USER_ID`. Set `EA_REFERRAL_MODE` to `connected`. Codespaces injects available secrets as environment variables; do not paste them into files, commit them, or print them in terminal output. Optional provider secrets are only needed when using those integrations.

**This Codespace connects to the existing Production Supabase project.** Any real candidate submission, status change, owner action, email, or uploaded file can affect production data or users. Use it for development only with care; no isolated database or test-data mode is configured here. Do not use real candidate information for experiments.

## Required environment variables

- `EA_REFERRAL_MODE=connected`
- `APP_ORIGIN`
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY` (server-only)
- `ADMIN_USER_ID` (UUID of the owner’s Supabase Auth user)

Optional integrations are documented in `.env.example`: owner-triggered advisory assessment through OpenRouter and owner-approved Resend notifications. PDF and DOCX files pass bounded in-process format, active-content, and parser checks before storage in the private Supabase bucket. These checks are not a full antivirus scan.

## Commands

```sh
npm run dev          # Start the development server
npm test             # Run domain unit tests and mocked server-contract tests
npm run lint         # Run ESLint
npm run typecheck    # Run TypeScript checks
npm run format       # Format supported files
npm run format:check # Check formatting
npm run check        # Lint, typecheck, formatting, and tests
npm run build        # Build for production
npm run start        # Serve the production build
```

## Current deployment state

The repository contains deployment configuration and database migrations. Provider configuration and live deployment state can change, so check the provider dashboards before relying on them. The [technical overview](docs/TECH.md) records known architecture and verification limits.

Configure and verify Supabase email OTP delivery before using connected sign-in and intake.

## Boundaries

The owner makes all referral decisions and completes any EA portal submission manually. The application does not scrape EA or LinkedIn, read LinkedIn messages, or infer hiring outcomes. Optional work samples do not raise evidence scores.
