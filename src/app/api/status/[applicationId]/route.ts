import { identifier } from "@/app/api/_lib";
import { getReferralRepository } from "@/server/supabase-repository";
import { verifiedProfileEmail } from "@/server/profile-verification";
import {
  ApiError,
  assertSameOrigin,
  fail,
  json,
  parseJson,
} from "@/server/http";

export async function POST(
  request: Request,
  context: RouteContext<"/api/status/[applicationId]">,
) {
  try {
    assertSameOrigin(request);
    const email = verifiedProfileEmail(request);
    if (!email)
      throw new ApiError(
        401,
        "unauthorized",
        "Verify your email to update this request.",
      );
    const { applicationId: rawId } = await context.params;
    const applicationId = identifier(rawId, "request ID");
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        applicationId,
      )
    )
      throw new ApiError(404, "not_found", "Request not found.");
    const body = await parseJson(request, 4_000);
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new ApiError(
        400,
        "invalid_request",
        "Request details are invalid.",
      );
    const record = body as Record<string, unknown>;
    if (record.action === "withdraw") {
      if (Object.keys(record).length !== 1)
        throw new ApiError(
          400,
          "invalid_request",
          "Request details are invalid.",
        );
      const status = await getReferralRepository().respondToCandidateStatus(
        email,
        applicationId,
        "withdraw",
      );
      return json({ ok: true, status });
    }
    if (record.action === "clarification_response") {
      if (
        Object.keys(record).some(
          (key) => key !== "action" && key !== "message",
        ) ||
        typeof record.message !== "string" ||
        record.message.trim().length < 1 ||
        record.message.trim().length > 2_000
      )
        throw new ApiError(
          400,
          "invalid_request",
          "Add a short reply before sending.",
        );
      const status = await getReferralRepository().respondToCandidateStatus(
        email,
        applicationId,
        "clarification_response",
        record.message.trim(),
      );
      return json({ ok: true, status });
    }
    throw new ApiError(
      400,
      "invalid_request",
      "Choose a supported request update.",
    );
  } catch (error) {
    return fail(error);
  }
}
