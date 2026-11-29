import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test, { afterEach } from "node:test";

import { POST as createJob } from "../src/app/api/admin/jobs/route.ts";
import { POST as processDeletion } from "../src/app/api/admin/deletion-requests/route.ts";
import { POST as submitApplication } from "../src/app/api/applications/route.ts";
import { POST as requestProfileCode } from "../src/app/api/profiles/code/route.ts";
import { POST as verifyProfileCode } from "../src/app/api/profiles/verify/route.ts";
import { POST as validateResume } from "../src/app/api/resumes/[id]/validate/route.ts";
import { POST as requestCandidateStatusAccess } from "../src/app/api/status/access/route.ts";
import { POST as recordIntakeAnalytics } from "../src/app/api/analytics/intake/route.ts";
import { createJobInput } from "../src/app/api/_lib.ts";
import {
  ACCESS_COOKIE,
  getSessionSummary,
  requireAdmin,
  requireUser,
} from "../src/server/auth.ts";
import { ApiError, parseJson } from "../src/server/http.ts";
import { isProfileVerified } from "../src/server/profile-verification.ts";
import { SupabaseReferralRepository } from "../src/server/supabase-repository.ts";

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };
const ADMIN_ID = "00000000-0000-4000-8000-000000000001";
const OTHER_ID = "00000000-0000-4000-8000-000000000002";
const testResumeBytes = await readFile(
  fileURLToPath(new URL("./fixtures/resume-contact.pdf", import.meta.url)),
);

function publicApplicationForm(canonicalJobId = "EA:508741") {
  const form = new FormData();
  form.set(
    "application",
    JSON.stringify({
      canonicalJobId,
      candidate: {
        firstName: "Alex",
        lastName: "Rivera",
        email: "alex.rivera@example.invalid",
        phone: "+1 555 010 0100",
        country: "Canada",
        relationship: "professional_network",
      },
      relationship: "professional_network",
      eligibility: {
        previouslyApplied: false,
        previouslyReferred: false,
        knowsOwner: false,
        inListedLocation: true,
      },
    }),
  );
  form.set(
    "resume",
    new File([new Uint8Array(testResumeBytes)], "resume-contact.pdf", {
      type: "application/pdf",
    }),
  );
  return form;
}

function configure(mode = "connected") {
  process.env.EA_REFERRAL_MODE = mode;
  process.env.SUPABASE_URL = "https://integration-test.supabase.co";
  process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_value";
  process.env.SUPABASE_SECRET_KEY = "sb_secret_test_value";
  process.env.ADMIN_USER_ID = ADMIN_ID;
  process.env.APP_ORIGIN = "https://referral.example.invalid";
}

function officialEaFixture(url, init = {}) {
  const parsed = new URL(String(url));
  if (parsed.hostname !== "jobs.ea.com") return null;
  if (parsed.pathname === "/en_US/careers/SearchJobs" && init.method === "POST")
    return new Response(null, {
      status: 302,
      headers: {
        location: "/en_US/careers/SearchJobs/508741?listFilterMode=1",
      },
    });
  if (parsed.pathname === "/en_US/careers/SearchJobs/508741")
    return new Response(
      '<html><div class="list-controls__text__legend" aria-label="1 results"></div><article class="article--result"><a href="https://jobs.ea.com/en_US/careers/JobDetail/Gameplay-Engineer/508741">Gameplay Engineer</a><span class="list-item-location">Vancouver, BC</span><span class="list-item-id">Role ID 508741</span><span class="list-item-workerType">Full time</span><span class="list-item-department">EA SPORTS</span></article></html>',
      { headers: { "content-type": "text/html" } },
    );
  if (parsed.pathname === "/en_US/careers/JobDetail/Gameplay-Engineer/508741")
    return new Response(
      '<html><head><meta property="og:title" content="Gameplay Engineer"><meta property="og:url" content="https://jobs.ea.com/en_US/careers/JobDetail/Gameplay-Engineer/508741"></head><body><article class="article--details"><div class="article__content__view__field field--locations"><div class="article__content__view__field__value">Vancouver, BC</div></div><div class="article__content__view__field"><div class="article__content__view__field__label">Role ID</div><div class="article__content__view__field__value">508741</div></div><div class="article__content__view__field"><div class="article__content__view__field__label">Worker Type</div><div class="article__content__view__field__value">Full time</div></div><div class="article__content__view__field"><div class="article__content__view__field__label">Studio/Department</div><div class="article__content__view__field__value">EA SPORTS</div></div><div>Gameplay Engineer description</div></article></body></html>',
      { headers: { "content-type": "text/html" } },
    );
  throw new Error(`Unexpected official EA request: ${parsed.href}`);
}

function fakeAuthFetch(id = ADMIN_ID) {
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    calls.push({ url: String(input), init });
    if (String(input).endsWith("/auth/v1/user")) {
      return Response.json({
        id,
        email: "owner@example.invalid",
        email_confirmed_at: "2026-10-24T00:00:00.000Z",
      });
    }
    throw new Error(`Unexpected network request: ${String(input)}`);
  };
  return calls;
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) delete process.env[key];
  }
  Object.assign(process.env, originalEnv);
});

test("connected config is explicit; disabled mode reports no authenticated session", async () => {
  configure("disabled");
  assert.deepEqual(
    await getSessionSummary(
      new Request("https://referral.example.invalid/api/auth/session"),
    ),
    {
      configured: false,
      authenticated: false,
      user: null,
      isAdmin: false,
    },
  );
});

test("intake analytics require same-origin verified auth and reject invalid funnel claims", async () => {
  configure();
  const noToken = await recordIntakeAnalytics(
    new Request("https://referral.example.invalid/api/analytics/intake", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://referral.example.invalid",
      },
      body: JSON.stringify({
        jobId: "00000000-0000-4000-8000-000000000010",
        event: "candidate_role_view",
      }),
    }),
  );
  assert.equal(noToken.status, 401);

  globalThis.fetch = async () => {
    throw new Error("Auth provider is unavailable in this contract test.");
  };
  const unauthenticated = await recordIntakeAnalytics(
    new Request("https://referral.example.invalid/api/analytics/intake", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://referral.example.invalid",
        authorization: "Bearer signed.jwt.token",
      },
      body: JSON.stringify({
        jobId: "00000000-0000-4000-8000-000000000010",
        event: "quick_checks_passed",
        eligibility: {
          previouslyApplied: true,
          previouslyReferred: false,
          knowsOwner: false,
          inListedLocation: true,
        },
      }),
    }),
  );
  assert.equal(unauthenticated.status, 503);
});

test("connected workspace funnel metrics count unique candidate-role keys for 30 days", async () => {
  configure();
  const samples = [
    [],
    [],
    [],
    [],
    [],
    [
      { kind: "candidate_role_view", session_key: "visit-a" },
      { kind: "candidate_role_view", session_key: "visit-a" },
      { kind: "candidate_role_view", session_key: "visit-b" },
      { kind: "intake_started", session_key: "visit-a" },
      { kind: "quick_checks_passed", session_key: "visit-a" },
      { kind: "quick_checks_passed", session_key: "visit-a" },
      { kind: "application_submitted", application_id: "app-a" },
      { kind: "referral_confirmed", application_id: "app-b" },
    ],
  ];
  const calls = [];
  globalThis.fetch = async (input) => {
    calls.push(String(input));
    const url = String(input);
    const index = url.includes("session_key")
      ? 5
      : url.includes("ea_referral_slots?")
        ? 4
        : calls.length - 1;
    return Response.json(samples[index] ?? []);
  };
  const workspace = await new SupabaseReferralRepository().getWorkspace();
  assert.deepEqual(workspace.funnelMetrics, {
    verifiedRoleVisits: 2,
    intakeStarts: 1,
    quickChecksPassed: 1,
    requestsSubmitted: 1,
    referralsConfirmed: 1,
  });
  const analyticsQuery = calls.find((url) =>
    url.includes("ea_referral_events?select=kind"),
  );
  assert.match(analyticsQuery, /created_at=gte\./);
  assert.match(analyticsQuery, /limit=10000/);
});

test("intake analytics only records eligible, verified candidate-role events", async () => {
  configure();
  const inserted = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url.endsWith("/auth/v1/user"))
      return Response.json({
        id: OTHER_ID,
        email: "candidate@example.invalid",
        email_confirmed_at: "2026-10-24T00:00:00.000Z",
      });
    if (url.includes("ea_referral_events?select=id")) return Response.json([]);
    if (url.endsWith("/ea_referral_events") && init.method === "POST") {
      inserted.push(JSON.parse(init.body));
      return new Response(null, { status: 201 });
    }
    throw new Error(`Unexpected analytics request: ${url}`);
  };

  const rejected = await recordIntakeAnalytics(
    new Request("https://referral.example.invalid/api/analytics/intake", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://referral.example.invalid",
        authorization: "Bearer signed.jwt.token",
      },
      body: JSON.stringify({
        event: "quick_checks_passed",
        eligibility: {
          previouslyApplied: true,
          previouslyReferred: false,
          knowsOwner: false,
          inListedLocation: true,
        },
      }),
    }),
  );
  assert.equal(rejected.status, 400);
  assert.equal(inserted.length, 0);

  const accepted = await recordIntakeAnalytics(
    new Request("https://referral.example.invalid/api/analytics/intake", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://referral.example.invalid",
        authorization: "Bearer signed.jwt.token",
      },
      body: JSON.stringify({ event: "candidate_role_view" }),
    }),
  );
  assert.equal(accepted.status, 200);
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0].kind, "candidate_role_view");
  assert.equal(inserted[0].job_id, null);
  assert.match(inserted[0].session_key, /^[a-f0-9]{64}$/);
  assert.equal(JSON.stringify(inserted[0]).includes(OTHER_ID), false);
});

test("missing access token is rejected without making an auth request", async () => {
  configure();
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    throw new Error("No request should be sent without a token");
  };
  await assert.rejects(
    requireUser(
      new Request("https://referral.example.invalid/api/admin/workspace"),
    ),
    (error) => error instanceof ApiError && error.status === 401,
  );
  assert.equal(called, false);
});

test("owner token is verified remotely and admin identity is matched to configured owner", async () => {
  configure();
  const calls = fakeAuthFetch();
  const user = await requireAdmin(
    new Request("https://referral.example.invalid/api/admin/workspace", {
      headers: { cookie: `${ACCESS_COOKIE}=signed.jwt.token` },
    }),
  );
  assert.equal(user.id, ADMIN_ID);
  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    "https://integration-test.supabase.co/auth/v1/user",
  );
  assert.equal(calls[0].init.headers.apikey, "sb_publishable_test_value");
  assert.equal(calls[0].init.headers.Authorization, "Bearer signed.jwt.token");
  assert.notEqual(calls[0].init.headers.apikey, "sb_secret_test_value");

  fakeAuthFetch(OTHER_ID);
  await assert.rejects(
    requireAdmin(
      new Request("https://referral.example.invalid/api/admin/workspace", {
        headers: { authorization: "Bearer signed.jwt.token" },
      }),
    ),
    (error) => error instanceof ApiError && error.status === 403,
  );

  globalThis.fetch = async () =>
    Response.json({ id: ADMIN_ID, email: "owner@example.invalid" });
  await assert.rejects(
    requireAdmin(
      new Request("https://referral.example.invalid/api/admin/workspace", {
        headers: { authorization: "Bearer signed.jwt.token" },
      }),
    ),
    (error) => error instanceof ApiError && error.status === 403,
  );
});

test("auth provider failures return unavailable errors while invalid sessions stay hidden", async () => {
  configure();
  globalThis.fetch = async () => {
    throw new Error("offline");
  };
  await assert.rejects(
    requireUser(
      new Request("https://referral.example.invalid/api/admin/workspace", {
        headers: { authorization: "Bearer signed.jwt.token" },
      }),
    ),
    (error) => error instanceof ApiError && error.status === 503,
  );
  await assert.rejects(
    getSessionSummary(
      new Request("https://referral.example.invalid/api/auth/session", {
        headers: { authorization: "Bearer signed.jwt.token" },
      }),
    ),
    (error) => error instanceof ApiError && error.status === 503,
  );
  globalThis.fetch = async () =>
    Response.json({ message: "invalid token" }, { status: 401 });
  assert.deepEqual(
    await getSessionSummary(
      new Request("https://referral.example.invalid/api/auth/session", {
        headers: { authorization: "Bearer signed.jwt.token" },
      }),
    ),
    {
      configured: true,
      authenticated: false,
      user: null,
      isAdmin: false,
    },
  );
});

test("request parser rejects wrong media type, malformed JSON, and oversized bodies", async () => {
  await assert.rejects(
    parseJson(
      new Request("https://referral.example.invalid/api/jobs", {
        method: "POST",
        body: "{}",
      }),
    ),
    (error) => error instanceof ApiError && error.status === 415,
  );
  await assert.rejects(
    parseJson(
      new Request("https://referral.example.invalid/api/jobs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{",
      }),
    ),
    (error) => error instanceof ApiError && error.status === 400,
  );
  await assert.rejects(
    parseJson(
      new Request("https://referral.example.invalid/api/jobs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ long: "x".repeat(500) }),
      }),
      100,
    ),
    (error) => error instanceof ApiError && error.status === 413,
  );
});

test("job request validation accepts canonical EA details and rejects URL lookalikes or extra fields", () => {
  const valid = createJobInput({
    canonicalJobId: "508741",
    title: "Gameplay Engineer",
    team: "EA SPORTS",
    location: "Vancouver, BC",
    locations: ["Vancouver, BC"],
    employmentType: "Full time",
    officialUrl: "https://jobs.ea.com/en_US/careers/JobDetail/508741",
    description: "Build game features.",
  });
  assert.equal(valid.canonicalJobId, "EA:508741");
  assert.throws(
    () =>
      createJobInput({
        canonicalJobId: "508741",
        title: "Gameplay Engineer",
        team: "EA SPORTS",
        location: "Vancouver, BC",
        locations: ["Vancouver, BC"],
        employmentType: "Full time",
        officialUrl:
          "https://jobs.ea.com.example.invalid/en_US/careers/JobDetail/508741",
        description: "Build game features.",
      }),
    ApiError,
  );
});

test("admin job creation is disabled because roles are created with complete candidate submissions", async () => {
  configure();
  let requests = 0;
  globalThis.fetch = async (input) => {
    requests += 1;
    if (String(input).endsWith("/auth/v1/user"))
      return Response.json({
        id: ADMIN_ID,
        email: "owner@example.invalid",
        email_confirmed_at: "2026-10-24T00:00:00.000Z",
      });
    throw new Error("Job creation must not call the repository");
  };
  const request = new Request(
    "https://referral.example.invalid/api/admin/jobs",
    {
      method: "POST",
      headers: {
        origin: "https://referral.example.invalid",
        "content-type": "application/json",
        authorization: "Bearer signed.jwt.token",
      },
      body: JSON.stringify({ canonicalJobId: "EA:508741" }),
    },
  );
  const response = await createJob(request);
  assert.equal(response.status, 404);
  assert.equal((await response.clone().json()).code, "not_found");
  assert.equal(requests, 1);

  requests = 0;
  globalThis.fetch = async () => {
    requests += 1;
    throw new Error("Unauthenticated mutation must not call any backend");
  };
  const unauthenticated = await createJob(
    new Request("https://referral.example.invalid/api/admin/jobs", {
      method: "POST",
      headers: {
        origin: "https://referral.example.invalid",
        "content-type": "application/json",
      },
      body: "{}",
    }),
  );
  assert.equal(unauthenticated.status, 401);
  assert.equal((await unauthenticated.clone().json()).code, "unauthorized");
  assert.equal(requests, 0);
});

test("profile lookup requires a single-use email code and does not create a candidate Auth account", async () => {
  configure();
  process.env.RESEND_API_KEY = "resend_test_key";
  process.env.RESEND_FROM_EMAIL = "referrals@example.invalid";
  const calls = [];
  let storedCodeHash;
  let sentCode;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith("/rpc/ea_referral_claim_public_submission"))
      return Response.json({ claimed: true });
    if (url.includes("ea_referral_candidates?"))
      return Response.json([
        {
          id: "candidate-row",
          first_name: "Alex",
          last_name: "Rivera",
          email: "alex.rivera@example.invalid",
          phone: "+1 555 010 0100",
          country: "Canada",
          current_title: "Gameplay Engineer",
          current_company: "Example Studio",
          relationship: "professional_network",
        },
      ]);
    if (url.endsWith("/rpc/ea_referral_request_profile_code")) {
      const body = JSON.parse(String(init.body));
      storedCodeHash = body.p_code_hash;
      assert.match(body.p_email_key, /^[a-f0-9]{64}$/);
      assert.match(body.p_code_hash, /^[a-f0-9]{64}$/);
      return Response.json({ allowed: true });
    }
    if (url === "https://api.resend.com/emails") {
      sentCode = String(JSON.parse(String(init.body)).text).match(
        /\b\d{6}\b/,
      )?.[0];
      return Response.json({ id: "email-test" });
    }
    if (url.endsWith("/rpc/ea_referral_consume_profile_code")) {
      assert.equal(JSON.parse(String(init.body)).p_code_hash, storedCodeHash);
      return Response.json({ verified: true });
    }
    if (url.includes("ea_referral_applications?")) return Response.json([]);
    throw new Error(`Unexpected profile verification request: ${url}`);
  };

  const requestResponse = await requestProfileCode(
    new Request("https://referral.example.invalid/api/profiles/code", {
      method: "POST",
      headers: {
        origin: "https://referral.example.invalid",
        "content-type": "application/json",
      },
      body: JSON.stringify({ email: "Alex.Rivera@example.invalid" }),
    }),
  );
  assert.equal(requestResponse.status, 200);
  const requestBody = await requestResponse.json();
  assert.equal(requestBody.ok, true);
  assert.doesNotMatch(requestBody.message, /found a profile/i);
  assert.match(sentCode, /^\d{6}$/);

  const verifyResponse = await verifyProfileCode(
    new Request("https://referral.example.invalid/api/profiles/verify", {
      method: "POST",
      headers: {
        origin: "https://referral.example.invalid",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        email: "alex.rivera@example.invalid",
        code: sentCode,
      }),
    }),
  );
  assert.equal(verifyResponse.status, 200);
  const verified = await verifyResponse.json();
  assert.equal(verified.profile.phone, "+1 555 010 0100");
  assert.equal(verified.statuses.length, 0);
  assert.match(
    verifyResponse.headers.get("set-cookie"),
    /HttpOnly; SameSite=Lax; Max-Age=1800; Secure/,
  );
  assert.equal(
    calls.some((url) => url.endsWith("/auth/v1/admin/users")),
    false,
  );
  assert.equal(
    isProfileVerified(
      "alex.rivera@example.invalid",
      decodeURIComponent(
        verifyResponse.headers
          .get("set-cookie")
          .split(";")[0]
          .split("=")
          .slice(1)
          .join("="),
      ),
    ),
    true,
  );
});

test("profile code requests for unknown emails return the same generic response without email delivery", async () => {
  configure();
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith("/rpc/ea_referral_claim_public_submission"))
      return Response.json({ claimed: true });
    if (url.includes("ea_referral_candidates?")) return Response.json([]);
    if (url.endsWith("/rpc/ea_referral_request_profile_code")) {
      assert.equal(JSON.parse(String(init.body)).p_code_hash, null);
      return Response.json({ allowed: true });
    }
    throw new Error(`Unexpected profile code request: ${url}`);
  };
  const response = await requestProfileCode(
    new Request("https://referral.example.invalid/api/profiles/code", {
      method: "POST",
      headers: {
        origin: "https://referral.example.invalid",
        "content-type": "application/json",
      },
      body: JSON.stringify({ email: "new.person@example.invalid" }),
    }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ok: true,
    message:
      "If a saved profile is available, we’ll send a code to prefill it. If no code arrives, continue with your details.",
  });
  assert.equal(
    calls.some((url) => url.includes("api.resend.com")),
    false,
  );
});

test("connected candidate submission accepts a verified resume and persists only through the submission RPC", async () => {
  configure();
  const calls = [];
  let submissionBody;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith("https://jobs.ea.com/en_US/careers/SearchJobs")) {
      if (init.method === "POST")
        return new Response(null, {
          status: 302,
          headers: {
            location: "/en_US/careers/SearchJobs/508741?listFilterMode=1",
          },
        });
      return new Response(
        '<html><div class="list-controls__text__legend" aria-label="1 results"></div><article class="article--result"><a href="https://jobs.ea.com/en_US/careers/JobDetail/Gameplay-Engineer/508741">Gameplay Engineer</a><span class="list-item-location">Vancouver, BC</span><span class="list-item-id">Role ID 508741</span><span class="list-item-workerType">Full time</span><span class="list-item-department">EA SPORTS</span></article></html>',
        { headers: { "content-type": "text/html" } },
      );
    }
    if (url.startsWith("https://jobs.ea.com/en_US/careers/JobDetail/"))
      return new Response(
        '<html><head><meta property="og:title" content="Gameplay Engineer"><meta property="og:url" content="https://jobs.ea.com/en_US/careers/JobDetail/Gameplay-Engineer/508741"></head><body><article class="article--details"><div class="article__content__view__field field--locations"><div class="article__content__view__field__value">Vancouver, BC</div></div><div class="article__content__view__field"><div class="article__content__view__field__label">Role ID</div><div class="article__content__view__field__value">508741</div></div><div class="article__content__view__field"><div class="article__content__view__field__label">Worker Type</div><div class="article__content__view__field__value">Full time</div></div><div class="article__content__view__field"><div class="article__content__view__field__label">Studio/Department</div><div class="article__content__view__field__value">EA SPORTS</div></div><div>Gameplay Engineer description</div></article></body></html>',
        { headers: { "content-type": "text/html" } },
      );
    if (url.includes("/storage/v1/object/"))
      return new Response(null, { status: 200 });
    if (url.includes("ea_referral_jobs?")) return Response.json([]);
    if (url.endsWith("/rpc/ea_referral_claim_public_submission"))
      return Response.json({ allowed: true });
    if (url.endsWith("/rpc/ea_referral_submit_public_application")) {
      submissionBody = JSON.parse(String(init.body));
      return Response.json({ id: "application-created" });
    }
    throw new Error(`Unexpected provider request: ${url}`);
  };
  const response = await submitApplication(
    new Request("https://referral.example.invalid/api/applications", {
      method: "POST",
      headers: {
        origin: "https://referral.example.invalid",
      },
      body: publicApplicationForm(),
    }),
  );
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), {
    ok: true,
    applicationId: "application-created",
    existing: false,
  });
  assert.ok(
    calls.some((url) =>
      url.endsWith("/rpc/ea_referral_submit_public_application"),
    ),
  );
  assert.equal(
    submissionBody.p_input.candidate.email,
    "alex.rivera@example.invalid",
  );
  assert.equal(submissionBody.p_input.profileVerified, false);
  assert.equal(submissionBody.p_input.resume.parserStatus, "ready");
  assert.ok(calls.some((url) => url.startsWith("https://jobs.ea.com/")));
  assert.ok(
    calls
      .filter((url) => !url.startsWith("https://jobs.ea.com/"))
      .every((url) => url.startsWith("https://integration-test.supabase.co/")),
  );
});

test("a duplicate candidate request returns its existing application without another write", async () => {
  configure();
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith("https://jobs.ea.com/"))
      return officialEaFixture(url, init);
    if (url.includes("/storage/v1/object/"))
      return new Response(null, { status: 200 });
    if (url.includes("ea_referral_jobs?")) return Response.json([]);
    if (url.endsWith("/rpc/ea_referral_claim_public_submission"))
      return Response.json({ allowed: true });
    if (url.endsWith("/rpc/ea_referral_submit_public_application"))
      return Response.json({ id: "existing-application", existing: true });
    if (url.includes("/storage/v1/object/"))
      return new Response(null, { status: 200 });
    throw new Error(`Unexpected duplicate check request: ${url}`);
  };
  const response = await submitApplication(
    new Request("https://referral.example.invalid/api/applications", {
      method: "POST",
      headers: {
        origin: "https://referral.example.invalid",
      },
      body: publicApplicationForm(),
    }),
  );
  const duplicateResult = await response.json();
  assert.equal(response.status, 200, JSON.stringify(duplicateResult));
  assert.deepEqual(duplicateResult, {
    ok: true,
    applicationId: "existing-application",
    existing: true,
  });
  assert.ok(calls.some((url) => url.includes("jobs.ea.com")));
  assert.equal(
    calls.some((url) =>
      url.includes("/rpc/ea_referral_submit_public_application"),
    ),
    true,
  );
});

test("a reserved referral slot blocks a new submission before upload or persistence checks", async () => {
  configure();
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith("https://jobs.ea.com/"))
      return officialEaFixture(url, init);
    if (url.includes("ea_referral_jobs?"))
      return Response.json([{ id: "00000000-0000-4000-8000-000000000010" }]);
    if (url.includes("ea_referral_slots?"))
      return Response.json([{ status: "reserved" }]);
    throw new Error(`Unexpected filled-slot request: ${url}`);
  };
  const response = await submitApplication(
    new Request("https://referral.example.invalid/api/applications", {
      method: "POST",
      headers: {
        origin: "https://referral.example.invalid",
      },
      body: publicApplicationForm(),
    }),
  );
  assert.equal(response.status, 409);
  assert.match((await response.json()).message, /being prepared/i);
  assert.equal(
    calls.some((url) =>
      url.includes("/rpc/ea_referral_submit_public_application"),
    ),
    false,
  );
  assert.equal(
    calls.some((url) => url.includes("/storage/v1/object/")),
    false,
  );
  assert.ok(calls.some((url) => url.startsWith("https://jobs.ea.com")));
});

test("owner deletion contract removes private storage before recording completion", async () => {
  configure();
  const requestId = "00000000-0000-4000-8000-000000000020";
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, method: init.method ?? "GET", body: init.body });
    if (url.endsWith("/auth/v1/user"))
      return Response.json({
        id: ADMIN_ID,
        email: "owner@example.invalid",
        email_confirmed_at: "2026-10-24T00:00:00.000Z",
      });
    if (url.endsWith("/rpc/ea_referral_deletion_paths"))
      return Response.json([
        {
          bucket: "ea_referral_resumes",
          storage_path: `${OTHER_ID}/resume/resume.pdf`,
        },
      ]);
    if (url.endsWith("/storage/v1/object/ea_referral_resumes"))
      return new Response(null, { status: 200 });
    if (url.includes("ea_referral_deletion_requests?"))
      return Response.json([{ auth_user_id: OTHER_ID }]);
    if (url.endsWith("/ea_referral_jobs?select=id"))
      return Response.json([{ id: "00000000-0000-4000-8000-000000000010" }]);
    if (url.includes("ea_referral_events?") && init.method === "DELETE")
      return new Response(null, { status: 204 });
    if (url.endsWith("/rpc/ea_referral_process_deletion"))
      return Response.json({ ok: true });
    throw new Error(`Unexpected provider request: ${url}`);
  };
  const response = await processDeletion(
    new Request(
      "https://referral.example.invalid/api/admin/deletion-requests",
      {
        method: "POST",
        headers: {
          origin: "https://referral.example.invalid",
          "content-type": "application/json",
          authorization: "Bearer signed.jwt.token",
        },
        body: JSON.stringify({ id: requestId }),
      },
    ),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ok: true,
    id: requestId,
    status: "completed",
  });
  const storageIndex = calls.findIndex(({ method }) => method === "DELETE");
  const completionIndex = calls.findIndex(({ url }) =>
    url.endsWith("/rpc/ea_referral_process_deletion"),
  );
  assert.notEqual(storageIndex, -1);
  assert.ok(storageIndex < completionIndex);
  const storageRequest = calls[storageIndex];
  assert.deepEqual(JSON.parse(storageRequest.body), {
    prefixes: [`${OTHER_ID}/resume/resume.pdf`],
  });
});

test("resume validation scopes lookup to the authenticated candidate", async () => {
  configure();
  const calls = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith("/auth/v1/user"))
      return Response.json({
        id: OTHER_ID,
        email: "candidate@example.invalid",
        email_confirmed_at: "2026-10-24T00:00:00.000Z",
      });
    if (url.includes("ea_referral_resumes?")) return Response.json([]);
    throw new Error(`An unowned resume must not be read: ${url}`);
  };
  const response = await validateResume(
    new Request(
      `https://referral.example.invalid/api/resumes/${ADMIN_ID}/validate`,
      {
        method: "POST",
        headers: {
          origin: "https://referral.example.invalid",
          authorization: "Bearer signed.jwt.token",
        },
      },
    ),
    { params: Promise.resolve({ id: ADMIN_ID }) },
  );
  assert.equal(response.status, 404);
  assert.deepEqual(calls, [
    "https://integration-test.supabase.co/auth/v1/user",
    `https://integration-test.supabase.co/rest/v1/ea_referral_resumes?select=*&id=eq.${ADMIN_ID}&auth_user_id=eq.${OTHER_ID}&limit=1`,
  ]);
});

test("candidate status access never sends email while delivery is deferred", async () => {
  configure();
  globalThis.fetch = async () => {
    throw new Error("Email delivery is not configured and must not be called");
  };
  const response = await requestCandidateStatusAccess(
    new Request("https://referral.example.invalid/api/status/access", {
      method: "POST",
      headers: {
        origin: "https://referral.example.invalid",
        "content-type": "application/json",
      },
      body: JSON.stringify({ email: "candidate@example.invalid" }),
    }),
  );
  assert.equal(response.status, 503);
  assert.match(
    (await response.json()).error.message,
    /email verification is not configured/i,
  );
});

test("repository RPC calls use server credentials and pass actor IDs explicitly", async () => {
  configure();
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    calls.push({ url: String(input), init });
    return Response.json({
      job_id: "00000000-0000-4000-8000-000000000010",
      application_id: "00000000-0000-4000-8000-000000000011",
      status: "reserved",
      updated_at: "2026-10-24T00:00:00.000Z",
    });
  };
  const repository = new SupabaseReferralRepository();
  const slot = await repository.reserveReferral("job-1", "app-1", ADMIN_ID);
  assert.equal(slot.status, "reserved");
  assert.equal(
    calls[0].url,
    "https://integration-test.supabase.co/rest/v1/rpc/ea_referral_reserve",
  );
  assert.equal(calls[0].init.headers.apikey, "sb_secret_test_value");
  assert.equal(calls[0].init.headers.Authorization, undefined);
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    p_actor_id: ADMIN_ID,
    p_job_id: "job-1",
    p_application_id: "app-1",
  });
});

test("a candidate cannot submit for another role after an application exists", async () => {
  configure();
  let requestBody;
  globalThis.fetch = async (_input, init = {}) => {
    requestBody = JSON.parse(String(init.body));
    return Response.json(
      {
        code: "23505",
        message: "candidate_already_applied_for_another_role",
      },
      { status: 409 },
    );
  };
  const repository = new SupabaseReferralRepository();
  await assert.rejects(
    repository.createApplication({ jobId: "EA:508741" }),
    (error) => {
      assert.equal(error.status, 409);
      assert.match(error.message, /already applied for another EA role/i);
      return true;
    },
  );
  assert.equal(requestBody.p_actor_id, undefined);
  assert.equal(requestBody.p_input.jobId, "EA:508741");
});

test("legacy service role JWT is sent as both API key and bearer token", async () => {
  configure();
  process.env.SUPABASE_SECRET_KEY = "legacy.service.role.jwt";
  let headers;
  globalThis.fetch = async (_input, init = {}) => {
    headers = init.headers;
    return Response.json([]);
  };
  const repository = new SupabaseReferralRepository();
  await repository.listJobs(false);
  assert.equal(headers.apikey, "legacy.service.role.jwt");
  assert.equal(headers.Authorization, "Bearer legacy.service.role.jwt");
});

test("candidate status repository query scopes by verified user and selects status fields only", async () => {
  configure();
  let requestedUrl = "";
  globalThis.fetch = async (input) => {
    requestedUrl = String(input);
    return Response.json([]);
  };
  const repository = new SupabaseReferralRepository();
  const status = await repository.getCandidateStatus(
    "application-id",
    OTHER_ID,
  );
  assert.equal(status, null);
  assert.match(requestedUrl, /select=id,job_id,status,submitted_at/);
  assert.match(requestedUrl, new RegExp(`user_id=eq\\.${OTHER_ID}`));
  assert.match(requestedUrl, /id=eq\.application-id/);
  assert.doesNotMatch(requestedUrl, /email|phone|resume/);
});
