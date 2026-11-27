import { bodyRecord, requiredString } from "@/app/api/_lib";
import { checkEligibility } from "@/lib/domain/eligibility";
import type { EligibilityAnswers, Job } from "@/lib/domain/types";
import { normalizeCanonicalJobId } from "@/lib/domain/validation";
import { checkEaListingAvailability } from "@/server/ea-listing-availability";
import { getReferralRepository } from "@/server/supabase-repository";
import { ApiError, fail, json, parseJson } from "@/server/http";

function eligibilityAnswers(value: unknown): EligibilityAnswers {
  const record = bodyRecord(value);
  const keys = [
    "previouslyApplied",
    "previouslyReferred",
    "knowsOwner",
    "inListedLocation",
  ];
  if (
    Object.keys(record).length !== keys.length ||
    Object.keys(record).some((key) => !keys.includes(key)) ||
    typeof record.knowsOwner !== "boolean" ||
    keys
      .filter((key) => key !== "knowsOwner")
      .some((key) => record[key] !== null && typeof record[key] !== "boolean")
  )
    throw new ApiError(
      400,
      "invalid_request",
      "Answer each eligibility question first.",
    );
  return {
    previouslyApplied: record.previouslyApplied as boolean | null,
    previouslyReferred: record.previouslyReferred as boolean | null,
    knowsOwner: record.knowsOwner,
    inListedLocation: record.inListedLocation as boolean | null,
  };
}

export async function POST(request: Request) {
  try {
    const body = bodyRecord(await parseJson(request, 4_000));
    if (
      Object.keys(body).length !== 2 ||
      !Object.hasOwn(body, "canonicalJobId") ||
      !Object.hasOwn(body, "eligibility")
    )
      throw new ApiError(
        400,
        "invalid_request",
        "Send an EA job ID and eligibility answers.",
      );
    const submitted = requiredString(body, "canonicalJobId", 128);
    const canonicalJobId = normalizeCanonicalJobId(submitted);
    if (!canonicalJobId || !/^EA:\d{1,32}$/.test(canonicalJobId))
      throw new ApiError(
        400,
        "invalid_request",
        "Enter a numeric EA job ID or official EA Careers listing link.",
      );
    const answers = eligibilityAnswers(body.eligibility);
    const availability = await checkEaListingAvailability(canonicalJobId);
    if (availability.status !== "open" || !availability.listing)
      return json({
        ok: true,
        available: false,
        reason: availability.status,
        listing: availability.listing,
      });

    const repository = getReferralRepository();
    const job = await repository.getJobByCanonicalJobId(canonicalJobId);
    if (job) {
      const slot = await repository.getReferralSlot(job.id);
      if (slot?.status === "confirmed")
        return json({ ok: true, available: false, reason: "already_referred" });
      if (slot?.status === "reserved")
        return json({
          ok: true,
          available: false,
          reason: "temporarily_paused",
        });
    }
    const outcome = checkEligibility({ status: "open" } as Job, answers);
    return json({
      ok: true,
      available: outcome === "eligible",
      reason: outcome,
      listing: availability.listing,
    });
  } catch (error) {
    return fail(error);
  }
}
