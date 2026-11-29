# Architecture

- Next.js App Router with Server Components by default. Candidate, status, and owner actions use connected server APIs.
- HTTP APIs are Route Handlers. Privileged provider access and configuration stay in server-only modules.
- Connected persistence uses Supabase service-role calls behind server-side identity and owner checks. Public table grants remain absent; RLS and FORCE RLS are enabled.
- Vercel Git integration deploys `main` as Production and other branches as Preview. The project uses Node 24, `npm ci`, and `npm run build`.
- The application fails closed when connected mode or any required provider setting is missing. It does not serve in-memory fallback records.
- Candidate job lookup uses the server-side EA Careers adapter and keeps listing metadata transient until successful submission. Public flows do not enumerate stored jobs; job plus application creation is atomic in the submission RPC. Staged resumes can have a null `job_id` until submission.
- Candidate intake is account-free. A normalized email identifies the profile and enforces the one-role-per-candidate rule in the submission RPC. Same-role retries return the existing application; another role is blocked.
- A single-use email code is required before returning saved profile details or status. Public form entry and first submissions do not require a candidate account or code. The owner remains authenticated through Supabase Auth.
