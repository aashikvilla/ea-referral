import { requireAdmin } from "@/server/auth";
import { ApiError, assertSameOrigin, fail } from "@/server/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await requireAdmin(request);
    throw new ApiError(
      404,
      "not_found",
      "Jobs are saved automatically after a live EA lookup confirms an open listing.",
    );
  } catch (error) {
    return fail(error);
  }
}
