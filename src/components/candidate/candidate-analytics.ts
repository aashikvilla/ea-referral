"use client";

export type CandidateFunnelEvent =
  | "candidate_role_view"
  | "portal_visit"
  | "referral_journey_started"
  | "intake_started"
  | "quick_checks_passed"
  | "job_lookup"
  | "role_verified_open"
  | "role_closed"
  | "role_availability_unknown"
  | "invalid_job"
  | "personally_known_bypass"
  | "prior_application_exit"
  | "prior_referral_exit"
  | "location_outcome"
  | "eligibility_completed"
  | "resume_uploaded"
  | "resume_validation_failed"
  | "resume_reuploaded"
  | "resume_ready"
  | "showcase_expanded"
  | "request_submitted";

const SESSION_KEY = "ea-referral-funnel-session";

function getSessionKey() {
  const current = sessionStorage.getItem(SESSION_KEY);
  if (current && /^[A-Za-z0-9_-]{16,128}$/.test(current)) return current;
  const value = crypto.randomUUID();
  sessionStorage.setItem(SESSION_KEY, value);
  return value;
}

export function trackCandidateEvent(
  event: CandidateFunnelEvent,
  canonicalJobId?: string,
  eligibility?: {
    previouslyApplied: boolean | null;
    previouslyReferred: boolean | null;
    knowsOwner: boolean;
    inListedLocation: boolean | null;
  },
) {
  if (typeof window === "undefined") return;
  const payload = {
    event,
    sessionKey: getSessionKey(),
    ...(canonicalJobId ? { canonicalJobId } : {}),
    ...(eligibility ? { eligibility } : {}),
  };
  void fetch("/api/analytics/intake", {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  }).catch(() => undefined);
}
