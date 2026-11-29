# Resend, Supabase, and Vercel Setup

Use this checklist to test email now without buying a domain. Resend provides a test sender. It can send only to the email address on your Resend account. To receive owner codes, that must be the same address as the Supabase owner account. The Vercel `vercel.app` address is for the website and does not give you control of email DNS. [Resend test sender limits](https://vercel.com/academy/visual-workflow-builder-on-vercel/resend-plugin)

## 1. Create a Resend API key

1. Sign in at [Resend](https://resend.com/login).
2. Open [Resend API Keys](https://resend.com/api-keys), select **Create API Key**, and allow email sending.
3. Copy the key when Resend shows it. Add it to Vercel and Supabase in the steps below. Do not paste it into chat or source code.

## 3. Configure Resend variables in Vercel

Open [EA Referral Environment Variables](https://vercel.com/aashikvillas-projects/ea-referral/settings/environment-variables). Add or replace these two variables and select **Production**:

| Name                | Value                                                            |
| ------------------- | ---------------------------------------------------------------- |
| `RESEND_API_KEY`    | The Resend API key from step 1                                   |
| `RESEND_FROM_EMAIL` | `onboarding@resend.dev` for testing to your Resend account email |

Mark `RESEND_API_KEY` as **Secret**. `RESEND_FROM_EMAIL` is a sender address, not a credential. Save the values. Vercel applies changed environment variables to new deployments, so redeploy after saving.

These two variables let the application send candidate profile codes and owner-approved notifications through Resend's HTTP API.

After changing either value, redeploy from [Vercel Deployments](https://vercel.com/aashikvillas-projects/ea-referral/deployments) or push the verified code to the configured production branch.

## 4. Configure Supabase Auth to use Resend SMTP

Open [Supabase Authentication Providers](https://supabase.com/dashboard/project/xqotcezfgirjdoowxpkz/auth/providers) and configure **Email**. Enable email sign-in. The owner account must already exist under [Authentication Users](https://supabase.com/dashboard/project/xqotcezfgirjdoowxpkz/auth/users).

Open the project's Auth email/SMTP settings and enable custom SMTP with these values:

| Field         | Value                               |
| ------------- | ----------------------------------- |
| SMTP host     | `smtp.resend.com`                   |
| SMTP port     | `465`                               |
| SMTP username | `resend`                            |
| SMTP password | The same Resend API key from step 1 |
| Sender email  | `onboarding@resend.dev`             |
| Sender name   | `EA Referral Assistant`             |

Port 465 is Resend's recommended SSL option. Save the SMTP settings. Supabase Auth uses these settings directly, separately from Vercel. With Resend's test sender, email delivery is limited to the email address on the Resend account. This is enough to test the owner code only when that is also the owner's Supabase email.

### Set the numeric owner sign-in code

In Supabase **Authentication → Email Templates → Magic Link**, set the subject to `Your EA Referral Assistant sign-in code`. The message body must display `{{ .Token }}`. This app asks Supabase for an 8-digit code and accepts 6–8 digits. Do not replace the token with `{{ .ConfirmationURL }}` because the app sign-in page asks for a code.

### Set the Auth site URL

Open [Supabase Auth URL Configuration](https://supabase.com/dashboard/project/xqotcezfgirjdoowxpkz/auth/url-configuration).

- Site URL: `https://ea-referral.vercel.app`
- Redirect URLs: include `https://ea-referral.vercel.app/**` and, for local browser work, `http://localhost:3000/**`

Save the configuration. Supabase requires custom SMTP for reliable production Auth email delivery and for editing templates on affected Free projects. [Supabase custom SMTP guide](https://supabase.com/docs/guides/auth/auth-smtp) · [Supabase email templates](https://supabase.com/docs/guides/auth/auth-email-templates)

## 5. Confirm the existing owner account

In [Supabase Authentication Users](https://supabase.com/dashboard/project/xqotcezfgirjdoowxpkz/auth/users), confirm that the intended owner account exists and is email-confirmed. Copy its UUID. Set `ADMIN_USER_ID` to that UUID in Vercel. The previously supplied owner UUID is `621ab84c-f821-4fac-b40b-2e7df172e1cf`; use it only if it still matches the intended owner shown in this project.

The app grants owner access only when the signed-in Supabase user UUID matches `ADMIN_USER_ID`.

## 6. Check Supabase project values

Open [Supabase API Keys](https://supabase.com/dashboard/project/xqotcezfgirjdoowxpkz/settings/api-keys). Copy the API URL and current key types from this project:

| Vercel variable            | Value source                                                     |
| -------------------------- | ---------------------------------------------------------------- |
| `SUPABASE_URL`             | Project URL, normally `https://xqotcezfgirjdoowxpkz.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key, usually begins `sb_publishable_`                |
| `SUPABASE_SECRET_KEY`      | Secret key, usually begins `sb_secret_`; server-side only        |

Keep the secret key in Vercel as **Secret**. Never prefix it with `NEXT_PUBLIC_` and never put it in a client component. The app uses this server key for the database and file bucket.

## 7. Verify the complete Vercel Production environment

Open [EA Referral Environment Variables](https://vercel.com/aashikvillas-projects/ea-referral/settings/environment-variables). Production should have these names:

| Name                         | Production value                                                                                                            |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `EA_REFERRAL_MODE`           | `connected`                                                                                                                 |
| `APP_ORIGIN`                 | `https://ea-referral.vercel.app`                                                                                            |
| `SUPABASE_URL`               | Project URL from step 6                                                                                                     |
| `SUPABASE_PUBLISHABLE_KEY`   | Project publishable key from step 6                                                                                         |
| `SUPABASE_SECRET_KEY`        | Project secret key from step 6, Secret type                                                                                 |
| `ADMIN_USER_ID`              | Confirmed owner UUID from step 5                                                                                            |
| `RESEND_API_KEY`             | Resend sending key from step 1, Secret type                                                                                 |
| `RESEND_FROM_EMAIL`          | `onboarding@resend.dev` while testing. Use an address on your verified domain when sending to candidates.                   |
| `OPENROUTER_API_KEY`         | OpenRouter API key, Secret type, if owner AI assessment is enabled                                                          |
| `OPENROUTER_MODEL`           | `google/gemma-4-31b-it:free`                                                                                                |
| `OPENROUTER_FALLBACK_MODELS` | `google/gemma-4-26b-a4b-it:free,liquid/lfm-3-1.7b:free,xingchen-agi/xing4.0-29b-a4b:free,nvidia/nemotron-3.5-super-vl:free` |

Create an OpenRouter key at [OpenRouter API Keys](https://openrouter.ai/settings/keys). This project permits free models only. The model and fallback values are optional because the app has these defaults, but listing them explicitly makes the deployment setup visible.

Use **Production** for the production credentials. Do not copy production database credentials into Preview unless you intentionally want Preview to read and write production data. Vercel Secret values cannot be read back after saving, so verify secret values by replacing them with the intended key if uncertain. [Vercel environment variable guide](https://vercel.com/docs/environment-variables/managing-environment-variables)

## 8. Local `.env.local` values

For local development, copy `.env.example` to `.env.local`. Add the same variable names and values, using `APP_ORIGIN=http://localhost:3000`. Do not commit `.env.local`. If local development points at the production Supabase project, browser submission will write to production. Stop before the final submit step unless the request is intended to create a production application.

## 9. Verify the test setup

1. In Supabase Auth, send one owner sign-in code. With the Resend test sender, the owner email must also be the email address on the Resend account.
2. Sign in at [EA Referral Admin Sign-in](https://ea-referral.vercel.app/sign-in?next=%2Fadmin) and confirm the admin workspace opens.
3. Redeploy after changing Vercel environment variables.
4. Use the public job lookup to verify a currently open role. The live listing can close, so use the current exact job ID.
5. A full candidate submission writes a persistent candidate, application, and resume record. Submit only a request that should remain in the production workspace.

## When real candidates will receive email

The Resend test sender cannot send to arbitrary candidate addresses. For that, add a domain you control in [Resend Domains](https://resend.com/domains), publish the DNS records Resend supplies, and wait for **Verified**. Then set `RESEND_FROM_EMAIL` and the Supabase SMTP sender email to an address on that domain, such as `referrals@mail.yourdomain.com`. Reuse the same sending key. No separate mailbox purchase is required, but you do need to control the domain's DNS. [Resend domain verification](https://resend.com/changelog/new-domains-workflow)

## Rollout order for account-free candidate intake

The current deployed release still requires candidate Supabase sign-in. Deploy the account-free candidate flow before disabling new Supabase signups. After that flow is live and verified, disable new signups under Supabase Authentication settings. Existing owner accounts can continue to sign in. The new app code requests owner OTP with account creation disabled, so only the pre-provisioned owner account should receive an owner code.

## Current project notes

The production Supabase project is `ea-referral` (`xqotcezfgirjdoowxpkz`) in `ap-south-1`. Its eight database migrations are already applied. Do not reapply them. The current owner email send failed with an SMTP authentication error. Replace the SMTP password with the Resend key from step 1. The Vercel variable names are present, but their secret values are hidden after saving.
