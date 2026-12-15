import { getReferralRepository } from "@/server/supabase-repository";
import { PdfDocxParser } from "@/server/files/parser";
import {
  boundedFormData,
  cleanFileName,
  documentType,
  parseContacts,
  RESUME_MAX_BYTES,
  validateDocumentMagic,
} from "@/server/files/contracts";
import { verifyUploadIntake } from "@/server/files/intake-gate";
import { assertSameOrigin, fail, json } from "@/server/http";
import { publicSubmissionRateLimitKey } from "@/server/profile-verification";

export const maxDuration = 15;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const form = await boundedFormData(request, RESUME_MAX_BYTES);
    const repository = getReferralRepository();
    await verifyUploadIntake(form, repository);
    await repository.claimPublicSubmissionAttempt(
      publicSubmissionRateLimitKey(request),
    );
    const value = form.get("file");
    if (
      !(value instanceof File) ||
      value.size < 1 ||
      value.size > RESUME_MAX_BYTES
    )
      return json(
        {
          ok: false,
          code: "invalid_request",
          message: "Choose a resume no larger than 4 MiB.",
        },
        413,
      );
    const fileName = cleanFileName(value.name);
    const type = documentType(fileName, value.type);
    const bytes = new Uint8Array(await value.arrayBuffer());
    validateDocumentMagic(bytes, type);
    const extracted = await new PdfDocxParser().extractText(bytes, type);
    const parsed = parseContacts(extracted);
    const missingFields = Object.entries(parsed.flags)
      .filter(([, present]) => !present)
      .map(([field]) => field);
    return json({
      ok: true,
      fileName,
      parserStatus: parsed.ready ? "ready" : "correction_required",
      readiness: {
        ready: parsed.ready,
        fields: parsed.flags,
        missingFields,
      },
      extracted: parsed.fields,
    });
  } catch (error) {
    return fail(error);
  }
}
