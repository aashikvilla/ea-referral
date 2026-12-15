import { createHmac, timingSafeEqual } from "node:crypto";
import { getReferralRepository } from "@/server/supabase-repository";
import { ApiError, fail, json } from "@/server/http";

function verifySignature(
  request: Request,
  raw: string,
  secret: string,
): boolean {
  const id = request.headers.get("svix-id");
  const timestamp = request.headers.get("svix-timestamp");
  const signatures = request.headers.get("svix-signature");
  if (!id || !timestamp || !signatures || !/^\d+$/.test(timestamp))
    return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key)
    .update(`${id}.${timestamp}.${raw}`)
    .digest("base64");
  return signatures.split(" ").some((entry) => {
    const [version, value] = entry.split(",", 2);
    if (version !== "v1" || !value) return false;
    const actual = Buffer.from(value);
    const wanted = Buffer.from(expected);
    return actual.length === wanted.length && timingSafeEqual(actual, wanted);
  });
}

export async function POST(request: Request) {
  try {
    const secret = process.env.RESEND_WEBHOOK_SECRET?.trim();
    if (!secret)
      throw new ApiError(
        503,
        "unavailable",
        "Delivery updates are unavailable.",
      );
    const raw = await request.text();
    if (raw.length > 32_000)
      throw new ApiError(
        413,
        "invalid_request",
        "Webhook payload is too large.",
      );
    if (!verifySignature(request, raw, secret))
      throw new ApiError(401, "unauthorized", "Webhook signature is invalid.");
    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      throw new ApiError(400, "invalid_request", "Webhook payload is invalid.");
    }
    if (!payload || typeof payload !== "object")
      throw new ApiError(400, "invalid_request", "Webhook payload is invalid.");
    const event = payload as { type?: unknown; data?: { email_id?: unknown } };
    const providerMessageId = event.data?.email_id;
    if (typeof providerMessageId !== "string" || providerMessageId.length > 200)
      return json({ ok: true, ignored: true });
    const status =
      event.type === "email.delivered"
        ? "delivered"
        : event.type === "email.bounced"
          ? "bounced"
          : null;
    if (!status) return json({ ok: true, ignored: true });
    const repository = getReferralRepository();
    const entry =
      await repository.getNotificationByProviderId(providerMessageId);
    if (!entry) return json({ ok: true, ignored: true });
    await repository.updateNotificationStatus(entry.id, status);
    return json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
