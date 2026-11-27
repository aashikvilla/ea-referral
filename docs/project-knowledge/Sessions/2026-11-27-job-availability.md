# Session: EA job 216652 verification

- The production `POST /api/jobs/availability` accepts numeric `216652` and normalizes it to `EA:216652`, but currently returns `unknown` with reason `unverifiable`.
- A read-only request to the official EA page `https://jobs.ea.com/en_US/careers/JobDetail/Product-Analyst/216652` returned HTTP 200 with `og:title` `Product Analyst` and an EA-hosted Apply link. Its raw HTML has no JSON-LD `JobPosting`, which is the only positive listing evidence the automated checker currently accepts. An Apply link alone is not enough to claim the listing is open.
- Production `GET /api/jobs` returned HTTP 200 with zero configured jobs. A candidate lookup does not create a referral job record; an owner must add the role details and manually verify availability before referral intake can proceed.
- Updated candidate lookup to use a fresh (24-hour) owner-manual availability record before asking the EA page parser. Unknown/stale jobs still fail closed. The unknown response now explains that the owner needs to verify the role.
- Validation: 69 tests pass; lint, TypeScript, and targeted Prettier checks pass. Repository-wide `npm run check` still fails at Prettier on 83 existing files. `npm run build` succeeded on retry after Next.js displayed a security-upgrade warning for the installed 16.4.3 version.
