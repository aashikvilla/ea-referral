import { randomUUID } from "node:crypto";
import { bodyRecord } from "@/app/api/_lib";
import type { EligibilityAnswers, Relationship } from "@/lib/domain/types";
import type { VerifiedApplicationInput } from "@/server/repository";
import { getReferralRepository } from "@/server/supabase-repository";
import { normalizeCanonicalJobId } from "@/lib/domain/validation";
import { checkEaListingAvailability } from "@/server/ea-listing-availability";
import {
  boundedFormData,
  cleanFileName,
  documentType,
  parseContacts,
  RESUME_MAX_BYTES,
  SUPPORTING_MAX_BYTES,
  SUPPORTING_TOTAL_MAX_BYTES as MAX_EXTRAS,
  validateDocumentMagic,
} from "@/server/files/contracts";
import { PdfDocxParser } from "@/server/files/parser";
import {
  removePrivateObject,
  storePrivateObject,
} from "@/server/files/security";
import {
  isProfileVerified,
  publicSubmissionRateLimitKey,
  readProfileVerificationCookie,
} from "@/server/profile-verification";
import { ApiError, assertSameOrigin, fail, json } from "@/server/http";

export const maxDuration = 30;

const RELATIONSHIPS: readonly Relationship[] = [
  "current_ea_employee",
  "customer_client",
  "family_member",
  "former_colleague",
  "friend",
  "professional_network",
  "other",
];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function text(
  record: Record<string, unknown>,
  key: string,
  max: number,
  required = false,
): string {
  const value = record[key];
  if (value === undefined && !required) return "";
  if (
    typeof value !== "string" ||
    Array.from(value.trim()).length > max ||
    (required && !value.trim())
  )
    throw new ApiError(400, "invalid_request", `Enter a valid ${key}.`);
  return value.trim();
}

function onlyKeys(
  record: Record<string, unknown>,
  keys: string[],
  label: string,
) {
  if (Object.keys(record).some((key) => !keys.includes(key)))
    throw new ApiError(
      400,
      "invalid_request",
      `${label} contains unsupported fields.`,
    );
}

function parseEligibility(value: unknown): EligibilityAnswers {
  const row = bodyRecord(value);
  onlyKeys(
    row,
    [
      "previouslyApplied",
      "previouslyReferred",
      "knowsOwner",
      "inListedLocation",
    ],
    "Eligibility answers",
  );
  const nullableBoolean = (key: string): boolean | null => {
    const answer = row[key];
    if (answer !== null && typeof answer !== "boolean")
      throw new ApiError(
        400,
        "invalid_request",
        `Answer ${key} before submitting.`,
      );
    return answer;
  };
  if (typeof row.knowsOwner !== "boolean")
    throw new ApiError(
      400,
      "invalid_request",
      "Answer knowsOwner before submitting.",
    );
  return {
    previouslyApplied: nullableBoolean("previouslyApplied"),
    previouslyReferred: nullableBoolean("previouslyReferred"),
    knowsOwner: row.knowsOwner,
    inListedLocation: nullableBoolean("inListedLocation"),
  };
}

function parseLinks(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 10)
    throw new ApiError(
      400,
      "invalid_request",
      "Add no more than 10 showcase links.",
    );
  return value.map((item) => {
    if (typeof item !== "string" || item.length > 2048)
      throw new ApiError(400, "invalid_request", "A showcase link is invalid.");
    let url: URL;
    try {
      url = new URL(item);
    } catch {
      throw new ApiError(
        400,
        "invalid_request",
        "Enter a full HTTPS showcase link.",
      );
    }
    if (url.protocol !== "https:" || url.username || url.password)
      throw new ApiError(
        400,
        "invalid_request",
        "Showcase links must use HTTPS.",
      );
    return url.toString();
  });
}

async function readDocument(file: File, maxBytes: number, label: string) {
  if (file.size < 1 || file.size > maxBytes)
    throw new ApiError(
      413,
      "invalid_request",
      `${label} must be no larger than ${maxBytes === RESUME_MAX_BYTES ? "4 MiB" : "4 MiB"}.`,
    );
  const fileName = cleanFileName(file.name);
  const document = documentType(fileName, file.type);
  const bytes = new Uint8Array(await file.arrayBuffer());
  validateDocumentMagic(bytes, document);
  const extracted = await new PdfDocxParser().extractText(bytes, document);
  return { fileName, document, bytes, parsed: parseContacts(extracted) };
}

export async function POST(request: Request) {
  const storedPaths: string[] = [];
  try {
    assertSameOrigin(request);
    const form = await boundedFormData(request, RESUME_MAX_BYTES + MAX_EXTRAS);
    if (
      [...form.keys()].some(
        (key) => !["application", "resume", "supportingFiles"].includes(key),
      )
    )
      throw new ApiError(
        400,
        "invalid_request",
        "Application contains unsupported fields.",
      );
    const rawApplication = form.get("application");
    if (typeof rawApplication !== "string" || rawApplication.length > 32_000)
      throw new ApiError(
        400,
        "invalid_request",
        "Application details are invalid.",
      );
    let payload: Record<string, unknown>;
    try {
      payload = bodyRecord(JSON.parse(rawApplication) as unknown);
    } catch {
      throw new ApiError(
        400,
        "invalid_request",
        "Application details are invalid.",
      );
    }
    onlyKeys(
      payload,
      [
        "canonicalJobId",
        "candidate",
        "eligibility",
        "relationship",
        "showcase",
      ],
      "Application",
    );
    const canonicalJobId =
      typeof payload.canonicalJobId === "string"
        ? normalizeCanonicalJobId(payload.canonicalJobId)
        : null;
    if (!canonicalJobId || !/^EA:\d{1,32}$/.test(canonicalJobId))
      throw new ApiError(400, "invalid_request", "Choose a valid EA job.");

    const candidate = bodyRecord(payload.candidate);
    onlyKeys(
      candidate,
      [
        "firstName",
        "lastName",
        "email",
        "phone",
        "country",
        "currentTitle",
        "currentCompany",
        "relationship",
      ],
      "Candidate details",
    );
    const firstName = text(candidate, "firstName", 100, true);
    const lastName = text(candidate, "lastName", 100, true);
    const email = text(candidate, "email", 254, true).toLowerCase();
    const phone = text(candidate, "phone", 40, true);
    const country = text(candidate, "country", 100, true);
    const currentTitle = text(candidate, "currentTitle", 200);
    const currentCompany = text(candidate, "currentCompany", 200);
    if (!EMAIL.test(email) || phone.replace(/\D/g, "").length < 7)
      throw new ApiError(
        400,
        "invalid_request",
        "Enter a valid email and phone number.",
      );
    const relationshipValue = payload.relationship ?? candidate.relationship;
    if (
      typeof relationshipValue !== "string" ||
      !RELATIONSHIPS.includes(relationshipValue as Relationship)
    )
      throw new ApiError(
        400,
        "invalid_request",
        "Choose a valid relationship.",
      );
    const relationship = relationshipValue as Relationship;
    if (
      candidate.relationship !== undefined &&
      candidate.relationship !== relationship
    )
      throw new ApiError(
        400,
        "invalid_request",
        "Relationship answers do not match.",
      );
    const eligibility = parseEligibility(payload.eligibility);
    const showcase =
      payload.showcase === undefined ? {} : bodyRecord(payload.showcase);
    onlyKeys(showcase, ["note", "links"], "Showcase details");
    const note = text(showcase, "note", 500);
    const links = parseLinks(showcase.links);

    const rawResume = form.get("resume");
    if (!(rawResume instanceof File))
      throw new ApiError(
        400,
        "invalid_request",
        "Choose a resume before submitting.",
      );
    const rawExtras = form.getAll("supportingFiles");
    if (
      rawExtras.some((file) => !(file instanceof File)) ||
      rawExtras.length > 20
    )
      throw new ApiError(
        400,
        "invalid_request",
        "Supporting files are invalid.",
      );
    const extraFiles = rawExtras as File[];
    if (extraFiles.reduce((sum, file) => sum + file.size, 0) > MAX_EXTRAS)
      throw new ApiError(
        413,
        "invalid_request",
        "Optional supporting files must total no more than 10 MiB.",
      );

    const repo = getReferralRepository();
    const live = await checkEaListingAvailability(canonicalJobId);
    if (live.status !== "open" || !live.listing)
      throw new ApiError(
        409,
        "conflict",
        live.status === "closed"
          ? "This EA role may have closed or been removed. Check EA Careers before submitting."
          : "The current EA listing could not be confirmed. Retry or visit EA Careers.",
      );
    const knownJob = await repo.getJobByCanonicalJobId(canonicalJobId);
    const slot = knownJob ? await repo.getReferralSlot(knownJob.id) : null;
    if (slot)
      throw new ApiError(
        409,
        "conflict",
        slot.status === "confirmed"
          ? "A referral has already been completed for this EA role."
          : "A referral is being prepared for this EA role.",
      );

    const resume = await readDocument(rawResume, RESUME_MAX_BYTES, "Resume");
    const requiredFields = ["firstName", "lastName", "email", "phone"] as const;
    const missingFields = requiredFields.filter(
      (field) => !resume.parsed.flags[field],
    );
    if (missingFields.length)
      throw new ApiError(
        409,
        "conflict",
        `The resume needs readable ${missingFields.join(", ")}. Please update it and try again.`,
      );
    if (resume.parsed.fields.email?.trim().toLowerCase() !== email)
      throw new ApiError(
        409,
        "conflict",
        "The email in the resume must match the email in this form.",
      );

    const supporting = await Promise.all(
      extraFiles.map((file) =>
        readDocument(file, SUPPORTING_MAX_BYTES, "Each supporting file"),
      ),
    );
    await repo.claimPublicSubmissionAttempt(
      publicSubmissionRateLimitKey(request),
    );
    const submissionId = randomUUID();
    const resumeStoragePath = `intake/${submissionId}/resume/${resume.fileName}`;
    await storePrivateObject(
      resumeStoragePath,
      resume.bytes,
      resume.document.contentType,
    );
    storedPaths.push(resumeStoragePath);
    const storedSupporting = [];
    for (const item of supporting) {
      const storagePath = `intake/${submissionId}/support/${item.fileName}`;
      await storePrivateObject(
        storagePath,
        item.bytes,
        item.document.contentType,
      );
      storedPaths.push(storagePath);
      storedSupporting.push({
        storagePath,
        fileName: item.fileName,
        fileSize: item.bytes.byteLength,
        fileType: item.document.contentType,
      });
    }

    const input: VerifiedApplicationInput = {
      jobId: canonicalJobId,
      listing: live.listing,
      candidate: {
        firstName,
        lastName,
        email,
        phone,
        country,
        currentTitle,
        currentCompany,
        relationship,
      },
      relationship,
      eligibility,
      resume: {
        fileName: resume.fileName,
        fileSize: resume.bytes.byteLength,
        fileType: resume.document.contentType,
        fields: resume.parsed.flags,
        storagePath: resumeStoragePath,
        parserStatus: "ready",
        parsedFields: resume.parsed.flags,
      },
      supportingFiles: storedSupporting,
      showcase: {
        note,
        links,
        files: storedSupporting.map((file) => ({
          name: file.fileName,
          size: file.fileSize,
          type: file.fileType,
        })),
      },
      profileVerified: isProfileVerified(
        email,
        readProfileVerificationCookie(request),
      ),
    };
    const created = await repo.createApplication(input);
    if (created.existing) {
      await Promise.all(storedPaths.map((path) => removePrivateObject(path)));
      storedPaths.length = 0;
    }
    // This endpoint accepts submissions without requiring verified email.
    // Keep success uniform for new and same-role idempotent retries so an
    // unverified address cannot be used to discover an existing request.
    return json({ ok: true }, 202);
  } catch (error) {
    await Promise.all(storedPaths.map((path) => removePrivateObject(path)));
    return fail(error);
  }
}
