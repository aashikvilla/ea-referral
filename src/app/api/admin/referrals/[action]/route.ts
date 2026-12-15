import { bodyRecord, identifier } from "@/app/api/_lib";
import { requireAdmin } from "@/server/auth";
import {
  ApiError,
  assertSameOrigin,
  fail,
  json,
  parseJson,
} from "@/server/http";
import { getReferralRepository } from "@/server/supabase-repository";
import {
  normalizeCanonicalJobId,
  validateEaJobUrl,
} from "@/lib/domain/validation";

type ReferralAction = "reserve" | "release" | "confirm";

export async function POST(
  request: Request,
  context: RouteContext<"/api/admin/referrals/[action]">,
) {
  try {
    assertSameOrigin(request);
    const actor = await requireAdmin(request);
    const { action: rawAction } = await context.params;
    if (rawAction === "outside") {
      const body = bodyRecord(await parseJson(request, 4_000));
      if (
        Object.keys(body).some(
          (key) => key !== "canonicalJobId" && key !== "note",
        )
      )
        throw new ApiError(
          400,
          "invalid_request",
          "Outside referral details are invalid.",
        );
      const submitted = body.canonicalJobId;
      if (typeof submitted !== "string" || submitted.length > 2048)
        throw new ApiError(
          400,
          "invalid_request",
          "Enter an EA job ID or official EA job link.",
        );
      const canonicalJobId = normalizeCanonicalJobId(submitted);
      if (
        !canonicalJobId ||
        !/^EA:\d{1,32}$/.test(canonicalJobId) ||
        (submitted.includes("/") && !validateEaJobUrl(submitted))
      )
        throw new ApiError(
          400,
          "invalid_request",
          "Enter an EA job ID or official EA job link.",
        );
      const note = optionalOutsideNote(body.note);
      const slot = await getReferralRepository().recordOutsideReferral(
        canonicalJobId,
        note,
        actor.id,
      );
      return json({ ok: true, message: "Outside referral recorded.", slot });
    }
    if (
      rawAction !== "reserve" &&
      rawAction !== "release" &&
      rawAction !== "confirm"
    ) {
      throw new ApiError(404, "not_found", "Referral action not found.");
    }
    const action: ReferralAction = rawAction;
    const body = bodyRecord(await parseJson(request, 4_000));
    const jobId = identifier(body.jobId, "job ID");
    let slot;
    if (action === "release") {
      if (Object.keys(body).some((key) => key !== "jobId"))
        throw new ApiError(
          400,
          "invalid_request",
          "Release accepts only a job ID.",
        );
      slot = await getReferralRepository().releaseReferral(jobId, actor.id);
    } else {
      if (
        Object.keys(body).some(
          (key) => key !== "jobId" && key !== "applicationId",
        )
      )
        throw new ApiError(
          400,
          "invalid_request",
          "The referral action contains unsupported fields.",
        );
      const applicationId = identifier(body.applicationId, "application ID");
      slot =
        action === "reserve"
          ? await getReferralRepository().reserveReferral(
              jobId,
              applicationId,
              actor.id,
            )
          : await getReferralRepository().confirmReferral(
              jobId,
              applicationId,
              actor.id,
            );
    }
    return json({
      ok: true,
      message:
        action === "confirm"
          ? "Referral marked as manually confirmed."
          : `Referral slot ${action}d.`,
      slot,
    });
  } catch (error) {
    return fail(error);
  }
}

function optionalOutsideNote(value: unknown): string | null {
  if (value === undefined) return null;
  if (typeof value !== "string" || value.length > 2_000)
    throw new ApiError(400, "invalid_request", "The private note is too long.");
  return value.trim() || null;
}
