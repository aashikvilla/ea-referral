import { bodyRecord } from "@/app/api/_lib";
import { getReferralRepository } from "@/server/supabase-repository";
import {
  createProfileCode,
  profileCodeHash,
  profileEmailKey,
  publicSubmissionRateLimitKey,
  sendProfileCode,
} from "@/server/profile-verification";
import {
  ApiError,
  assertSameOrigin,
  fail,
  json,
  parseJson,
} from "@/server/http";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GENERIC_MESSAGE =
  "If a saved profile is available, we’ll send a code to prefill it. If no code arrives, continue with your details.";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = bodyRecord(await parseJson(request, 2_000));
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || email.length > 254 || !EMAIL.test(email))
      throw new ApiError(
        400,
        "invalid_request",
        "Enter a valid email address.",
      );

    const repository = getReferralRepository();
    await repository.claimPublicSubmissionAttempt(
      publicSubmissionRateLimitKey(request),
    );
    const profile = await repository.getCandidateProfileByEmail(email);
    const code = profile ? createProfileCode() : null;
    const allowed = await repository.requestProfileCode(
      profileEmailKey(email),
      code ? profileCodeHash(email, code) : null,
    );
    if (allowed && profile && code) {
      try {
        await sendProfileCode(email, code);
      } catch {
        // Keep the response identical so profile existence cannot be inferred.
      }
    }
    return json({ ok: true, message: GENERIC_MESSAGE });
  } catch (error) {
    return fail(error);
  }
}
