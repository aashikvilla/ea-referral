import { bodyRecord } from "@/app/api/_lib";
import { getReferralRepository } from "@/server/supabase-repository";
import {
  ApiError,
  assertSameOrigin,
  fail,
  json,
  parseJson,
} from "@/server/http";
import type { FunnelEvent } from "@/server/repository";

const PUBLIC_EVENTS = [
  "candidate_role_view",
  "intake_started",
  "quick_checks_passed",
  "portal_visit",
  "referral_journey_started",
  "job_lookup",
  "role_verified_open",
  "role_closed",
  "role_availability_unknown",
  "invalid_job",
  "prior_application_exit",
  "prior_referral_exit",
  "location_outcome",
  "eligibility_completed",
  "resume_uploaded",
  "resume_validation_failed",
  "resume_reuploaded",
  "resume_ready",
  "showcase_expanded",
] as const;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = bodyRecord(await parseJson(request, 4_000));
    if (
      Object.keys(body).some(
        (key) => !["event", "sessionKey", "canonicalJobId"].includes(key),
      ) ||
      typeof body.event !== "string" ||
      !PUBLIC_EVENTS.includes(body.event as (typeof PUBLIC_EVENTS)[number])
    )
      throw new ApiError(
        400,
        "invalid_request",
        "The intake event is invalid.",
      );
    const event = body.event as FunnelEvent;
    const repository = getReferralRepository();
    const sessionKey = body.sessionKey;
    if (
      typeof sessionKey !== "string" ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(sessionKey)
    )
      throw new ApiError(
        400,
        "invalid_request",
        "The analytics session is invalid.",
      );

    const rateSecret = process.env.SUPABASE_SECRET_KEY?.trim();
    if (!rateSecret)
      throw new ApiError(503, "unavailable", "Analytics is unavailable.");
    const ip = request.headers.get("x-real-ip")?.trim() ?? "unknown";
    const rateLimitKey = createHmac("sha256", rateSecret)
      .update(`analytics:${ip}`)
      .digest("hex");
    await repository.claimAnalyticsAttempt(rateLimitKey);
    let jobId: string | null = null;
    if (body.canonicalJobId !== undefined && body.canonicalJobId !== null) {
      if (
        typeof body.canonicalJobId !== "string" ||
        !/^EA:\d{4,12}$/.test(body.canonicalJobId)
      )
        throw new ApiError(
          400,
          "invalid_request",
          "The role reference is invalid.",
        );
      const job = await repository.getJobByCanonicalJobId(body.canonicalJobId);
      jobId = job?.id ?? null;
    }
    if (
      ![
        "portal_visit",
        "referral_journey_started",
        "invalid_job",
        "job_lookup",
      ].includes(event) &&
      jobId === null
    )
      throw new ApiError(
        400,
        "invalid_request",
        "A verified role is required for this event.",
      );
    await repository.recordAnonymousFunnelEvent(event, jobId, sessionKey);
    return json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
import { createHmac } from "node:crypto";
