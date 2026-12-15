# Session: release preflight and current-flow documentation

## Outcome

- Updated the end-to-end guide, candidate diagrams, setup instructions, README deployment facts, Architecture, Decisions, and Past Mistakes for the implemented role-first and verified multi-role candidate flow.
- Clarified that the repository's role-specific application data remains separate, the normalized-email candidate profile is shared, same-role retries return the existing application, and a new role for an existing email requires single-use verification.
- Renamed the local multi-role migration to match the version confirmed as applied in Supabase: `20261215064047_allow_candidate_multiple_roles.sql`.
- Compared the feature checkout with both main refs. The current checkout is based on `origin/main` and contains one unpublished commit. Local `main` is an ancestor of the feature checkout and is three commits behind `origin/main`.
- Checked project source and available tools for GitLab configuration. No GitLab remote, CLI, configured session, project upload destination, or GitLab connector is available. The application stores uploads in the private Supabase bucket `ea_referral_resumes`.

## Verification limits

- No environment files or credential values were read.
- No GitLab destination or authenticated GitLab account could be identified from available project or integration configuration.
- Provider-backed UAT and production push remain pending. Do not treat code, migration history, or mocked tests as complete end-to-end verification.
