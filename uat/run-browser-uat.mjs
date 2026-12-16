import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const baseURL = process.env.UAT_BASE_URL ?? "http://127.0.0.1:3010";
const parsedBaseURL = new URL(baseURL);
assert.ok(
  ["127.0.0.1", "localhost", "[::1]"].includes(parsedBaseURL.hostname),
  "browser UAT must target a local isolated server",
);
const evidenceDir = path.resolve(
  process.env.UAT_EVIDENCE_DIR ?? "uat/evidence",
);
await mkdir(evidenceDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const failures = [];
const pageErrors = [];
const consoleErrors = [];
const hydrationWarnings = [];
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (message.text().startsWith("A tree hydrated but some attributes"))
      hydrationWarnings.push(message.text());
    else consoleErrors.push(message.text());
  });
  await page.route("**/api/analytics/intake", (route) =>
    route.fulfill({ status: 204, body: "" }),
  );
  await page.goto(baseURL, { waitUntil: "domcontentloaded" });
  await assertText(page, "Hey, I'm Aashik!");
  await assertText(
    page,
    "Just to be clear, this is my personal website, not an official EA platform.",
  );
  await assertText(
    page,
    "not operated by or affiliated with EA's official recruitment platform.",
  );
  await page.screenshot({
    path: path.join(evidenceDir, "candidate-home-desktop.png"),
    fullPage: true,
  });

  const widths = [320, 375, 390, 430];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(150);
    const overflow = await page.evaluate(() => ({
      body: document.body.scrollWidth,
      document: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    }));
    assert.ok(
      overflow.body <= width && overflow.document <= width,
      `horizontal overflow at ${width}px: ${JSON.stringify(overflow)}`,
    );
    if (width === 375)
      await page.screenshot({
        path: path.join(evidenceDir, "candidate-home-mobile-375.png"),
        fullPage: true,
      });
  }

  await page.goto(`${baseURL}/status`, { waitUntil: "domcontentloaded" });
  await assertText(page, "Let's find your request.");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: path.join(evidenceDir, "candidate-status-mobile-390.png"),
    fullPage: true,
  });

  // Route-level adapters are isolated UI fixtures. No provider or persistent store is contacted.
  const candidateContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    recordVideo: { dir: evidenceDir, size: { width: 1440, height: 1000 } },
  });
  const candidatePage = await candidateContext.newPage();
  candidatePage.on("pageerror", (error) => pageErrors.push(error.message));
  const availabilityCalls = [];
  let resumeChecks = 0;
  let capturedSubmission;
  let applicationRouteCalls = 0;
  let applicationAdapterResponse;
  await candidatePage.route("**/api/analytics/intake", (route) =>
    route.fulfill({ status: 204, body: "" }),
  );
  await candidatePage.route("**/api/jobs/availability", async (route) => {
    const body = route.request().postDataJSON();
    availabilityCalls.push(body.canonicalJobId);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        canonicalJobId: body.canonicalJobId,
        status: "open",
        checkedAt: "2026-12-15T00:00:00.000Z",
        source: "official",
        reason: "active_listing",
        referralState: "available",
        listing: {
          canonicalJobId: body.canonicalJobId,
          title: "Senior Gameplay Engineer",
          team: "EA SPORTS FC",
          location: "Vancouver, BC",
          locations: ["Vancouver, BC", "Orlando, FL"],
          employmentType: "Full time",
          officialUrl: "https://jobs.ea.com/en_US/careers/JobDetail/508741",
          description:
            "Synthetic UAT listing for gameplay systems and C++ experience.",
        },
      }),
    });
  });
  await candidatePage.route("**/api/resumes/preview", async (route) => {
    resumeChecks += 1;
    const ready = resumeChecks > 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        parserStatus: "ready",
        extracted: {
          firstName: "Alex",
          lastName: "Rivera",
          email: "alex.rivera@example.invalid",
          phone: ready ? "+1 555 010 0101" : "",
        },
        readiness: { ready, missingFields: ready ? [] : ["phone number"] },
      }),
    });
  });
  await candidatePage.route("**/api/applications", async (route) => {
    applicationRouteCalls += 1;
    capturedSubmission =
      route.request().postDataBuffer()?.toString("latin1") ?? "";
    applicationAdapterResponse = { status: 201, body: { ok: true } };
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });
  await candidatePage.goto(baseURL, { waitUntil: "domcontentloaded" });
  await candidatePage.waitForTimeout(500);
  await candidatePage
    .getByRole("button", { name: /Looking for a referral/ })
    .click();
  await candidatePage.getByPlaceholder("For example, 216652").fill("EA:508741");
  await candidatePage.getByRole("button", { name: "Check role" }).click();
  await candidatePage
    .getByRole("heading", { name: "Senior Gameplay Engineer" })
    .waitFor();
  await candidatePage
    .getByRole("button", { name: "Continue with this role" })
    .click();
  await candidatePage
    .getByLabel("Email address")
    .fill("alex.rivera@example.invalid");
  const eligibility = candidatePage.locator("fieldset");
  await eligibility
    .nth(0)
    .getByRole("button", { name: "No", exact: true })
    .click();
  await eligibility
    .nth(1)
    .getByRole("button", { name: "No", exact: true })
    .click();
  await eligibility
    .nth(2)
    .getByRole("button", { name: "Yes", exact: true })
    .click();
  await eligibility
    .nth(3)
    .getByRole("button", { name: "No", exact: true })
    .click();
  await candidatePage.getByRole("button", { name: /Continue/ }).click();
  await candidatePage
    .getByRole("heading", { name: "Mind sharing your resume?" })
    .waitFor();
  const resumeInput = candidatePage.locator('input[type="file"]').first();
  await resumeInput.setInputFiles({
    name: "Alex_Rivera_resume.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4 synthetic UAT fixture"),
  });
  await candidatePage
    .getByText(/document needs readable phone number/i)
    .waitFor();
  await candidatePage.screenshot({
    path: path.join(evidenceDir, "candidate-resume-missing-phone.png"),
    fullPage: true,
  });
  await resumeInput.setInputFiles({
    name: "Alex_Rivera_resume_corrected.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4 synthetic corrected UAT fixture"),
  });
  await candidatePage
    .getByText(/Required contact fields were found/i)
    .waitFor();
  await assertText(candidatePage, "Alex Rivera");
  await candidatePage.getByLabel("Country").fill("Canada");
  await candidatePage.screenshot({
    path: path.join(evidenceDir, "candidate-resume-ready.png"),
    fullPage: true,
  });
  await candidatePage
    .getByRole("button", { name: "Continue to review" })
    .click();
  await candidatePage.getByRole("heading", { name: "Looks good?" }).waitFor();
  await candidatePage.getByRole("button", { name: /Send my request/ }).click();
  const confirmationHeading = candidatePage
    .getByRole("heading", { name: "Your request is in." })
    .first();
  try {
    await confirmationHeading.waitFor({ timeout: 5000 });
  } catch {
    await candidatePage.screenshot({
      path: path.join(evidenceDir, "candidate-submission-debug.png"),
      fullPage: true,
    });
    throw new Error(
      `Submission did not confirm. Adapter calls=${applicationRouteCalls} response=${JSON.stringify(applicationAdapterResponse)} state=${(await candidatePage.locator("body").innerText()).slice(0, 2400)}`,
    );
  }
  await assertText(
    candidatePage,
    "This is not an EA job application, and no referral has been submitted yet.",
  );
  const confirmationText = await candidatePage
    .locator("main")
    .first()
    .innerText();
  assert.doesNotMatch(
    confirmationText,
    /application id|application uuid|app-[a-z0-9-]+/i,
    "receipt must not expose an internal application identifier",
  );
  assert.equal(
    resumeChecks,
    2,
    "missing-phone resume is corrected and validated again",
  );
  assert.ok(
    availabilityCalls.length >= 2,
    "role availability is checked on lookup and intake",
  );
  assert.ok(capturedSubmission.includes("alex.rivera@example.invalid"));
  await candidatePage.screenshot({
    path: path.join(evidenceDir, "candidate-request-confirmation.png"),
    fullPage: true,
  });
  const candidateVideo = candidatePage.video();
  await candidateContext.close();
  if (candidateVideo)
    await candidateVideo.saveAs(
      path.join(evidenceDir, "candidate-journey-synthetic-20261216.webm"),
    );

  // Status retrieval is UI-only with a deterministic test code adapter. The code is never recorded or saved.
  const statusPage = await context.newPage();
  await statusPage.route("**/api/profiles/code", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    }),
  );
  await statusPage.route("**/api/profiles/verify", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        statuses: [
          {
            id: "synthetic-request",
            jobTitle: "Senior Gameplay Engineer",
            status: "submitted",
            submittedAt: "2026-12-15T00:00:00.000Z",
          },
        ],
      }),
    }),
  );
  await statusPage.goto(`${baseURL}/status`, { waitUntil: "domcontentloaded" });
  await statusPage.waitForTimeout(500);
  await statusPage
    .getByLabel("Email address")
    .fill("alex.rivera@example.invalid");
  await statusPage
    .getByRole("button", { name: "Send a one-time code" })
    .click();
  await statusPage.getByLabel("One-time code").fill("123456");
  await statusPage.getByRole("button", { name: "Verify email" }).click();
  await statusPage
    .getByText("Senior Gameplay Engineer", { exact: true })
    .waitFor();
  await assertText(statusPage, "Your request is in");

  // Owner UI fixture: the app still runs at the isolated local origin. The browser supplies a test session and synthetic dataset.
  const ownerContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    recordVideo: { dir: evidenceDir, size: { width: 1440, height: 1000 } },
  });
  const ownerPage = await ownerContext.newPage();
  ownerPage.on("pageerror", (error) => pageErrors.push(error.message));
  await ownerPage.route("**/api/session", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        configured: true,
        authenticated: true,
        user: {
          id: "00000000-0000-4000-8000-000000000001",
          email: "owner@example.invalid",
        },
        isAdmin: true,
      }),
    }),
  );
  const ownerData = ownerWorkspaceFixture();
  await ownerPage.route("**/api/admin/workspace", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(ownerData),
    }),
  );
  await ownerPage.route("**/api/admin/referrals/reserve", async (route) => {
    const input = route.request().postDataJSON();
    ownerData.slots = [
      {
        jobId: input.jobId,
        applicationId: input.applicationId,
        status: "reserved",
        updatedAt: "2026-12-15T00:00:00.000Z",
      },
    ];
    ownerData.applications.find(
      (app) => app.id === input.applicationId,
    ).status = "selected_pending_submission";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        message: "Referral slot reserved for synthetic UAT.",
      }),
    });
  });
  await ownerPage.route("**/api/admin/referrals/confirm", async (route) => {
    const input = route.request().postDataJSON();
    ownerData.slots = [
      {
        jobId: input.jobId,
        applicationId: input.applicationId,
        status: "confirmed",
        updatedAt: "2026-12-15T00:00:00.000Z",
      },
    ];
    ownerData.applications.find(
      (app) => app.id === input.applicationId,
    ).status = "referral_confirmed";
    ownerData.applications
      .filter(
        (app) => app.jobId === input.jobId && app.id !== input.applicationId,
      )
      .forEach((app) => {
        app.status = "slot_filled_other";
      });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        message: "Manual referral confirmation recorded in synthetic UAT.",
      }),
    });
  });
  const ownerDecisionCalls = [];
  await ownerPage.route(
    "**/api/admin/applications/**/decision",
    async (route) => {
      const input = route.request().postDataJSON();
      ownerDecisionCalls.push(input.status);
      ownerData.applications.find((app) => app.id === "app-am").status =
        input.status;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          message: "Synthetic owner decision recorded.",
        }),
      });
    },
  );
  await ownerPage.goto(`${baseURL}/admin`, { waitUntil: "domcontentloaded" });
  await ownerPage
    .getByRole("heading", { name: "A clearer view of every request." })
    .waitFor();
  await assertText(ownerPage, "Senior Gameplay Engineer");
  await ownerPage.screenshot({
    path: path.join(evidenceDir, "owner-dashboard-desktop.png"),
    fullPage: true,
  });
  await ownerPage.goto(`${baseURL}/admin/compare?job=job-508741`, {
    waitUntil: "domcontentloaded",
  });
  await ownerPage
    .getByRole("heading", { name: "Compare candidates" })
    .waitFor();
  await assertText(ownerPage, "Amelia Chen");
  await assertText(ownerPage, "Jordan Reyes");
  await ownerPage.locator('input[type="checkbox"]').nth(0).check();
  await ownerPage.locator('input[type="checkbox"]').nth(1).check();
  await assertText(ownerPage, "2 selected");
  await ownerPage.screenshot({
    path: path.join(evidenceDir, "owner-compare-desktop.png"),
    fullPage: true,
  });
  await ownerPage.goto(`${baseURL}/admin/candidates/app-am`, {
    waitUntil: "domcontentloaded",
  });
  await ownerPage.getByRole("heading", { name: /Amelia Chen/ }).waitFor();
  await ownerPage.waitForTimeout(500);
  await ownerPage.getByRole("button", { name: "Shortlist candidate" }).click();
  await ownerPage
    .getByRole("button", { name: "Already shortlisted" })
    .waitFor();
  assert.deepEqual(ownerDecisionCalls, ["shortlisted"]);
  await ownerPage.screenshot({
    path: path.join(evidenceDir, "owner-candidate-review-desktop.png"),
    fullPage: true,
  });
  await ownerPage.goto(`${baseURL}/admin/referrals/app-am`, {
    waitUntil: "domcontentloaded",
  });
  await ownerPage
    .getByRole("heading", { name: "Referral preparation" })
    .waitFor();
  await ownerPage
    .getByRole("button", { name: "Reserve referral slot" })
    .click();
  assert.equal(ownerData.slots[0]?.status, "reserved");
  await ownerPage.getByRole("button", { name: "Mark as referred" }).waitFor();
  await ownerPage.getByRole("button", { name: "Mark as referred" }).click();
  await ownerPage.getByRole("dialog").waitFor();
  await ownerPage
    .getByRole("button", { name: "Yes, portal succeeded" })
    .click();
  assert.equal(ownerData.slots[0]?.status, "confirmed");
  assert.equal(
    ownerData.applications.find((app) => app.id === "app-am")?.status,
    "referral_confirmed",
  );
  await ownerPage
    .getByRole("button", { name: "Mark as referred" })
    .waitFor({ state: "detached" });
  await ownerPage.screenshot({
    path: path.join(evidenceDir, "owner-referral-preparation-desktop.png"),
    fullPage: true,
  });
  await ownerPage.goto(`${baseURL}/admin/jobs/job-508741`, {
    waitUntil: "domcontentloaded",
  });
  await ownerPage
    .getByRole("heading", { name: "Senior Gameplay Engineer" })
    .waitFor();
  await assertText(ownerPage, "Amelia Chen");
  await ownerPage.screenshot({
    path: path.join(evidenceDir, "owner-job-review-desktop.png"),
    fullPage: true,
  });
  const mailSinkRequests = [];
  let mailSinkState = "preview";
  await ownerPage.route("**/api/admin/notifications", async (route) => {
    const input = route.request().postDataJSON();
    mailSinkRequests.push(input);
    if (input.action === "preview") {
      if (mailSinkState !== "accepted") mailSinkState = "previewed";
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          preview: {
            group: input.group,
            jobId: null,
            eligibleCount: 1,
            alreadySentCount: 0,
            inProgressCount: 0,
            cancelledCount: 0,
            providerConfigured: true,
            approvalToken: "a".repeat(64),
            recipients: [
              {
                applicationId: "app-jr",
                firstName: "Jordan",
                email: "jordan.reyes@example.invalid",
                jobTitle: "Senior Gameplay Engineer",
                subject: "Synthetic update",
                body: "Synthetic UAT mail sink message.",
                status: "shortlisted",
                deliveryStatus: "ready",
              },
            ],
          },
        }),
      });
      return;
    }
    assert.equal(input.action, "send");
    assert.equal(input.approved, true);
    assert.equal(input.approvalToken, "a".repeat(64));
    assert.equal(mailSinkState, "previewed");
    mailSinkState = "accepted";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        sent: 1,
        failed: 0,
        skipped: 0,
        message: "Synthetic mail sink accepted one message.",
      }),
    });
  });
  await ownerPage.goto(`${baseURL}/admin/notifications`, {
    waitUntil: "domcontentloaded",
  });
  await ownerPage
    .getByRole("heading", { name: "Notification review" })
    .waitFor();
  await ownerPage
    .getByText("jordan.reyes@example.invalid", { exact: true })
    .waitFor();
  await ownerPage
    .getByRole("button", { name: "Review and approve send" })
    .click();
  await ownerPage.getByRole("dialog").waitFor();
  await ownerPage.getByRole("button", { name: "Approve and send" }).click();
  await assertText(ownerPage, "Email provider accepted 1 message(s)");
  assert.equal(mailSinkState, "accepted");
  assert.equal(
    mailSinkRequests.filter((request) => request.action === "send").length,
    1,
  );
  assert.match(
    mailSinkRequests.find((request) => request.action === "send").approvalToken,
    /^[a-f0-9]{64}$/,
  );
  const ownerVideo = ownerPage.video();
  await ownerContext.close();
  if (ownerVideo)
    await ownerVideo.saveAs(
      path.join(evidenceDir, "owner-journey-synthetic-20261216.webm"),
    );

  assert.deepEqual(pageErrors, [], "page runtime errors");
  assert.deepEqual(consoleErrors, [], "browser console errors");
  console.log(
    JSON.stringify(
      {
        result: "pass",
        candidate: {
          resumeChecks,
          availabilityChecks: availabilityCalls.length,
          receiptHasInternalId: false,
        },
        responsiveWidths: widths,
        evidenceDir,
        ownerSession:
          "synthetic browser-intercept fixture, not provider-authenticated",
        ownerActions: {
          decisions: ownerDecisionCalls,
          slotTransitions: ["available", "reserved", "confirmed"],
          mailSink:
            "one explicitly approved synthetic .invalid message accepted by route fixture",
        },
        consoleErrors,
        hydrationWarnings,
        pageErrors,
      },
      null,
      2,
    ),
  );
} catch (error) {
  failures.push(
    error instanceof Error ? (error.stack ?? error.message) : String(error),
  );
  console.error(
    JSON.stringify(
      {
        result: "fail",
        failures,
        pageErrors,
        consoleErrors,
        hydrationWarnings,
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
} finally {
  await browser.close();
}

async function assertText(page, expected) {
  await page
    .getByText(expected, { exact: false })
    .first()
    .waitFor({ state: "visible" });
}

function ownerWorkspaceFixture() {
  const fixtureNow = new Date().toISOString();
  const job = {
    id: "job-508741",
    canonicalJobId: "EA:508741",
    title: "Senior Gameplay Engineer",
    team: "EA SPORTS FC",
    location: "Vancouver, BC",
    locations: ["Vancouver, BC", "Orlando, FL"],
    employmentType: "Full time",
    officialUrl: "https://jobs.ea.com/en_US/careers/JobDetail/508741",
    description:
      "Synthetic UAT listing for gameplay systems and C++ experience.",
    status: "open",
    availability: "open",
    availabilityCheckedAt: fixtureNow,
    availabilitySource: "official",
    availabilityReason: "active_listing",
    createdAt: "2026-12-14T00:00:00.000Z",
    updatedAt: "2026-12-15T00:00:00.000Z",
  };
  const candidate = (
    id,
    firstName,
    lastName,
    email,
    phone,
    title,
    company,
  ) => ({
    id,
    firstName,
    lastName,
    email,
    phone,
    country: "Canada",
    currentTitle: title,
    currentCompany: company,
    relationship: "professional_network",
  });
  const candidates = [
    candidate(
      "candidate-am",
      "Amelia",
      "Chen",
      "amelia.chen@example.invalid",
      "+1 555 010 0142",
      "Gameplay Engineer",
      "Northstar Interactive",
    ),
    candidate(
      "candidate-jr",
      "Jordan",
      "Reyes",
      "jordan.reyes@example.invalid",
      "+1 555 010 0188",
      "Senior Software Engineer",
      "Copper Owl Studio",
    ),
  ];
  const mkApp = (
    id,
    candidateId,
    matchScore,
    status,
    matchSummary,
    evidence,
  ) => ({
    id,
    jobId: job.id,
    candidateId,
    status,
    submittedAt: "2026-12-14T12:00:00.000Z",
    eligibility: {
      previouslyApplied: false,
      previouslyReferred: false,
      knowsOwner: false,
      inListedLocation: true,
    },
    resumeId: "resume-" + id,
    resumeReady: true,
    resumeFields: { firstName: true, lastName: true, email: true, phone: true },
    resume: {
      fileName: "synthetic-resume.pdf",
      fileSize: 120000,
      fileType: "application/pdf",
      version: 1,
      uploadedAt: "2026-12-14T12:00:00.000Z",
    },
    correctionFields: [],
    matchScore,
    match: {
      mandatory: matchScore,
      relevantWork: matchScore - 2,
      preferred: matchScore - 3,
      achievements: matchScore - 1,
    },
    matchSummary,
    evidence,
    requirements: [
      {
        label: "Professional C++",
        category: "mandatory",
        weight: 45,
        evidence: evidence[0],
        citation: "Resume · Experience",
        met: true,
      },
      {
        label: "Gameplay systems",
        category: "relevantWork",
        weight: 30,
        evidence: evidence[1],
        citation: "Resume · Work",
        met: true,
      },
    ],
    showcase: { note: "", links: [], files: [] },
    projectLinks: [],
  });
  const applications = [
    mkApp(
      "app-am",
      "candidate-am",
      91,
      "ready_for_review",
      "Strong C++ gameplay experience with shipped sports features.",
      ["Built C++ gameplay systems", "Shipped cross-platform sports features"],
    ),
    mkApp(
      "app-jr",
      "candidate-jr",
      84,
      "shortlisted",
      "Relevant engine work and strong cross-discipline delivery.",
      ["Developed engine features", "Worked with design and QA"],
    ),
  ];
  return {
    jobs: [job],
    candidates,
    applications,
    activity: [],
    slots: [],
    funnelMetrics: {
      verifiedRoleVisits: 3,
      intakeStarts: 3,
      quickChecksPassed: 3,
      requestsSubmitted: 2,
      referralsConfirmed: 0,
    },
    funnelByJob: {
      [job.id]: {
        verifiedRoleVisits: 3,
        intakeStarts: 3,
        quickChecksPassed: 3,
        requestsSubmitted: 2,
        referralsConfirmed: 0,
      },
    },
  };
}
