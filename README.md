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
