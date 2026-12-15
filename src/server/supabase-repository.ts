import type {
  ActivityEvent,
  Application,
  ApplicationStatus,
  Candidate,
  CreateJobInput,
  Job,
  ReferralSlot,
  UpdateApplicationInput,
  UpdateJobInput,
  FunnelMetrics,
} from "@/lib/domain/types";
import { createHmac } from "node:crypto";
import "server-only";
import { requireServerConfig } from "@/server/config";
import { ApiError } from "@/server/http";
import type {
  CandidateStatusSummary,
  DeletionRequestSummary,
  FunnelEvent,
  NewNotificationOutboxEntry,
  NotificationOutboxEntry,
  AssessmentAuditInput,
  PublicStatusSummary,
  ReferralRepository,
  ResumeRecord,
  ResumeRecordInput,
  SupportingFileRecord,
  SupportingFileRecordInput,
  VerifiedApplicationInput,
  WorkspaceSnapshot,
} from "@/server/repository";

type Row = Record<string, unknown>;
const STATUS: readonly ApplicationStatus[] = [
  "submitted",
  "processing",
  "correction_required",
  "eligibility_review",
  "needs_clarification",
  "ready_for_review",
  "shortlisted",
  "selected_pending_submission",
  "referral_confirmed",
  "not_selected",
  "slot_filled_other",
  "withdrawn",
];
const RELATIONSHIPS = [
  "current_ea_employee",
  "customer_client",
  "family_member",
  "former_colleague",
  "friend",
  "professional_network",
  "other",
] as const;

const text = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : fallback;
const number = (value: unknown, fallback = 0): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;
const obj = (value: unknown): Row =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Row)
    : {};
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const bool = (value: unknown): boolean => value === true;
const boolOrNull = (value: unknown): boolean | null =>
  value === true || value === false ? value : null;

function toJob(row: Row): Job {
  return {
    id: text(row.id),
    canonicalJobId: text(row.canonical_job_id),
    title: text(row.title),
    team: text(row.team),
    location: text(row.location),
    locations: arr(row.locations).filter(
      (v): v is string => typeof v === "string",
    ),
    employmentType: text(row.employment_type),
    officialUrl: text(row.official_url),
    description: text(row.description),
    status: text(row.status, "draft") as Job["status"],
    availability: text(row.availability, "unknown") as Job["availability"],
    availabilityCheckedAt:
      typeof row.availability_checked_at === "string"
        ? row.availability_checked_at
        : null,
    availabilitySource: text(
      row.availability_source,
      "unknown",
    ) as Job["availabilitySource"],
    availabilityReason: text(row.availability_reason),
    createdAt: text(row.created_at),
    updatedAt: text(row.updated_at),
  };
}

function toCandidate(row: Row): Candidate {
  return {
    id: text(row.id),
    firstName: text(row.first_name),
    lastName: text(row.last_name),
    email: text(row.email),
    phone: text(row.phone),
    country: text(row.country),
    currentTitle: text(row.current_title),
    currentCompany: text(row.current_company),
    relationship: text(row.relationship, "other") as Candidate["relationship"],
  };
}

function toApplication(row: Row): Application {
  const eligibility = obj(row.eligibility);
  const resume = obj(row.resume);
  const fields = obj(resume.fields);
  const showcase = obj(row.showcase);
  const match = obj(row.match);
  return {
    id: text(row.id),
    jobId: text(row.job_id),
    candidateId: text(row.candidate_id),
    status: text(row.status, "submitted") as ApplicationStatus,
    submittedAt: text(row.submitted_at),
    ...(typeof row.resume_id === "string" ? { resumeId: row.resume_id } : {}),
    eligibility: {
      previouslyApplied: boolOrNull(eligibility.previouslyApplied),
      previouslyReferred: boolOrNull(eligibility.previouslyReferred),
      knowsOwner: bool(eligibility.knowsOwner),
      inListedLocation: boolOrNull(eligibility.inListedLocation),
    },
    resumeReady: row.resume_ready === true,
    resumeFields: {
      firstName: bool(fields.firstName),
      lastName: bool(fields.lastName),
      email: bool(fields.email),
      phone: bool(fields.phone),
    },
    resume: {
      fileName: text(resume.fileName),
      fileSize: number(resume.fileSize),
      fileType: text(resume.fileType),
      version: number(resume.version, 1),
      uploadedAt: text(resume.uploadedAt),
    },
    correctionFields: arr(row.correction_fields).filter(
      (v): v is string => typeof v === "string",
    ),
    matchScore: number(row.match_score),
    match: {
      mandatory: number(match.mandatory),
      relevantWork: number(match.relevantWork),
      preferred: number(match.preferred),
      achievements: number(match.achievements),
    },
    matchSummary: text(
      row.match_summary,
      "Assessment unavailable; owner review required.",
    ),
    evidence: arr(row.evidence).filter(
      (v): v is string => typeof v === "string",
    ),
    requirements: arr(row.requirements) as Application["requirements"],
    showcase: {
      note: text(showcase.note),
      links: arr(showcase.links).filter(
        (v): v is string => typeof v === "string",
      ),
      files: arr(showcase.files).filter(
        (v): v is { id?: string; name: string; size: number; type?: string } =>
          !!v &&
          typeof v === "object" &&
          typeof (v as Row).name === "string" &&
          typeof (v as Row).size === "number",
      ),
    },
    note: typeof row.note === "string" ? row.note : undefined,
    fitNote: typeof row.fit_note === "string" ? row.fit_note : undefined,
    projectLinks: arr(showcase.links).filter(
      (v): v is string => typeof v === "string",
    ),
    adminNote: typeof row.admin_note === "string" ? row.admin_note : undefined,
    candidateMessage:
      typeof row.candidate_message === "string"
        ? row.candidate_message
        : undefined,
    candidateResponse:
      typeof row.candidate_response === "string"
        ? row.candidate_response
        : undefined,
  };
}

function queryValue(value: string): string {
  return encodeURIComponent(value);
}

export class SupabaseReferralRepository implements ReferralRepository {
  private readonly config = requireServerConfig();
  private readonly base = `${this.config.supabaseUrl}/rest/v1`;

  private async request(
    path: string,
    init: RequestInit = {},
  ): Promise<unknown> {
    try {
      const authHeaders: Record<string, string> = {
        apikey: this.config.secretKey,
        "Content-Type": "application/json",
      };
      // Opaque sb_secret keys are gateway credentials, not JWTs. Legacy
      // service_role keys remain valid JWTs for Authorization.
      if (!this.config.secretKey.startsWith("sb_secret_")) {
        authHeaders.Authorization = `Bearer ${this.config.secretKey}`;
      }
      const response = await fetch(`${this.base}/${path}`, {
        ...init,
        headers: { ...authHeaders, ...(init.headers ?? {}) },
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      });
      const body = await response.text();
      let parsed: unknown = null;
      if (body) {
        try {
          parsed = JSON.parse(body) as unknown;
        } catch {
          parsed = null;
        }
      }
      if (!response.ok) {
        const providerCode = text(obj(parsed).code);
        const providerMessage = text(obj(parsed).message);
        const appliedForAnotherRole =
          providerCode === "23505" &&
          providerMessage === "candidate_already_applied_for_another_role";
        const publicSubmissionRateLimited =
          providerCode === "23505" &&
          providerMessage === "public_submission_rate_limited";
        const profileVerificationRequired =
          providerCode === "23505" &&
          providerMessage === "profile_verification_required";
        const status = publicSubmissionRateLimited
          ? 429
          : profileVerificationRequired
            ? 409
            : providerCode === "23505"
              ? 409
              : providerCode === "P0002"
                ? 404
                : providerCode === "22023"
                  ? 400
                  : 503;
        const code =
          status === 409
            ? "conflict"
            : status === 404
              ? "not_found"
              : status === 400
                ? "invalid_request"
                : "unavailable";
        const message = publicSubmissionRateLimited
          ? "There have been too many request attempts from this connection. Please wait before trying again."
          : profileVerificationRequired
            ? "Verify this email with a one-time code before continuing with your saved profile. You can edit your details and try again."
            : appliedForAnotherRole
              ? "You already applied for another EA role. Continue with your existing request."
              : status === 409
                ? "The requested change conflicts with current referral data."
                : status === 404
                  ? "The requested record was not found."
                  : status === 400
                    ? "The request violates a referral workflow rule."
                    : "The data service is temporarily unavailable. Your request was not confirmed. Please retry.";
        throw new ApiError(
          status,
          code,
          message,
          profileVerificationRequired
            ? "profile_verification_required"
            : undefined,
        );
      }
      return parsed;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        503,
        "unavailable",
        "The data service is temporarily unavailable. Your request was not confirmed. Please retry.",
      );
    }
  }

  private async rows(path: string): Promise<Row[]> {
    const value = await this.request(path);
    return Array.isArray(value)
      ? value.filter((row): row is Row => !!row && typeof row === "object")
      : [];
  }

  private async rpc(name: string, args: Row): Promise<unknown> {
    return this.request(`rpc/${name}`, {
      method: "POST",
      body: JSON.stringify(args),
    });
  }

  async requestCandidateDeletion(
    authUserId: string,
  ): Promise<Pick<DeletionRequestSummary, "id" | "requestedAt" | "status">> {
    const row = obj(
      await this.rpc("ea_referral_request_deletion", {
        p_auth_user_id: authUserId,
      }),
    );
    if (typeof row.id !== "string")
      throw new ApiError(
        503,
        "unavailable",
        "The deletion request could not be saved.",
      );
    return {
      id: text(row.id),
      requestedAt: text(row.requested_at),
      status: text(row.status, "pending") as
        "pending" | "completed" | "rejected",
    };
  }

  async listDeletionRequests(): Promise<DeletionRequestSummary[]> {
    const rows = await this.rows(
      "ea_referral_deletion_requests?select=id,requested_at,status,completed_at&order=requested_at.desc&limit=100",
    );
    return rows.map((row) => ({
      id: text(row.id),
      requestedAt: text(row.requested_at),
      status: text(row.status, "pending") as DeletionRequestSummary["status"],
      completedAt:
        typeof row.completed_at === "string" ? row.completed_at : null,
    }));
  }

  async deleteCandidateStorage(requestId: string): Promise<void> {
    const value = await this.rpc("ea_referral_deletion_paths", {
      p_request_id: requestId,
    });
    const paths = Array.isArray(value) ? value.map(obj) : [];
    const grouped = new Map<string, string[]>();
    for (const row of paths) {
      const bucket = text(row.bucket);
      const storagePath = text(row.storage_path);
      if (bucket !== "ea_referral_resumes" || !storagePath)
        throw new ApiError(
          503,
          "unavailable",
          "Private files could not be identified for deletion.",
        );
      grouped.set(bucket, [...(grouped.get(bucket) ?? []), storagePath]);
    }
    for (const [bucket, prefixes] of grouped) {
      const headers: Record<string, string> = {
        apikey: this.config.secretKey,
        "Content-Type": "application/json",
      };
      if (!this.config.secretKey.startsWith("sb_secret_"))
        headers.Authorization = `Bearer ${this.config.secretKey}`;
      const response = await fetch(
        `${this.config.supabaseUrl}/storage/v1/object/${bucket}`,
        {
          method: "DELETE",
          headers,
          body: JSON.stringify({ prefixes }),
          cache: "no-store",
          signal: AbortSignal.timeout(8_000),
        },
      );
      if (!response.ok)
        throw new ApiError(
          503,
          "unavailable",
          "Private files could not be deleted; the request remains pending for retry.",
        );
    }
  }

  async processCandidateDeletion(
    requestId: string,
    actorId: string,
  ): Promise<void> {
    const deletion = await this.rows(
      `ea_referral_deletion_requests?select=auth_user_id&id=eq.${queryValue(requestId)}&status=eq.pending&limit=1`,
    );
    const candidateId = text(deletion[0]?.auth_user_id);
    if (candidateId) {
      const jobs = await this.rows("ea_referral_jobs?select=id");
      const eventKeys = jobs
        .map((job) => text(job.id))
        .filter(Boolean)
        .map((jobId) =>
          createHmac("sha256", this.config.secretKey)
            .update(`${candidateId}:${jobId}`)
            .digest("hex"),
        );
      if (eventKeys.length)
        await this.request(
          `ea_referral_events?kind=in.(candidate_role_view,intake_started,quick_checks_passed)&session_key=in.(${eventKeys.map(queryValue).join(",")})`,
          { method: "DELETE", headers: { Prefer: "return=minimal" } },
        );
    }
    await this.rpc("ea_referral_process_deletion", {
      p_request_id: requestId,
      p_actor_id: actorId,
    });
  }

  private toResume(row: Row): ResumeRecord {
    return {
      id: text(row.id),
      authUserId: text(row.auth_user_id),
      jobId: typeof row.job_id === "string" ? row.job_id : null,
      storagePath: text(row.storage_path),
      fileName: text(row.file_name),
      fileSize: number(row.file_size),
      contentType: text(row.content_type),
      version: number(row.version),
      parserStatus: text(
        row.parser_status,
        "pending",
      ) as ResumeRecord["parserStatus"],
      parsedFields: obj(row.parsed_fields) as Record<string, boolean>,
      scanStatus: text(
        row.scan_status,
        "quarantined",
      ) as ResumeRecord["scanStatus"],
      createdAt: text(row.created_at),
    };
  }

  private toSupportingFile(row: Row): SupportingFileRecord {
    return {
      id: text(row.id),
      authUserId: text(row.auth_user_id),
      storagePath: text(row.storage_path),
      fileName: text(row.file_name),
      fileSize: number(row.file_size),
      contentType: text(row.content_type),
      scanStatus: text(
        row.scan_status,
        "quarantined",
      ) as SupportingFileRecord["scanStatus"],
      createdAt: text(row.created_at),
    };
  }

  async createResume(input: ResumeRecordInput): Promise<ResumeRecord> {
    const row = obj(
      await this.rpc("ea_referral_create_resume", { p_input: input }),
    );
    if (typeof row.id !== "string")
      throw new ApiError(
        503,
        "unavailable",
        "Resume metadata could not be saved.",
      );
    return this.toResume(row);
  }

  async getResumeForOwner(
    id: string,
    authUserId: string,
  ): Promise<ResumeRecord | null> {
    const rows = await this.rows(
      `ea_referral_resumes?select=*&id=eq.${queryValue(id)}&auth_user_id=eq.${queryValue(authUserId)}&limit=1`,
    );
    return rows[0] ? this.toResume(rows[0]) : null;
  }

  async getResumeById(id: string): Promise<ResumeRecord | null> {
    const rows = await this.rows(
      `ea_referral_resumes?select=*&id=eq.${queryValue(id)}&limit=1`,
    );
    return rows[0] ? this.toResume(rows[0]) : null;
  }

  async updateResumeValidation(
    id: string,
    authUserId: string,
    patch: Pick<
      ResumeRecordInput,
      "parserStatus" | "parsedFields" | "scanStatus"
    >,
  ): Promise<ResumeRecord> {
    const row = obj(
      await this.rpc("ea_referral_validate_resume", {
        p_resume_id: id,
        p_auth_user_id: authUserId,
        p_patch: patch,
      }),
    );
    if (typeof row.id !== "string")
      throw new ApiError(404, "not_found", "Resume upload was not found.");
    return this.toResume(row);
  }

  async createStagedSupportFile(
    input: SupportingFileRecordInput,
  ): Promise<SupportingFileRecord> {
    const row = obj(
      await this.rpc("ea_referral_create_supporting_file", { p_input: input }),
    );
    if (typeof row.id !== "string")
      throw new ApiError(
        503,
        "unavailable",
        "Supporting file metadata could not be saved.",
      );
    return this.toSupportingFile(row);
  }

  async getStagedSupportFilesForOwner(
    ids: string[],
    authUserId: string,
  ): Promise<SupportingFileRecord[]> {
    if (!ids.length) return [];
    const rows = await this.rows(
      `ea_referral_supporting_files?select=*&id=in.(${ids.map(queryValue).join(",")})&auth_user_id=eq.${queryValue(authUserId)}&application_id=is.null`,
    );
    return rows.map((row) => this.toSupportingFile(row));
  }

  async getSupportingFileForOwner(
    id: string,
    authUserId: string,
  ): Promise<SupportingFileRecord | null> {
    const rows = await this.rows(
      `ea_referral_supporting_files?select=*&id=eq.${queryValue(id)}&auth_user_id=eq.${queryValue(authUserId)}&limit=1`,
    );
    return rows[0] ? this.toSupportingFile(rows[0]) : null;
  }

  async getSupportingFileById(
    id: string,
  ): Promise<SupportingFileRecord | null> {
    const rows = await this.rows(
      `ea_referral_supporting_files?select=*&id=eq.${queryValue(id)}&limit=1`,
    );
    return rows[0] ? this.toSupportingFile(rows[0]) : null;
  }

  async listJobs(publicOnly = false): Promise<Job[]> {
    if (publicOnly) {
      const value = await this.rpc("ea_referral_public_jobs", {});
      return (Array.isArray(value) ? value : []).map((row) => toJob(obj(row)));
    }
    return (
      await this.rows("ea_referral_jobs?select=*&order=updated_at.desc")
    ).map(toJob);
  }

  async getReferralSlot(jobId: string): Promise<ReferralSlot | null> {
    const rows = await this.rows(
      `ea_referral_slots?select=job_id,application_id,status,updated_at&job_id=eq.${queryValue(jobId)}&limit=1`,
    );
    return rows[0] ? this.toSlot(rows[0]) : null;
  }

  async getJobById(id: string): Promise<Job | null> {
    const rows = await this.rows(
      `ea_referral_jobs?select=*&id=eq.${queryValue(id)}&limit=1`,
    );
    return rows[0] ? toJob(rows[0]) : null;
  }

  async getJobByCanonicalJobId(canonicalJobId: string): Promise<Job | null> {
    const rows = await this.rows(
      `ea_referral_jobs?select=*&canonical_job_id=eq.${queryValue(canonicalJobId)}&limit=1`,
    );
    return rows[0] ? toJob(rows[0]) : null;
  }

  async upsertVerifiedOpenJob(
    listing: VerifiedApplicationInput["listing"],
  ): Promise<{ job: Job; slotStatus: "available" | "reserved" | "confirmed" }> {
    const value = obj(
      await this.rpc("ea_referral_upsert_verified_open_job", {
        p_listing: listing,
      }),
    );
    const rawJob = obj(value.job);
    if (!rawJob.id)
      throw new ApiError(
        503,
        "unavailable",
        "Verified role details could not be saved.",
      );
    const slotStatus = text(value.slotStatus, "available");
    return {
      job: toJob(rawJob),
      slotStatus:
        slotStatus === "confirmed"
          ? "confirmed"
          : slotStatus === "reserved"
            ? "reserved"
            : "available",
    };
  }

  async recordOutsideReferral(
    canonicalJobId: string,
    note: string | null,
    actorId: string,
  ): Promise<ReferralSlot> {
    return this.toSlot(
      await this.rpc("ea_referral_record_outside_referral", {
        p_actor_id: actorId,
        p_canonical_job_id: canonicalJobId,
        p_note: note,
      }),
    );
  }

  async createJob(input: CreateJobInput, actorId: string): Promise<Job> {
    const value = await this.rpc("ea_referral_create_job", {
      p_actor_id: actorId,
      p_job: input,
    });
    return toJob(obj(value));
  }

  async updateJob(
    id: string,
    input: UpdateJobInput,
    actorId: string,
  ): Promise<Job> {
    return toJob(
      obj(
        await this.rpc("ea_referral_update_job", {
          p_actor_id: actorId,
          p_job_id: id,
          p_patch: input,
        }),
      ),
    );
  }

  async getWorkspace(): Promise<WorkspaceSnapshot> {
    const [
      jobRows,
      candidateRows,
      applicationRows,
      eventRows,
      slotRows,
      funnelRows,
    ] = await Promise.all([
      this.rows("ea_referral_jobs?select=*&order=updated_at.desc"),
      this.rows("ea_referral_candidates?select=*&order=created_at.desc"),
      this.rows("ea_referral_applications?select=*&order=submitted_at.desc"),
      this.rows("ea_referral_events?select=*&order=created_at.desc&limit=500"),
      this.rows("ea_referral_slots?select=*&order=updated_at.desc"),
      this.rows(
        `ea_referral_events?select=id,kind,session_key,application_id,job_id,created_at&created_at=gte.${queryValue(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())}&kind=in.(candidate_role_view,intake_started,quick_checks_passed,portal_visit,referral_journey_started,job_lookup,role_verified_open,role_closed,role_availability_unknown,invalid_job,referral_slot_reserved,referral_slot_filled,personally_known_bypass,prior_application_exit,prior_referral_exit,location_outcome,eligibility_completed,resume_uploaded,resume_validation_failed,resume_reuploaded,resume_ready,showcase_expanded,request_submitted,application_submitted,candidate_reviewed,candidate_selected,referral_confirmed,notification_result)&limit=10000`,
      ),
    ]);
    const uniqueSessions = (kind: string) =>
      new Set(
        funnelRows
          .filter(
            (row) => row.kind === kind && typeof row.session_key === "string",
          )
          .map((row) => text(row.session_key)),
      ).size;
    const funnelByJob: WorkspaceSnapshot["funnelByJob"] = {};
    const eventsByJob = new Map<string, Map<string, Set<string>>>();
    for (const row of funnelRows) {
      const jobId = text(row.job_id);
      const kind = text(row.kind);
      if (!jobId || !kind) continue;
      const eventIdentity =
        typeof row.session_key === "string"
          ? text(row.session_key)
          : typeof row.application_id === "string"
            ? text(row.application_id)
            : text(row.id);
      if (!eventIdentity) continue;
      const byKind = eventsByJob.get(jobId) ?? new Map<string, Set<string>>();
      const identities = byKind.get(kind) ?? new Set<string>();
      identities.add(eventIdentity);
      byKind.set(kind, identities);
      eventsByJob.set(jobId, byKind);
    }
    for (const [jobId, byKind] of eventsByJob) {
      funnelByJob[jobId] = Object.fromEntries(
        [...byKind].map(([kind, identities]) => [kind, identities.size]),
      ) as Partial<Record<FunnelEvent, number>>;
    }
    const funnelMetrics: FunnelMetrics = {
      verifiedRoleVisits: uniqueSessions("candidate_role_view"),
      intakeStarts: uniqueSessions("intake_started"),
      quickChecksPassed: uniqueSessions("quick_checks_passed"),
      requestsSubmitted: new Set(
        funnelRows
          .filter(
            (row) =>
              ["application_submitted", "request_submitted"].includes(
                text(row.kind),
              ) && typeof row.application_id === "string",
          )
          .map((row) => text(row.application_id)),
      ).size,
      referralsConfirmed: new Set(
        funnelRows
          .filter((row) =>
            ["referral_confirmed", "referral_slot_filled"].includes(
              text(row.kind),
            ),
          )
          .map((row) =>
            typeof row.job_id === "string"
              ? `job:${text(row.job_id)}`
              : `application:${text(row.application_id)}`,
          )
          .filter((key) => key !== "application:"),
      ).size,
    };
    return {
      jobs: jobRows.map(toJob),
      candidates: candidateRows.map(toCandidate),
      applications: applicationRows.map(toApplication),
      activity: eventRows
        .filter(
          (row) =>
            ![
              "candidate_role_view",
              "intake_started",
              "quick_checks_passed",
            ].includes(text(row.kind)),
        )
        .map((row): ActivityEvent => ({
          id: text(row.id),
          at: text(row.created_at),
          label: text(row.label),
          detail: text(row.detail),
          tone: text(row.tone, "neutral") as ActivityEvent["tone"],
          jobId: typeof row.job_id === "string" ? row.job_id : undefined,
          applicationId:
            typeof row.application_id === "string"
              ? row.application_id
              : undefined,
        })),
      slots: slotRows.map((row): ReferralSlot => ({
        jobId: text(row.job_id),
        status:
          text(row.status, "available") === "confirmed"
            ? "confirmed"
            : "reserved",
        applicationId: text(row.application_id) || undefined,
        updatedAt: text(row.updated_at),
      })),
      funnelMetrics,
      funnelByJob,
    };
  }

  async recordFunnelEvent(
    event: FunnelEvent,
    jobId: string | null,
    candidateAuthUserId: string,
  ): Promise<void> {
    const eventKey = createHmac("sha256", this.config.secretKey)
      .update(`${candidateAuthUserId}:${jobId ?? "pre-submission"}`)
      .digest("hex");
    const cutoff = new Date(
      Date.now() - 30 * 24 * 60 * 60 * 1000,
    ).toISOString();
    const existing = await this.rows(
      `ea_referral_events?select=id&kind=eq.${queryValue(event)}&session_key=eq.${queryValue(eventKey)}&created_at=gte.${queryValue(cutoff)}&limit=1`,
    );
    if (existing.length) return;
    const labels: Record<FunnelEvent, string> = {
      candidate_role_view: "Verified candidate viewed a referral role",
      intake_started: "Verified candidate started intake",
      quick_checks_passed: "Candidate passed quick checks",
      portal_visit: "Candidate visited the referral website",
      referral_journey_started: "Candidate started a referral request",
      job_lookup: "Candidate checked an EA role",
      role_verified_open: "EA role verified open",
      role_closed: "EA role verified closed",
      role_availability_unknown: "EA role availability could not be verified",
      invalid_job: "Candidate entered an invalid EA role",
      referral_slot_reserved: "Referral slot reserved",
      referral_slot_filled: "Referral slot filled",
      personally_known_bypass: "Owner recorded a personally known referral",
      prior_application_exit: "Candidate stopped due to a prior application",
      prior_referral_exit: "Candidate stopped due to a prior referral",
      location_outcome: "Candidate shared a role-location answer",
      eligibility_completed: "Candidate completed eligibility checks",
      resume_uploaded: "Candidate uploaded a resume",
      resume_validation_failed: "Resume needs corrections",
      resume_reuploaded: "Candidate uploaded an updated resume",
      resume_ready: "Resume passed required contact checks",
      showcase_expanded: "Candidate opened optional showcase details",
      request_submitted: "Candidate submitted a referral request",
      candidate_reviewed: "Owner reviewed a candidate",
      candidate_selected: "Owner selected a candidate for referral",
      notification_result: "Candidate notification result recorded",
    };
    await this.request("ea_referral_events", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        kind: event,
        label: labels[event],
        detail: "",
        tone: "neutral",
        job_id: jobId,
        session_key: eventKey,
      }),
    });
  }

  async recordAnonymousFunnelEvent(
    event: FunnelEvent,
    jobId: string | null,
    sessionKey: string,
  ): Promise<void> {
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(sessionKey))
      throw new ApiError(
        400,
        "invalid_request",
        "Analytics session is invalid.",
      );
    const eventKey = createHmac("sha256", this.config.secretKey)
      .update(`anonymous-funnel:${sessionKey}:${jobId ?? "global"}`)
      .digest("hex");
    const cutoff = new Date(
      Date.now() - 30 * 24 * 60 * 60 * 1000,
    ).toISOString();
    const existing = await this.rows(
      `ea_referral_events?select=id&kind=eq.${queryValue(event)}&session_key=eq.${queryValue(eventKey)}&created_at=gte.${queryValue(cutoff)}&limit=1`,
    );
    if (existing.length) return;
    const labels: Record<FunnelEvent, string> = {
      candidate_role_view: "Verified candidate viewed a referral role",
      intake_started: "Verified candidate started intake",
      quick_checks_passed: "Candidate passed quick checks",
      portal_visit: "Candidate visited the referral website",
      referral_journey_started: "Candidate started a referral request",
      job_lookup: "Candidate checked an EA role",
      role_verified_open: "EA role verified open",
      role_closed: "EA role verified closed",
      role_availability_unknown: "EA role availability could not be verified",
      invalid_job: "Candidate entered an invalid EA role",
      referral_slot_reserved: "Referral slot reserved",
      referral_slot_filled: "Referral slot filled",
      personally_known_bypass: "Owner recorded a personally known referral",
      prior_application_exit: "Candidate stopped due to a prior application",
      prior_referral_exit: "Candidate stopped due to a prior referral",
      location_outcome: "Candidate shared a role-location answer",
      eligibility_completed: "Candidate completed eligibility checks",
      resume_uploaded: "Candidate uploaded a resume",
      resume_validation_failed: "Resume needs corrections",
      resume_reuploaded: "Candidate uploaded an updated resume",
      resume_ready: "Resume passed required contact checks",
      showcase_expanded: "Candidate opened optional showcase details",
      request_submitted: "Candidate submitted a referral request",
      candidate_reviewed: "Owner reviewed a candidate",
      candidate_selected: "Owner selected a candidate for referral",
      notification_result: "Candidate notification result recorded",
    };
    await this.request("ea_referral_events", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        kind: event,
        label: labels[event],
        detail: "",
        tone: "neutral",
        job_id: jobId,
        session_key: eventKey,
      }),
    });
  }

  async claimAnalyticsAttempt(rateLimitKey: string): Promise<void> {
    if (!/^[a-f0-9]{64}$/.test(rateLimitKey))
      throw new ApiError(
        400,
        "invalid_request",
        "Analytics rate key is invalid.",
      );
    const value = await this.rpc("ea_referral_claim_analytics_attempt", {
      p_rate_limit_key: rateLimitKey,
    });
    if (value === false || obj(value).allowed === false)
      throw new ApiError(
        429,
        "conflict",
        "Too many analytics events. Please wait a few minutes.",
      );
  }

  async getApplicationsForJob(jobId: string): Promise<Application[]> {
    return (
      await this.rows(
        `ea_referral_applications?select=*&job_id=eq.${queryValue(jobId)}&order=submitted_at.desc`,
      )
    ).map(toApplication);
  }

  async getApplication(id: string): Promise<Application | null> {
    const rows = await this.rows(
      `ea_referral_applications?select=*&id=eq.${queryValue(id)}&limit=1`,
    );
    return rows[0] ? toApplication(rows[0]) : null;
  }

  async getApplicationForCandidateJob(
    jobId: string,
    candidateAuthUserId: string,
  ): Promise<Application | null> {
    const rows = await this.rows(
      `ea_referral_applications?select=*&job_id=eq.${queryValue(jobId)}&user_id=eq.${queryValue(candidateAuthUserId)}&limit=1`,
    );
    return rows[0] ? toApplication(rows[0]) : null;
  }

  async createApplication(
    input: VerifiedApplicationInput,
  ): Promise<{ id: string; existing?: boolean }> {
    const value = obj(
      await this.rpc("ea_referral_submit_public_application", {
        p_input: input,
      }),
    );
    if (typeof value.id !== "string")
      throw new ApiError(
        503,
        "unavailable",
        "Application submission could not be completed.",
      );
    return { id: value.id, existing: value.existing === true };
  }

  async requestProfileCode(
    emailKey: string,
    codeHash: string | null,
  ): Promise<boolean> {
    const value = await this.rpc("ea_referral_request_profile_code", {
      p_email_key: emailKey,
      p_code_hash: codeHash,
    });
    return value === true || obj(value).allowed === true;
  }

  async consumeProfileCode(
    emailKey: string,
    codeHash: string,
  ): Promise<boolean> {
    const value = await this.rpc("ea_referral_consume_profile_code", {
      p_email_key: emailKey,
      p_code_hash: codeHash,
    });
    return value === true || obj(value).verified === true;
  }

  async getCandidateProfileByEmail(email: string): Promise<Candidate | null> {
    const rows = await this.rows(
      `ea_referral_candidates?select=id,first_name,last_name,email,phone,country,current_title,current_company,relationship&email=eq.${queryValue(email.trim().toLowerCase())}&limit=1`,
    );
    return rows[0] ? toCandidate(rows[0]) : null;
  }

  async claimPublicSubmissionAttempt(rateLimitKey: string): Promise<void> {
    const value = await this.rpc("ea_referral_claim_public_submission", {
      p_rate_limit_key: rateLimitKey,
    });
    if (value === false || obj(value).allowed === false)
      throw new ApiError(
        429,
        "conflict",
        "There have been too many request attempts from this connection. Please wait before trying again.",
      );
  }

  async updateApplication(
    id: string,
    input: UpdateApplicationInput,
    actorId: string,
  ): Promise<Application> {
    return toApplication(
      obj(
        await this.rpc("ea_referral_update_application", {
          p_actor_id: actorId,
          p_application_id: id,
          p_patch: input,
        }),
      ),
    );
  }

  async recordAssessmentAudit(input: AssessmentAuditInput): Promise<void> {
    await this.request("ea_referral_audit", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        actor_user_id: input.actorId,
        action: "assessment.completed",
        job_id: input.jobId,
        application_id: input.applicationId,
        detail: {
          modelId: input.modelId,
          promptVersion: input.promptVersion,
          schemaVersion: input.schemaVersion,
          evidenceCoveragePercent: input.evidenceCoveragePercent,
        },
      }),
    });
  }

  async decideApplication(
    id: string,
    status: ApplicationStatus,
    adminNote: string | null,
    actorId: string,
  ): Promise<Application> {
    if (!STATUS.includes(status))
      throw new ApiError(
        400,
        "invalid_request",
        "Application status is invalid.",
      );
    return toApplication(
      obj(
        await this.rpc("ea_referral_decide_application", {
          p_actor_id: actorId,
          p_application_id: id,
          p_status: status,
          p_admin_note: adminNote,
        }),
      ),
    );
  }

  async bulkDeclineApplications(input: {
    ids: string[];
    reason: string;
    customMessage?: string;
    actorId: string;
  }): Promise<{ updatedCount: number; candidateMessage: string }> {
    const result = obj(
      await this.rpc("ea_referral_bulk_decide_applications", {
        p_actor_id: input.actorId,
        p_application_ids: input.ids,
        p_reason: input.reason,
        p_custom_message: input.customMessage ?? null,
      }),
    );
    return {
      updatedCount:
        typeof result.updated_count === "number"
          ? result.updated_count
          : input.ids.length,
      candidateMessage:
        typeof result.candidate_message === "string"
          ? result.candidate_message
          : "Decision recorded.",
    };
  }

  async reserveReferral(
    jobId: string,
    applicationId: string,
    actorId: string,
  ): Promise<ReferralSlot> {
    return this.toSlot(
      await this.rpc("ea_referral_reserve", {
        p_actor_id: actorId,
        p_job_id: jobId,
        p_application_id: applicationId,
      }),
    );
  }

  async releaseReferral(jobId: string, actorId: string): Promise<ReferralSlot> {
    return this.toSlot(
      await this.rpc("ea_referral_release", {
        p_actor_id: actorId,
        p_job_id: jobId,
      }),
    );
  }

  async confirmReferral(
    jobId: string,
    applicationId: string,
    actorId: string,
  ): Promise<ReferralSlot> {
    return this.toSlot(
      await this.rpc("ea_referral_confirm", {
        p_actor_id: actorId,
        p_job_id: jobId,
        p_application_id: applicationId,
      }),
    );
  }

  async getCandidateStatus(
    applicationId: string,
    candidateAuthUserId: string,
  ): Promise<Pick<
    Application,
    "id" | "jobId" | "status" | "submittedAt"
  > | null> {
    const rows = await this.rows(
      `ea_referral_applications?select=id,job_id,status,submitted_at&user_id=eq.${queryValue(candidateAuthUserId)}&id=eq.${queryValue(applicationId)}&limit=1`,
    );
    const row = rows[0];
    return row
      ? {
          id: text(row.id),
          jobId: text(row.job_id),
          status: text(row.status, "submitted") as ApplicationStatus,
          submittedAt: text(row.submitted_at),
        }
      : null;
  }

  async listCandidateStatuses(
    candidateAuthUserId: string,
  ): Promise<CandidateStatusSummary[]> {
    const apps = await this.rows(
      `ea_referral_applications?select=id,job_id,status,submitted_at,eligibility&user_id=eq.${queryValue(candidateAuthUserId)}&order=submitted_at.desc`,
    );
    if (!apps.length) return [];
    const ids = [
      ...new Set(apps.map((row) => text(row.job_id)).filter(Boolean)),
    ];
    const jobs = await this.rows(
      `ea_referral_jobs?select=id,title&id=in.(${ids.map(queryValue).join(",")})`,
    );
    const titles = new Map(jobs.map((job) => [text(job.id), text(job.title)]));
    return apps.map((row) => {
      const status = text(row.status, "submitted") as ApplicationStatus;
      const eligibilityRow = obj(row.eligibility);
      const eligibility = {
        previouslyApplied: boolOrNull(eligibilityRow.previouslyApplied),
        previouslyReferred: boolOrNull(eligibilityRow.previouslyReferred),
        knowsOwner: bool(eligibilityRow.knowsOwner),
        inListedLocation: boolOrNull(eligibilityRow.inListedLocation),
      };
      return {
        id: text(row.id),
        jobId: text(row.job_id),
        status,
        submittedAt: text(row.submitted_at),
        jobTitle: titles.get(text(row.job_id)) ?? "EA role",
        ...(status === "correction_required" || status === "needs_clarification"
          ? { eligibility }
          : {}),
      };
    });
  }

  async listCandidateStatusesByEmail(
    email: string,
  ): Promise<CandidateStatusSummary[]> {
    const candidate = await this.getCandidateProfileByEmail(email);
    if (!candidate) return [];
    const apps = await this.rows(
      `ea_referral_applications?select=id,job_id,status,submitted_at,eligibility,candidate_message&candidate_id=eq.${queryValue(candidate.id)}&order=submitted_at.desc`,
    );
    if (!apps.length) return [];
    const ids = [
      ...new Set(apps.map((row) => text(row.job_id)).filter(Boolean)),
    ];
    const jobs = await this.rows(
      `ea_referral_jobs?select=id,title&id=in.(${ids.map(queryValue).join(",")})`,
    );
    const titles = new Map(jobs.map((job) => [text(job.id), text(job.title)]));
    return apps.map((row) => {
      const status = text(row.status, "submitted") as ApplicationStatus;
      const eligibilityRow = obj(row.eligibility);
      return {
        id: text(row.id),
        jobId: text(row.job_id),
        status,
        submittedAt: text(row.submitted_at),
        jobTitle: titles.get(text(row.job_id)) ?? "EA role",
        ...(status === "needs_clarification"
          ? { actionRequired: "clarification" as const }
          : status === "correction_required"
            ? { actionRequired: "resume_correction" as const }
            : {}),
        ...(typeof row.candidate_message === "string" && row.candidate_message
          ? { message: row.candidate_message }
          : {}),
        ...(status === "correction_required" || status === "needs_clarification"
          ? {
              eligibility: {
                previouslyApplied: boolOrNull(eligibilityRow.previouslyApplied),
                previouslyReferred: boolOrNull(
                  eligibilityRow.previouslyReferred,
                ),
                knowsOwner: bool(eligibilityRow.knowsOwner),
                inListedLocation: boolOrNull(eligibilityRow.inListedLocation),
              },
            }
          : {}),
      };
    });
  }

  async respondToCandidateStatus(
    email: string,
    applicationId: string,
    action: "clarification_response" | "withdraw",
    message?: string,
  ): Promise<PublicStatusSummary> {
    const value = obj(
      await this.rpc("ea_referral_candidate_status_action", {
        p_email: email,
        p_application_id: applicationId,
        p_action: action,
        p_message: message ?? null,
      }),
    );
    return {
      id: text(value.id),
      status: text(value.status, "submitted") as ApplicationStatus,
      submittedAt: text(value.submittedAt),
      jobTitle: text(value.jobTitle, "EA role"),
    };
  }

  async replaceCandidateResume(
    email: string,
    applicationId: string,
    input: {
      storagePath: string;
      fileName: string;
      fileSize: number;
      fileType: string;
      parserStatus: "ready" | "correction_required";
      parsedFields: Record<string, boolean>;
    },
  ): Promise<PublicStatusSummary> {
    const value = obj(
      await this.rpc("ea_referral_replace_candidate_resume", {
        p_email: email,
        p_application_id: applicationId,
        p_resume: input,
      }),
    );
    return {
      id: text(value.id),
      status: text(value.status, "correction_required") as ApplicationStatus,
      submittedAt: text(value.submittedAt),
      jobTitle: text(value.jobTitle, "EA role"),
      actionRequired:
        text(value.status) === "correction_required"
          ? "resume_correction"
          : undefined,
      readiness: obj(value.readiness) as PublicStatusSummary["readiness"],
    };
  }

  async listNotificationOutbox(
    idempotencyKeys: string[],
  ): Promise<NotificationOutboxEntry[]> {
    if (!idempotencyKeys.length) return [];
    const rows = await this.rows(
      `ea_referral_outbox?select=id,idempotency_key,status,payload&idempotency_key=in.(${idempotencyKeys.map(queryValue).join(",")})`,
    );
    return rows.flatMap((row) => {
      const status = text(row.status);
      if (
        typeof row.id !== "string" ||
        typeof row.idempotency_key !== "string" ||
        ![
          "pending",
          "sending",
          "sent",
          "provider_accepted",
          "delivered",
          "bounced",
          "failed",
          "cancelled",
        ].includes(status)
      )
        return [];
      return [
        {
          id: row.id,
          idempotencyKey: row.idempotency_key,
          status: status as NotificationOutboxEntry["status"],
          payload: obj(row.payload),
        },
      ];
    });
  }

  async enqueueNotifications(
    entries: NewNotificationOutboxEntry[],
  ): Promise<void> {
    if (!entries.length) return;
    await this.request("ea_referral_outbox?on_conflict=idempotency_key", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify(
        entries.map((entry) => ({
          idempotency_key: entry.idempotencyKey,
          recipient_user_id: null,
          recipient_email: entry.recipientEmail,
          template: entry.template,
          payload: entry.payload,
        })),
      ),
    });
  }

  async claimNotification(id: string): Promise<boolean> {
    const value = await this.request(
      `ea_referral_outbox?id=eq.${queryValue(id)}&status=in.(pending,failed)`,
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          status: "sending",
          available_at: new Date().toISOString(),
        }),
      },
    );
    if (Array.isArray(value) && value.length === 1) return true;

    // A process can stop after claiming a row. `available_at` is the lease
    // timestamp while sending, so a later approved retry can reclaim a stale
    // claim. Provider requests have a shorter timeout than this lease and use
    // the same Resend idempotency key.
    const staleBefore = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const stale = await this.request(
      `ea_referral_outbox?id=eq.${queryValue(id)}&status=eq.sending&available_at=lt.${queryValue(staleBefore)}`,
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          status: "sending",
          available_at: new Date().toISOString(),
        }),
      },
    );
    return Array.isArray(stale) && stale.length === 1;
  }

  async updateNotificationStatus(
    id: string,
    status: "provider_accepted" | "delivered" | "bounced" | "failed",
    providerMessageId?: string,
  ): Promise<void> {
    const allowedCurrent =
      status === "provider_accepted"
        ? "sending"
        : status === "failed"
          ? "sending"
          : "in.(sending,provider_accepted)";
    await this.request(
      `ea_referral_outbox?id=eq.${queryValue(id)}&status=${allowedCurrent}`,
      {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          status,
          ...(status === "provider_accepted"
            ? { sent_at: new Date().toISOString() }
            : {}),
          ...(providerMessageId
            ? { provider_message_id: providerMessageId }
            : {}),
        }),
      },
    );
  }

  async getNotificationByProviderId(
    providerMessageId: string,
  ): Promise<NotificationOutboxEntry | null> {
    const rows = await this.rows(
      `ea_referral_outbox?select=id,idempotency_key,status,payload&provider_message_id=eq.${queryValue(providerMessageId)}&limit=1`,
    );
    const row = rows[0];
    if (
      !row ||
      typeof row.id !== "string" ||
      typeof row.idempotency_key !== "string"
    )
      return null;
    const status = text(row.status);
    if (
      ![
        "pending",
        "sending",
        "sent",
        "provider_accepted",
        "delivered",
        "bounced",
        "failed",
        "cancelled",
      ].includes(status)
    )
      return null;
    return {
      id: row.id,
      idempotencyKey: row.idempotency_key,
      status: status as NotificationOutboxEntry["status"],
      payload: obj(row.payload),
    };
  }

  private toSlot(value: unknown): ReferralSlot {
    const row = obj(value);
    const status = text(row.status);
    return {
      jobId: text(row.job_id),
      status:
        status === "confirmed"
          ? "confirmed"
          : status === "available"
            ? "available"
            : "reserved",
      applicationId: text(row.application_id) || undefined,
      updatedAt: text(row.updated_at),
    };
  }
}

export function getReferralRepository(): ReferralRepository {
  return new SupabaseReferralRepository();
}

export function domainEnums() {
  return { relationships: RELATIONSHIPS, statuses: STATUS };
}
