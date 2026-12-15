import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { requireServerConfig } from "@/server/config";
import { ApiError } from "@/server/http";

const EMAIL_SEND_TIMEOUT_MS = 10_000;
export const PROFILE_VERIFICATION_COOKIE = "ea_profile_verified";

function digest(value: string): string {
  const { secretKey } = requireServerConfig();
  return createHmac("sha256", secretKey).update(value).digest("hex");
}

export function profileEmailKey(email: string): string {
  return digest(`profile-email:${email.trim().toLowerCase()}`);
}

export function publicSubmissionRateLimitKey(request: Request): string {
  const source = request.headers.get("x-vercel-forwarded-for")?.trim();
  const address = source?.split(",", 1)[0]?.trim() || "local-development";
  return digest(`public-submission-ip:${address}`);
}

export function profileCodeHash(email: string, code: string): string {
  return digest(`profile-code:${email.trim().toLowerCase()}:${code}`);
}

export function createProfileVerificationToken(email: string): string {
  const normalizedEmail = email.trim().toLowerCase();
  const expiresAt = Date.now() + 30 * 60 * 1000;
  const payload = Buffer.from(
    JSON.stringify({ email: normalizedEmail, expiresAt }),
  ).toString("base64url");
  return `${payload}.${digest(`profile-verified:${payload}`)}`;
}

export function readProfileVerificationCookie(request: Request): string {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const entry = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${PROFILE_VERIFICATION_COOKIE}=`));
  if (!entry) return "";
  try {
    return decodeURIComponent(
      entry.slice(PROFILE_VERIFICATION_COOKIE.length + 1),
    );
  } catch {
    return "";
  }
}

export function isProfileVerified(email: string, token: unknown): boolean {
  if (typeof token !== "string" || token.length > 1_000) return false;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return false;
  const expected = digest(`profile-verified:${payload}`);
  const actual = Buffer.from(signature, "hex");
  const wanted = Buffer.from(expected, "hex");
  if (actual.length !== wanted.length || !timingSafeEqual(actual, wanted))
    return false;
  try {
    const claims = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { email?: unknown; expiresAt?: unknown };
    return (
      claims.email === email.trim().toLowerCase() &&
      typeof claims.expiresAt === "number" &&
      claims.expiresAt > Date.now()
    );
  } catch {
    return false;
  }
}

export function verifiedProfileEmail(request: Request): string | null {
  const token = readProfileVerificationCookie(request);
  if (!token || token.length > 1_000) return null;
  const payload = token.split(".")[0];
  if (!payload) return null;
  try {
    const claims = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { email?: unknown };
    if (
      typeof claims.email !== "string" ||
      claims.email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(claims.email) ||
      !isProfileVerified(claims.email, token)
    )
      return null;
    return claims.email;
  } catch {
    return null;
  }
}

export function createProfileCode(): string {
  return String(randomInt(100_000, 1_000_000));
}

export async function sendProfileCode(email: string, code: string) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim();
  if (!apiKey || !fromEmail)
    throw new ApiError(
      503,
      "unavailable",
      "Email verification is temporarily unavailable.",
    );

  let response: Response;
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [email],
        subject: "Your EA referral profile code",
        text: `Your one-time code is ${code}. It expires in 10 minutes. If you did not request this code, you can ignore this email.`,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(EMAIL_SEND_TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(
      503,
      "unavailable",
      "Email verification is temporarily unavailable.",
    );
  }
  if (!response.ok)
    throw new ApiError(
      503,
      "unavailable",
      "Email verification is temporarily unavailable.",
    );
}
