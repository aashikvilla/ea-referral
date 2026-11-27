import "server-only";
import { ApiError } from "@/server/http";
import type { ReferralRepository } from "@/server/repository";
import { normalizeCanonicalJobId } from "@/lib/domain/validation";
import { checkEaListingAvailability } from "@/server/ea-listing-availability";

export async function verifyUploadIntake(
  form: FormData,
  repository: ReferralRepository,
): Promise<string> {
  const submittedJobId = form.get("canonicalJobId");
  const canonicalJobId =
    typeof submittedJobId === "string"
      ? normalizeCanonicalJobId(submittedJobId)
      : null;
  if (!canonicalJobId || !/^EA:\d{1,32}$/.test(canonicalJobId))
    throw new ApiError(
      400,
      "invalid_request",
      "Choose an open EA role before uploading files.",
    );
  const rawEligibility = form.get("eligibility");
  if (typeof rawEligibility !== "string" || rawEligibility.length > 1_000)
    throw new ApiError(
      400,
      "invalid_request",
      "Complete the eligibility questions before uploading files.",
    );
  let eligibility: unknown;
  try {
    eligibility = JSON.parse(rawEligibility) as unknown;
  } catch {
    throw new ApiError(
      400,
      "invalid_request",
      "Eligibility answers are invalid.",
    );
  }
  if (
    !eligibility ||
    typeof eligibility !== "object" ||
    Array.isArray(eligibility)
  )
    throw new ApiError(
      400,
      "invalid_request",
      "Eligibility answers are invalid.",
    );
  const answers = eligibility as Record<string, unknown>;
  const keys = [
    "previouslyApplied",
    "previouslyReferred",
    "knowsOwner",
    "inListedLocation",
  ];
  if (
    Object.keys(answers).length !== keys.length ||
    Object.keys(answers).some((key) => !keys.includes(key)) ||
    keys.some((key) =>
      key === "knowsOwner"
        ? typeof answers[key] !== "boolean"
        : answers[key] !== null && typeof answers[key] !== "boolean",
    )
  )
    throw new ApiError(
      400,
      "invalid_request",
      "Answer each eligibility question before uploading files.",
    );
  if (
    answers.previouslyApplied ||
    answers.previouslyReferred ||
    answers.knowsOwner
  )
    throw new ApiError(
      403,
      "forbidden",
      "This request cannot continue through public intake.",
    );

  const live = await checkEaListingAvailability(canonicalJobId);
  if (live.status !== "open" || !live.listing)
    throw new ApiError(
      409,
      "conflict",
      live.status === "closed"
        ? "This EA role is no longer listed. Check EA Careers and try another current role."
        : "The current EA listing could not be confirmed. Retry or visit EA Careers.",
    );
  const job = await repository.getJobByCanonicalJobId(canonicalJobId);
  const slot = job ? await repository.getReferralSlot(job.id) : null;
  if (slot)
    throw new ApiError(
      409,
      "conflict",
      "A referral slot is already reserved for this role.",
    );
  return canonicalJobId;
}
