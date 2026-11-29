import { bodyRecord } from "@/app/api/_lib";
import { getReferralRepository } from "@/server/supabase-repository";
import {
  createProfileVerificationToken,
  PROFILE_VERIFICATION_COOKIE,
  profileCodeHash,
  profileEmailKey,
} from "@/server/profile-verification";
import {
  ApiError,
  assertSameOrigin,
  fail,
  json,
  parseJson,
} from "@/server/http";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = bodyRecord(await parseJson(request, 2_000));
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (
      !email ||
      email.length > 254 ||
      !EMAIL.test(email) ||
      !/^\d{6}$/.test(code)
    )
      throw new ApiError(
        400,
        "invalid_request",
        "Enter your email and six-digit code.",
      );

    const repository = getReferralRepository();
    const valid = await repository.consumeProfileCode(
      profileEmailKey(email),
      profileCodeHash(email, code),
    );
    if (!valid)
      throw new ApiError(
        401,
        "unauthorized",
        "That code is invalid or expired. You can continue without prefilled details.",
      );
    const profile = await repository.getCandidateProfileByEmail(email);
    if (!profile)
      throw new ApiError(
        404,
        "not_found",
        "The saved profile is no longer available. You can continue with your details.",
      );
    const response = json({
      ok: true,
      profile: {
        firstName: profile.firstName,
        lastName: profile.lastName,
        email: profile.email,
        phone: profile.phone,
        country: profile.country,
        currentTitle: profile.currentTitle,
        currentCompany: profile.currentCompany,
        relationship: profile.relationship,
      },
      statuses: await repository.listCandidateStatusesByEmail(email),
      message:
        "We found your saved details. Please check that they are up to date, and edit anything that has changed.",
    });
    const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
    response.headers.set(
      "Set-Cookie",
      `${PROFILE_VERIFICATION_COOKIE}=${encodeURIComponent(createProfileVerificationToken(email))}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=1800${secure}`,
    );
    return response;
  } catch (error) {
    return fail(error);
  }
}
