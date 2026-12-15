import { bodyRecord } from "@/app/api/_lib";
import { requireAdmin } from "@/server/auth";
import {
  ApiError,
  assertSameOrigin,
  fail,
  json,
  parseJson,
} from "@/server/http";
import { getReferralRepository } from "@/server/supabase-repository";

const reasons = new Set([
  "already_referred",
  "role_closed",
  "experience_not_demonstrated",
  "required_evidence_missing",
  "resume_correction_unresolved",
  "eligibility_issue",
  "not_selected",
  "custom",
]);

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireAdmin(request);
    const body = bodyRecord(await parseJson(request, 8_000));
    if (
      Object.keys(body).some(
        (key) => !["ids", "reason", "customMessage"].includes(key),
      )
    ) {
      throw new ApiError(
        400,
        "invalid_request",
        "The decision contains unsupported fields.",
      );
    }
    if (
      !Array.isArray(body.ids) ||
      body.ids.length < 1 ||
      body.ids.length > 100 ||
      body.ids.some(
        (id) => typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id),
      )
    ) {
      throw new ApiError(
        400,
        "invalid_request",
        "Select between 1 and 100 valid requests.",
      );
    }
    if (new Set(body.ids).size !== body.ids.length)
      throw new ApiError(
        400,
        "invalid_request",
        "Duplicate requests are not allowed.",
      );
    if (typeof body.reason !== "string" || !reasons.has(body.reason))
      throw new ApiError(400, "invalid_request", "Choose a supported reason.");
    const customMessage = body.customMessage;
    if (
      customMessage !== undefined &&
      (typeof customMessage !== "string" || customMessage.length > 1000)
    )
      throw new ApiError(
        400,
        "invalid_request",
        "The custom message is too long.",
      );
    const result = await getReferralRepository().bulkDeclineApplications({
      ids: body.ids as string[],
      reason: body.reason,
      ...(typeof customMessage === "string" ? { customMessage } : {}),
      actorId: actor.id,
    });
    return json({ ok: true, ...result });
  } catch (error) {
    return fail(error);
  }
}
