import { ApiError, fail } from "@/server/http";

export async function GET() {
  try {
    throw new ApiError(
      404,
      "not_found",
      "Browse current EA roles on the official Careers portal, then look up one role by ID.",
    );
  } catch (error) {
    return fail(error);
  }
}
