import { bodyRecord } from "@/app/api/_lib";
import { checkEligibility } from "@/lib/domain/eligibility";
import type { EligibilityAnswers, Job } from "@/lib/domain/types";
import { requireUser } from "@/server/auth";
import { getReferralRepository } from "@/server/supabase-repository";
import {
  ApiError,
  assertSameOrigin,
  fail,
  json,
  parseJson,
} from "@/server/http";
import type { FunnelEvent } from "@/server/repository";

const EVENTS = [
  "candidate_role_view",
  "intake_started",
  "quick_checks_passed",
] as const;

function parseAnswers(value: unknown): EligibilityAnswers {
  const row = bodyRecord(value);
  const fields = [
    "previouslyApplied",
    "previouslyReferred",
    "knowsOwner",
    "inListedLocation",
  ];
  if (
    Object.keys(row).length !== fields.length ||
    Object.keys(row).some((key) => !fields.includes(key)) ||
    typeof row.knowsOwner !== "boolean" ||
    fields
      .filter((field) => field !== "knowsOwner")
      .some((field) => row[field] !== null && typeof row[field] !== "boolean")
  )
    throw new ApiError(
      400,
      "invalid_request",
      "Answer each eligibility question first.",
    );
  return {
    previouslyApplied: row.previouslyApplied as boolean | null,
    previouslyReferred: row.previouslyReferred as boolean | null,
    knowsOwner: row.knowsOwner,
    inListedLocation: row.inListedLocation as boolean | null,
  };
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser(request);
    const body = bodyRecord(await parseJson(request, 4_000));
    if (
      Object.keys(body).some(
        (key) => !["event", "eligibility"].includes(key),
      ) ||
      typeof body.event !== "string" ||
      !EVENTS.includes(body.event as (typeof EVENTS)[number])
    )
      throw new ApiError(
        400,
        "invalid_request",
        "The intake event is invalid.",
      );
    const event = body.event as FunnelEvent;
    const repository = getReferralRepository();
    if (event === "quick_checks_passed") {
      const answers = parseAnswers(body.eligibility);
      if (checkEligibility({ status: "open" } as Job, answers) !== "eligible")
        throw new ApiError(
          400,
          "invalid_request",
          "Quick checks are not complete.",
        );
    } else if (body.eligibility !== undefined) {
      throw new ApiError(
        400,
        "invalid_request",
        "The intake event contains unsupported data.",
      );
    }

    await repository.recordFunnelEvent(event, null, user.id);
    return json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
