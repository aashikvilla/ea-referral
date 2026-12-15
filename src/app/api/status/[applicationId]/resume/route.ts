import { randomUUID } from "node:crypto";
import { identifier } from "@/app/api/_lib";
import { getReferralRepository } from "@/server/supabase-repository";
import { verifiedProfileEmail } from "@/server/profile-verification";
import {
  boundedFormData,
  cleanFileName,
  documentType,
  parseContacts,
  RESUME_MAX_BYTES,
  validateDocumentMagic,
} from "@/server/files/contracts";
import { PdfDocxParser } from "@/server/files/parser";
import {
  removePrivateObject,
  storePrivateObject,
} from "@/server/files/security";
import { ApiError, assertSameOrigin, fail, json } from "@/server/http";

export const maxDuration = 15;

export async function POST(
  request: Request,
  context: RouteContext<"/api/status/[applicationId]/resume">,
) {
  let storedPath: string | null = null;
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
    const form = await boundedFormData(request, RESUME_MAX_BYTES);
    if ([...form.keys()].some((key) => key !== "file"))
      throw new ApiError(400, "invalid_request", "Choose one resume file.");
    const value = form.get("file");
    if (
      !(value instanceof File) ||
      value.size < 1 ||
      value.size > RESUME_MAX_BYTES
    )
      throw new ApiError(
        413,
        "invalid_request",
        "Choose a resume no larger than 4 MiB.",
      );
    const fileName = cleanFileName(value.name);
    const document = documentType(fileName, value.type);
    const bytes = new Uint8Array(await value.arrayBuffer());
    validateDocumentMagic(bytes, document);
    const extracted = await new PdfDocxParser().extractText(bytes, document);
    const parsed = parseContacts(extracted);
    const parsedFields = { ...parsed.flags };
    if (parsed.fields.email?.trim().toLowerCase() !== email)
      parsedFields.email = false;
    const ready = Object.values(parsedFields).every(Boolean);
    const parserStatus = ready ? "ready" : "correction_required";
    const versionKey = randomUUID();
    const storagePath = `candidate/${applicationId}/${versionKey}/${fileName}`;
    await storePrivateObject(storagePath, bytes, document.contentType);
    storedPath = storagePath;
    const status = await getReferralRepository().replaceCandidateResume(
      email,
      applicationId,
      {
        storagePath,
        fileName,
        fileSize: bytes.byteLength,
        fileType: document.contentType,
        parserStatus,
        parsedFields,
      },
    );
    storedPath = null;
    return json({
      ok: true,
      readiness: {
        ready,
        missingFields: Object.entries(parsedFields)
          .filter(([, present]) => !present)
          .map(([field]) => field),
      },
      status,
    });
  } catch (error) {
    if (storedPath) await removePrivateObject(storedPath);
    return fail(error);
  }
}
