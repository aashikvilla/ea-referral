import assert from "node:assert/strict";
import test from "node:test";

import { POST as checkAvailability } from "../src/app/api/jobs/availability/route.ts";
import { checkEaListingAvailability } from "../src/server/ea-listing-availability.ts";

const checkedAt = new Date("2026-11-27T12:00:00.000Z");
const canonicalJobId = "EA:508741";

function searchPage({
  id = "508741",
  results = 1,
  title = "Product Analyst",
} = {}) {
  if (results === 0)
    return new Response(
      '<html><div class="list-controls__text__legend" aria-label="0 results"></div><h3>No jobs found</h3></html>',
      { headers: { "content-type": "text/html; charset=utf-8" } },
    );
  return new Response(
    `<html><div class="list-controls__text__legend" aria-label="1 results"></div><article class="article article--result article--non-toggle"><h3><a href="https://jobs.ea.com/en_US/careers/JobDetail/Product-Analyst/${id}">${title}</a></h3><span class="list-item-location">Hyderabad, India</span><span class="list-item-id">Role ID ${id}</span><span class="list-item-workerType">Regular Employee</span><span class="list-item-department">EA Mobile</span></article></html>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
}

function detailPage({
  id = "508741",
  title = "Product Analyst",
  description,
} = {}) {
  return new Response(
    `<html><head><meta property="og:title" content="${title}"><meta property="og:url" content="https://jobs.ea.com/en_US/careers/JobDetail/Product-Analyst/${id}"></head><body><article class="article article--details"><div class="article__content__view__field field--locations"><div class="article__content__view__field__value"><strong>Locations</strong>: Hyderabad, Telangana, India<br></div></div><div class="article__content__view__field"><div class="article__content__view__field__label">Role ID</div><div class="article__content__view__field__value">${id}</div></div><div class="article__content__view__field"><div class="article__content__view__field__label">Worker Type</div><div class="article__content__view__field__value">Regular Employee</div></div><div class="article__content__view__field"><div class="article__content__view__field__label">Studio/Department</div><div class="article__content__view__field__value">EA Mobile</div></div><div class="article__content__view__field__value">${description ?? `${title} — What you will do: use data to help the team.`}</div></article></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
}

function officialFetcher({ search, detail } = {}) {
  const requests = [];
  const fetcher = async (url, init = {}) => {
    const parsed = new URL(String(url));
    requests.push({ url: parsed, init });
    if (
      parsed.pathname === "/en_US/careers/SearchJobs" &&
      init.method === "POST"
    ) {
      assert.equal(new URLSearchParams(init.body).get("search"), "508741");
      return new Response(null, {
        status: 302,
        headers: {
          location:
            "/en_US/careers/SearchJobs/508741?listFilterMode=1&jobRecordsPerPage=20",
        },
      });
    }
    if (parsed.pathname.startsWith("/en_US/careers/SearchJobs/"))
      return search ?? searchPage();
    if (parsed.pathname.includes("/JobDetail/")) return detail ?? detailPage();
    throw new Error(`Unexpected EA request ${parsed.href}`);
  };
  return { fetcher, requests };
}

test("an exact EA public search result and matching detail page establish an open listing", async () => {
  const { fetcher, requests } = officialFetcher();
  const result = await checkEaListingAvailability(canonicalJobId, {
    now: checkedAt,
    fetcher,
  });

  assert.equal(result.status, "open");
  assert.equal(result.source, "official");
  assert.equal(result.reason, "active_listing");
  assert.equal(result.listing.canonicalJobId, canonicalJobId);
  assert.equal(result.listing.title, "Product Analyst");
  assert.equal(result.listing.team, "EA Mobile");
  assert.equal(result.listing.location, "Hyderabad, Telangana, India");
  assert.equal(result.listing.locations[0], "Hyderabad, Telangana, India");
  assert.equal(result.listing.employmentType, "Regular Employee");
  assert.equal(
    result.listing.officialUrl,
    "https://jobs.ea.com/en_US/careers/JobDetail/Product-Analyst/508741",
  );
  assert.match(result.listing.description, /Product Analyst/);
  assert.match(result.listing.description, /What you will do/);
  assert.equal(result.checkedAt, checkedAt.toISOString());
  assert.equal(requests.length, 3);
  assert.equal(requests[0].url.hostname, "jobs.ea.com");
  assert.equal(requests[0].init.cache, "no-store");
  assert.equal(
    requests[2].url.pathname,
    "/en_US/careers/JobDetail/Product-Analyst/508741",
  );
});

test("matching official role metadata is sufficient when the description omits the title", async () => {
  const { fetcher } = officialFetcher({
    search: searchPage({ title: "Analyst,Product" }),
    detail: detailPage({
      title: "Analyst,Product",
      description: "What you will do: use data to help the team.",
    }),
  });
  const result = await checkEaListingAvailability(canonicalJobId, {
    now: checkedAt,
    fetcher,
  });

  assert.equal(result.status, "open");
  assert.equal(result.listing.title, "Analyst,Product");
  assert.match(result.listing.description, /What you will do/);
});

test("an official exact search with zero current results is not listed", async () => {
  const { fetcher } = officialFetcher({ search: searchPage({ results: 0 }) });
  const result = await checkEaListingAvailability(canonicalJobId, {
    now: checkedAt,
    fetcher,
  });

  assert.equal(result.status, "closed");
  assert.equal(result.source, "official");
  assert.equal(result.reason, "listing_not_found");
  assert.equal(result.listing, null);
});

test("a search result for a different ID never proves the requested role is open", async () => {
  const { fetcher } = officialFetcher({ search: searchPage({ id: "508742" }) });
  const result = await checkEaListingAvailability(canonicalJobId, {
    now: checkedAt,
    fetcher,
  });

  assert.equal(result.status, "unknown");
  assert.equal(result.source, "unknown");
  assert.equal(result.reason, "unverifiable");
});

test("malformed or generic search HTML remains unknown", async () => {
  const { fetcher } = officialFetcher({
    search: new Response("<html><body>Careers at EA</body></html>", {
      headers: { "content-type": "text/html" },
    }),
  });
  const result = await checkEaListingAvailability(canonicalJobId, {
    now: checkedAt,
    fetcher,
  });
  assert.equal(result.status, "unknown");
  assert.equal(result.source, "unknown");
});

test("detail evidence with a mismatched job ID remains unknown", async () => {
  const { fetcher } = officialFetcher({ detail: detailPage({ id: "508742" }) });
  const result = await checkEaListingAvailability(canonicalJobId, {
    now: checkedAt,
    fetcher,
  });
  assert.equal(result.status, "unknown");
  assert.equal(result.listing, null);
});

test("an inaccessible detail page and EA network errors remain unknown", async () => {
  const { fetcher } = officialFetcher({
    detail: new Response("blocked", { status: 403 }),
  });
  const detailBlocked = await checkEaListingAvailability(canonicalJobId, {
    now: checkedAt,
    fetcher,
  });
  const failed = await checkEaListingAvailability(canonicalJobId, {
    now: checkedAt,
    fetcher: async () => {
      throw new Error("Network unavailable");
    },
  });

  assert.equal(detailBlocked.status, "unknown");
  assert.equal(failed.status, "unknown");
  assert.equal(failed.reason, "unverifiable");
});

test("a redirect outside EA's official careers host is not followed", async () => {
  const requests = [];
  const result = await checkEaListingAvailability(canonicalJobId, {
    now: checkedAt,
    fetcher: async (url, init) => {
      requests.push({ url: String(url), init });
      return new Response("", {
        status: 302,
        headers: { location: "https://example.invalid/jobs" },
      });
    },
  });

  assert.equal(result.status, "unknown");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://jobs.ea.com/en_US/careers/SearchJobs");
});

test("invalid IDs are rejected before an external request", async () => {
  let requested = false;
  const result = await checkEaListingAvailability(
    "https://example.invalid/123",
    {
      now: checkedAt,
      fetcher: async () => {
        requested = true;
        throw new Error("Invalid input must not fetch");
      },
    },
  );
  assert.equal(requested, false);
  assert.equal(result.status, "unknown");
});

test("the public route persists a verified open listing and returns no internal job ID", async () => {
  const originalFetch = globalThis.fetch;
  const priorEnv = Object.fromEntries(
    [
      "EA_REFERRAL_MODE",
      "SUPABASE_URL",
      "SUPABASE_PUBLISHABLE_KEY",
      "SUPABASE_SECRET_KEY",
      "ADMIN_USER_ID",
      "APP_ORIGIN",
    ].map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, {
    EA_REFERRAL_MODE: "connected",
    SUPABASE_URL: "https://supabase.example.invalid",
    SUPABASE_PUBLISHABLE_KEY: "test-publishable",
    SUPABASE_SECRET_KEY: "test-secret",
    ADMIN_USER_ID: "621ab84c-f821-4fac-b40b-2e7df172e1cf",
    APP_ORIGIN: "https://referral.example.invalid",
  });
  const { fetcher } = officialFetcher();
  const backendCalls = [];
  globalThis.fetch = async (url, init) => {
    if (new URL(String(url)).hostname === "supabase.example.invalid") {
      backendCalls.push({ url: String(url), method: init?.method ?? "GET" });
      if (String(url).endsWith("/rpc/ea_referral_upsert_verified_open_job")) {
        const args = JSON.parse(String(init.body));
        assert.equal(args.p_listing.canonicalJobId, canonicalJobId);
        return Response.json({
          job: {
            id: "00000000-0000-4000-8000-000000000010",
            canonical_job_id: canonicalJobId,
            title: "Product Analyst",
            team: "EA SPORTS",
            location: "Vancouver, BC",
            locations: ["Vancouver, BC"],
            employment_type: "Full time",
            official_url: `https://jobs.ea.com/en_US/careers/JobDetail/Product-Analyst/${canonicalJobId.slice(3)}`,
            description: "Build useful products.",
            status: "open",
            availability: "open",
            availability_source: "official",
          },
          slotStatus: "available",
        });
      }
      return new Response("[]", {
        headers: { "content-type": "application/json" },
      });
    }
    return fetcher(url, init);
  };
  try {
    const response = await checkAvailability(
      new Request("https://referral.example.invalid/api/jobs/availability", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ canonicalJobId }),
      }),
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.status, "open");
    assert.equal(body.listing.canonicalJobId, canonicalJobId);
    assert.equal(body.listing.title, "Product Analyst");
    assert.equal(Object.hasOwn(body, "jobId"), false);
    assert.equal(body.referralState, "available");
    assert.equal(
      backendCalls.some((call) =>
        call.url.endsWith("/rpc/ea_referral_upsert_verified_open_job"),
      ),
      true,
    );
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(priorEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("the public route reports reserved and confirmed slots after live verification", async () => {
  const originalFetch = globalThis.fetch;
  const priorEnv = Object.fromEntries(
    [
      "EA_REFERRAL_MODE",
      "SUPABASE_URL",
      "SUPABASE_PUBLISHABLE_KEY",
      "SUPABASE_SECRET_KEY",
      "ADMIN_USER_ID",
      "APP_ORIGIN",
    ].map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, {
    EA_REFERRAL_MODE: "connected",
    SUPABASE_URL: "https://supabase.example.invalid",
    SUPABASE_PUBLISHABLE_KEY: "test-publishable",
    SUPABASE_SECRET_KEY: "test-secret",
    ADMIN_USER_ID: "621ab84c-f821-4fac-b40b-2e7df172e1cf",
    APP_ORIGIN: "https://referral.example.invalid",
  });
  try {
    for (const slotStatus of ["reserved", "confirmed"]) {
      const { fetcher } = officialFetcher();
      globalThis.fetch = async (url, init) => {
        const parsed = new URL(String(url));
        if (parsed.hostname === "supabase.example.invalid") {
          if (
            parsed.pathname.endsWith(
              "/rpc/ea_referral_upsert_verified_open_job",
            )
          )
            return Response.json({
              job: {
                id: "00000000-0000-4000-8000-000000000010",
                canonical_job_id: canonicalJobId,
                title: "Product Analyst",
                official_url: `https://jobs.ea.com/en_US/careers/JobDetail/Product-Analyst/${canonicalJobId.slice(3)}`,
              },
              slotStatus,
            });
          throw new Error(`Unexpected database call ${parsed.pathname}`);
        }
        return fetcher(url, init);
      };
      const response = await checkAvailability(
        new Request("https://referral.example.invalid/api/jobs/availability", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ canonicalJobId }),
        }),
      );
      assert.equal(response.status, 200);
      assert.equal((await response.json()).referralState, slotStatus);
    }
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(priorEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("the public route rejects malformed IDs before an external request", async () => {
  const originalFetch = globalThis.fetch;
  let requested = false;
  globalThis.fetch = async () => {
    requested = true;
    throw new Error("Invalid input must not fetch");
  };
  try {
    const response = await checkAvailability(
      new Request("https://referral.example.invalid/api/jobs/availability", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ canonicalJobId: "https://example.invalid/123" }),
      }),
    );
    assert.equal(response.status, 400);
    assert.equal(requested, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
